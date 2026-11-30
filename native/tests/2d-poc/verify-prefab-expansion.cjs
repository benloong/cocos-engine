'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-expansion.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'e3dfc3c26f'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const configuration of ['signed-ON', 'ordinary-Release', 'signed-OFF']) {
    const build = read(configuration + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk);
}
assert.equal(hash(record.nativeSDK), record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs')); assert.equal(report.log, hash(report.logFile));
    const player = name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + (name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON') + '/native-2d-m6-gpu.exe';
    assert.equal(report.player, hash(player));
    if (name === 'expansion-unknown') { assert.equal(report.sourceEngineJS, record.nativeSDKHash); assert.notEqual(report.engineJS, record.nativeSDKHash); assert.equal(report.engineJS, hash(record.unknownSDK)); }
    else assert.equal(report.engineJS, record.nativeSDKHash);
}
const before = read('expansion-before'), on = read('expansion-ON'), unknown = read('expansion-unknown'), off = read('expansion-OFF');
assert.equal(before.records.length, 52); assert.equal(on.records.length, 52); assert.equal(unknown.records.length, 52); assert.equal(off.records.length, 26);
assert.deepEqual(on.samples, before.samples); assert.deepEqual(unknown.samples, before.samples); assert.deepEqual(read('expansion-Release').samples, on.samples); assert.deepEqual(off.samples[0], on.samples[0]);
assert.equal(on.samples.length, 2); assert.equal(off.samples.length, 1); assert.equal(on.samples[0].observations.length, 26);
for (const name of ['real-nested-on-loaded', 'recursive-child-before-parent', 'dynamic-for-each-callbacks', 'component-key-converted-once', 'map-owner-error-before-key-conversion', 'expanded-setter-reentry', 'real-mounted-nested-instance', 'real-removed-script-component', 'real-mounted-script-component', 'deep-map-stack-error', 'deep-map-error-recovery', 'map-after-gc']) assert.ok(on.samples[0].observations.includes(name), name);
for (const report of [before, unknown]) for (const [name, count] of Object.entries({ generateTargetMap: 42, expandPrefabInstanceNode: 52, expandNestedPrefabInstanceNode: 6 })) assert.equal(report.records.filter(row => functions(row).includes(name)).length, count);
for (const name of ['generateTargetMap', 'expandPrefabInstanceNode']) assert.deepEqual(on.records.filter(row => functions(row).includes(name)).map(row => row.operation), ['real-mounted-nested-instance', 'real-mounted-nested-instance']);
assert.equal(on.records.filter(row => functions(row).includes('expandNestedPrefabInstanceNode')).length, 0);
assert.equal(on.records.filter(row => functions(row).length).length, 46); assert.equal(off.records.filter(row => functions(row).length).length, 26);
assert.equal(read('expansion-Release').records.length, 0);
for (const sample of on.samples) {
    assert.equal(sample.results.find(row => row.name === 'deep-map-stack-error').error, 'RangeError');
    assert.equal(sample.results.find(row => row.name === 'deep-map-error-recovery').error, null);
    assert.equal(sample.results.find(row => row.name === 'map-owner-error-before-key-conversion').error, 'TypeError');
    assert.ok(!sample.results.find(row => row.name === 'map-owner-error-before-key-conversion').trace.includes('unexpected-key-conversion'));
    const order = sample.results.find(row => row.name === 'recursive-child-before-parent').trace;
    assert.ok(order.indexOf('nested:property') >= 0 && order.indexOf('nested:property') < order.indexOf('parent:property'));
}
for (const [name, file] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(file, 'utf8')).samples, name);
for (const [name, count] of Object.entries({ 'cpp-ON': 72, 'cpp-script-ON': 66, 'defaults-ON': 34 })) { assert.equal(read(name).records.length, count); for (const row of read(name).records) assert.deepEqual(functions(row), [], name); }
const targets = read('targets-ON'); assert.equal(targets.records.length, 72); assert.equal(targets.records.filter(row => functions(row).length).length, 60);
for (const row of targets.records) for (const name of ['getTarget', 'applyTargetOverrides', 'expandNestedPrefabInstanceNode']) assert.ok(!functions(row).includes(name));
const cache = read('cache-ON'); assert.equal(cache.records.length, 66); for (const row of cache.records) { if (row.operation !== 'legacy-mask-alias') assert.deepEqual(functions(row), []); else assert.ok(functions(row).includes('replacePropertyLog')); }
const stack = read('stack'); assert.equal(stack.source, source); for (const name of ['prefabGenerateMap', 'prefabExpandInstance', 'prefabExpansionCall']) assert.ok(stack.frames[name].bytes < 4096); assert.ok(stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.capturedExpansionControlNative, true); assert.equal(record.gates.recursiveMapStackRecovery, true);
for (const gate of ['allExpansionEntrypointsNative', 'nativeMapAuthorityComplete', 'mountedAndPropertyAlgorithmsNative', 'onLoadedComplete', 'nestedExpansionComplete', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_EXPANSION_VERIFIED intervals=52 mapScriptIntervals=42->2 instanceScriptIntervals=52->2 nestedRootScriptIntervals=6->0 stillEngineJSIntervals=46 wholeFrameComplete=false');
