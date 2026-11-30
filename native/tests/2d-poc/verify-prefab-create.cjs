'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-create.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'b6fe936e64'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const configuration of ['signed-ON', 'ordinary-Release', 'signed-OFF']) { const build = read(configuration + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk); }
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.noJitSDK), record.noJitSDKHash); assert.notEqual(record.nativeSDKHash, record.noJitSDKHash);
assert.equal(hash(record.directory + '/engine/cc.js'), record.nativeSDKHash); assert.equal(hash(record.directory + '/no-jit-engine/cc.js'), record.noJitSDKHash);
const builder = read('sdk-before-builder'); assert.equal(builder.engine, record.nativeSDKHash); assert.equal(builder['no-jit-engine'], record.noJitSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), ''); assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
const overrides = JSON.parse(fs.readFileSync('cc.config.json')).moduleOverrides.filter(row => row.overrides['cocos/scene-graph/prefab/utils.ts']); assert.equal(overrides.length, 1); assert.equal(overrides[0].test, 'context.buildTimeConstants.NATIVE'); assert.equal(overrides[0].overrides['cocos/scene-graph/prefab/utils.ts'], 'cocos/scene-graph/prefab/utils.native.ts');
const original = fs.readFileSync('cocos/scene-graph/prefab/utils.ts', 'utf8'), native = fs.readFileSync('cocos/scene-graph/prefab/utils.native.ts', 'utf8'), marker = '// TODO: more efficient id->Node/Component map';
assert.equal(native.slice(native.indexOf(marker)), original.slice(original.indexOf(marker)));
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs')); assert.equal(report.log, hash(report.logFile));
    assert.equal(report.player, hash(name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + (name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON') + '/native-2d-m6-gpu.exe'));
    if (name === 'create-unknown') { assert.equal(report.sourceEngineJS, record.nativeSDKHash); assert.equal(report.engineJS, hash(record.unknownSDK)); assert.notEqual(report.engineJS, record.nativeSDKHash); }
    else assert.equal(report.engineJS, name === 'create-old-sdk' ? hash(record.oldSDK) : name.includes('-no-jit-') ? record.noJitSDKHash : record.nativeSDKHash);
}
for (const suffix of ['', '-no-jit']) {
    const before = read('create' + suffix + '-before'), on = read('create' + suffix + '-ON'), off = read('create' + suffix + '-OFF');
    assert.equal(before.records.length, 40); assert.equal(on.records.length, 40); assert.equal(off.records.length, 20);
    assert.deepEqual(before.samples, on.samples); assert.deepEqual(off.samples[0], on.samples[0]); assert.deepEqual(read('create' + suffix + '-Release').samples, on.samples); assert.equal(read('create' + suffix + '-Release').records.length, 0);
    for (const row of before.records) assert.ok(functions(row).includes('createNodeWithPrefab'));
    for (const row of on.records) assert.ok(!functions(row).includes('createNodeWithPrefab'));
    assert.deepEqual(on.records.filter(row => functions(row).length).map(row => row.operation), ['real-template-root-redirection', 'real-template-root-redirection']);
    for (const sample of on.samples) { for (const row of sample.results) if ('scopeRestored' in row) assert.equal(row.scopeRestored, true, row.name); assert.ok(sample.results.find(row => row.name === 'reentrant-clone-scope').trace.includes('outer-after-inner:true')); assert.equal(sample.results.find(row => row.name === 'real-template-root-redirection').actualRootRedirected, true); }
    for (const row of off.records) assert.ok(functions(row).length);
}
assert.deepEqual(read('create-unknown').samples, read('create-ON').samples); assert.equal(read('create-unknown').records.filter(row => functions(row).includes('createNodeWithPrefab')).length, 40);
const old = structuredClone(read('create-old-sdk').samples);
for (const sample of old) {
    assert.deepEqual(sample.results.filter(row => row.scopeRestored === false).map(row => row.name), ['outer-cloning-state', 'raw-prior-cloning-value', 'clone-error-restores-scope']);
    for (const row of sample.results) if ('scopeRestored' in row) row.scopeRestored = true;
    const reentry = sample.results.find(row => row.name === 'reentrant-clone-scope'); assert.ok(reentry.trace.includes('outer-after-inner:false')); reentry.trace = reentry.trace.map(value => value === 'outer-after-inner:false' ? 'outer-after-inner:true' : value);
}
assert.deepEqual(old, read('create-ON').samples);
for (const [name, file] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(file, 'utf8')).samples, name);
const expansion = read('expansion-ON'); assert.equal(expansion.records.length, 52); assert.equal(expansion.records.filter(row => functions(row).length).length, 12); for (const row of expansion.records) assert.ok(!functions(row).includes('createNodeWithPrefab'));
for (const [name, count] of Object.entries({ 'operations-ON': 78, 'cpp-ON': 72, 'cpp-script-ON': 66 })) { assert.equal(read(name).records.length, count); for (const row of read(name).records) assert.deepEqual(functions(row), [], name); }
const stack = read('stack'); assert.equal(stack.source, source); assert.ok(stack.frames.prefabCreateTemplate.bytes < 4096 && stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.capturedTemplateCreationNative, true); assert.equal(record.gates.nativeONOFFCloneScopeRecovery, true);
for (const gate of ['allUtilityEntrypointsNative', 'nativeMapAuthorityComplete', 'onLoadedComplete', 'nestedExpansionComplete', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_CREATE_VERIFIED JITAndNonJIT=true createFunctionEngineIntervals=0 remainingIDSetterIntervalsPerSDK=2 expansionEngineIntervals=46->12 cloneScopeRecovery=true wholeFrameComplete=false');
