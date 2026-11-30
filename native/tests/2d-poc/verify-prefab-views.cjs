'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-views.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
const engine = report => report.records.filter(row => functions(row).length).length;
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '3795e3684b'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const config of ['signed-ON', 'ordinary-Release', 'signed-OFF']) { const build = read(config + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk); }
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.notEqual(record.nativeSDKHash, record.noJitSDKHash);
for (const [file, expected] of [[record.nativeSDK, record.nativeSDKHash], [record.directory + '/engine/cc.js', record.nativeSDKHash], [record.noJitSDK, record.noJitSDKHash], [record.directory + '/no-jit-engine/cc.js', record.noJitSDKHash]]) assert.equal(hash(file), expected);
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), ''); assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name), config = name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON';
    assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs')); assert.equal(report.log, hash(report.logFile));
    assert.equal(report.player, hash(name === 'views-before' ? record.beforePlayer : record.directory + '/' + config + '/native-2d-m6-gpu.exe'));
    const sdk = name.includes('-no-jit-') ? record.noJitSDKHash : record.nativeSDKHash;
    if (name === 'views-unknown') { assert.equal(report.sourceEngineJS, sdk); assert.equal(report.engineJS, hash(record.unknownSDK)); assert.notEqual(report.engineJS, sdk); }
    else assert.equal(report.engineJS, name === 'views-old-sdk' ? hash(record.oldSDK) : sdk);
}
const on = read('views-ON'); assert.equal(on.records.length, 64); assert.equal(engine(on), 0);
assert.equal(read('views-before').records.length, 64); assert.equal(engine(read('views-before')), 60);
for (const name of ['views-before', 'views-unknown', 'views-old-sdk', 'views-Release', 'views-no-jit-ON']) assert.deepEqual(read(name).samples, on.samples, name);
assert.equal(engine(read('views-unknown')), 6); assert.equal(engine(read('views-old-sdk')), 32); assert.equal(engine(read('views-no-jit-ON')), 0); assert.equal(read('views-Release').records.length, 0);
assert.deepEqual(read('views-unknown').records.filter(row => functions(row).length).map(row => row.operation), Array(2).fill(['record-clone-constructor', 'record-prototype-setter', 'record-setter-raw-error']).flat());
for (const sample of on.samples) assert.equal(sample.cacheCollected, true);
for (const [name, count] of Object.entries({ 'expansion-ON': 52, 'operations-ON': 78, 'targets-ON': 72, 'cpp-ON': 72, 'cpp-script-ON': 66, 'create-ON': 40, 'create-no-jit-ON': 40 })) { assert.equal(read(name).records.length, count); assert.equal(engine(read(name)), 0, name); }
for (const suffix of ['', '-no-jit']) {
    const created = read('create' + suffix + '-ON'), off = read('create' + suffix + '-OFF');
    assert.deepEqual(read('create' + suffix + '-Release').samples, created.samples); assert.equal(read('create' + suffix + '-Release').records.length, 0);
    assert.deepEqual(off.samples[0], created.samples[0]); assert.equal(off.records.length, 20); assert.equal(engine(off), 20);
}
assert.deepEqual(read('expansion-OFF').samples[0], read('expansion-ON').samples[0]); assert.equal(read('expansion-OFF').records.length, 26); assert.equal(engine(read('expansion-OFF')), 26);
assert.equal(read('cache-ON').records.length, 66); assert.equal(engine(read('cache-ON')), 2);
assert.equal(read('binding-ON').records.length, 30); assert.equal(engine(read('binding-ON')), 2);
for (const [name, file] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(file, 'utf8')).samples, name);
for (const sample of read('owner-ON').samples) assert.deepEqual(sample.results, ['cpp-entry', 'shared-and-detached', 'descriptor-override', 'native-asset-owner', 'cycle']); assert.equal(read('owner-ON').samples.length, 2);
const stack = read('stack'); assert.equal(stack.source, source); assert.equal(stack.object, hash(record.directory + '/NativeNodeRuntime-current.obj')); assert.equal(stack.frames.componentPublicView.bytes, 224); assert.equal(stack.frames.cloneConstruct.bytes, 240); assert.ok(stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.selectedPrefabPathsZeroEngineJS, true);
for (const gate of ['allUtilityEntrypointsNative', 'nativeMapAuthorityComplete', 'fullPrefabGraph', 'sceneComplete', 'internalTypesHidden', 'wholeFrameComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_VIEWS_VERIFIED views=64 engine=60->0 expansion=52/0 createJIT=40/0 createNonJIT=40/0 cacheGC=true wholeFrameComplete=false');
