'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-target-overrides.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '182ca4fbc8'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const configuration of ['signed-ON', 'ordinary-Release', 'signed-OFF']) {
    const build = read(configuration + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk);
}
assert.equal(hash(record.nativeSDK), record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(report.log, hash(report.logFile));
    const configuration = name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON';
    assert.equal(report.player, hash(name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + configuration + '/native-2d-m6-gpu.exe'));
    if (name === 'targets-unknown') {
        assert.equal(report.sourceEngineJS, record.nativeSDKHash); assert.notEqual(report.engineJS, record.nativeSDKHash);
        assert.equal(report.engineJS, hash(record.unknownSDK));
    } else assert.equal(report.engineJS, record.nativeSDKHash);
}
const before = read('targets-before'), on = read('targets-ON'), unknown = read('targets-unknown'), off = read('targets-OFF');
assert.equal(on.records.length, 72); assert.equal(before.records.length, 72); assert.equal(unknown.records.length, 72); assert.equal(off.records.length, 36);
assert.deepEqual(on.samples, before.samples); assert.deepEqual(unknown.samples, before.samples); assert.deepEqual(off.samples[0], on.samples[0]); assert.deepEqual(read('targets-Release').samples, on.samples);
assert.equal(on.samples[0].observations.length, 36); assert.equal(on.samples.length, 2); assert.equal(off.samples.length, 1);
for (const name of ['node-reference', 'script-component-reference', 'source-instance-reference', 'arraylike-local-id', 'target-map-repeated-get', 'source-map-repeated-get', 'source-repeated-get', 'custom-slice-pop', 'converted-property-key', 'symbol-property-key', 'list-length-rechecked', 'reentrant-on-loaded', 'after-gc']) assert.ok(on.samples[0].observations.includes(name), name);
for (const report of [before, unknown]) {
    assert.equal(report.records.filter(row => functions(row).includes('applyTargetOverrides')).length, 72);
    assert.equal(report.records.filter(row => functions(row).includes('getTarget')).length, 56);
}
for (const row of on.records) {
    assert.ok(!functions(row).includes('applyTargetOverrides')); assert.ok(!functions(row).includes('getTarget'));
    assert.ok(functions(row).includes('expandNestedPrefabInstanceNode')); // Still TS, never claim full onLoaded is native.
}
const converted = on.samples[0].results.find(row => row.name === 'converted-property-key'); assert.deepEqual(converted.trace, ['property-key:string']);
const initial = read('initial/targets-ON'); assert.deepEqual(initial.samples[0].results.find(row => row.name === 'converted-property-key').trace, ['property-key:string', 'property-key:string']);
assert.equal(initial.runner, hash(record.directory + '/initial/run-prefab-target-overrides.cjs')); assert.equal(initial.log, hash(initial.logFile));
assert.deepEqual(read('binding-ON').samples, read('binding-before').samples);
for (const [name, previous] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(previous, 'utf8')).samples, name);
let selectedZeroIntervals = 0;
for (const [name, count] of Object.entries({ 'cpp-ON': 72, 'cpp-script-ON': 66, 'defaults-ON': 34, 'components-ON': 38 })) {
    const report = read(name); assert.equal(report.records.length, count); for (const row of report.records) assert.deepEqual(functions(row), [], name); selectedZeroIntervals += count;
}
const cache = read('cache-ON'); assert.equal(cache.records.length, 66);
for (const row of cache.records) { if (row.operation !== 'legacy-mask-alias') { assert.deepEqual(functions(row), []); ++selectedZeroIntervals; } else assert.ok(functions(row).includes('replacePropertyLog')); }
assert.equal(selectedZeroIntervals, 274); assert.equal(record.selectedZeroRegressionIntervals, 274);
const stack = read('stack'); assert.equal(stack.source, source); assert.ok(stack.frames.prefabTargetOverrides.bytes < 4096 && stack.frames.prefabTarget.bytes < 4096 && stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.onLoadedTargetOverridesNative, true); assert.equal(record.gates.unknownHelperFallback, true);
for (const gate of ['allUtilityCallsNative', 'onLoadedComplete', 'nestedExpansionComplete', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_TARGET_OVERRIDES_VERIFIED intervals=72 targetOverrideScriptIntervals=0 targetLookupScriptIntervals=0 selectedZeroRegressions=274 onLoadedStillExecutesNestedTS=true wholeFrameComplete=false');
