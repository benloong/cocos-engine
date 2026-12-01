'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-entrypoints.json', 'utf8'));
const hash = path => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex'), digest = value => crypto.createHash('sha256').update(value).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
const engine = report => report.records.filter(row => functions(row).length).length;
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '8d5567534a'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const config of ['signed-ON', 'ordinary-Release', 'signed-OFF']) { const build = read(config + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk); }
for (const [name, expected] of [[record.nativeSDK, record.nativeSDKHash], [record.directory + '/engine/cc.js', record.nativeSDKHash], [record.noJitSDK, record.noJitSDKHash], [record.directory + '/no-jit-engine/cc.js', record.noJitSDKHash]]) assert.equal(hash(name), expected);
assert.notEqual(record.nativeSDKHash, record.noJitSDKHash); assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), ''); assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
const stems = { operations: 'prefab-operations', expansion: 'prefab-expansion', targets: 'prefab-target-overrides', create: 'prefab-create', entrypoints: 'prefab-entrypoints' };
for (const [name, reportInfo] of Object.entries(record.reports)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + reportInfo.stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/' + reportInfo.runner)); assert.equal(report.log, hash(report.logFile));
    const config = name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON';
    assert.equal(report.player, hash(name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + config + '/native-2d-m6-gpu.exe'));
    const sdk = name.includes('-no-jit-') ? record.noJitSDKHash : record.nativeSDKHash;
    if (name === 'entrypoints-unknown') { assert.equal(report.sourceEngineJS, sdk); assert.equal(report.engineJS, hash(record.unknownSDK)); assert.notEqual(report.engineJS, sdk); }
    else assert.equal(report.engineJS, name === 'entrypoints-old-sdk' ? hash(record.oldSDK) : sdk);
    if (report.suite) {
        assert.equal(stems[report.suite], reportInfo.stem);
        let injected = fs.readFileSync('native/tests/2d-poc/' + reportInfo.stem + '-fixture.js', 'utf8');
        if (report.suite === 'operations') injected = injected.replaceAll('emitter.emit(kind, null, records, map)', "Reflect.apply(({ children: U.applyMountedChildren, components: U.applyMountedComponents, remove: U.applyRemovedComponents, properties: U.applyPropertyOverrides })[kind], undefined, [null, records, map])");
        if (report.suite === 'expansion') injected = injected.replaceAll("emitter.emit('expand-instance', node, recursively)", 'U.expandPrefabInstanceNode(node, recursively)');
        if (report.suite === 'create') injected = injected.replaceAll("emitter.emit('create', ", 'U.createNodeWithPrefab(');
        if (report.suite === 'targets') injected = injected.replaceAll('asset.onLoaded()', 'cc.Prefab._utils.applyTargetOverrides(asset.data)');
        assert.equal(digest(injected), report.injectedFixture); assert.equal(hash(report.logFile.replace(/player\.log$/, 'Resources/main.js')), report.injectedMain);
    }
}
for (const [suite, count] of Object.entries({ entrypoints: 42, operations: 78, create: 40, expansion: 52, targets: 72 })) {
    const before = read(suite + '-before'), on = read(suite + '-ON'), off = read(suite + '-OFF'), release = read(suite + '-Release');
    assert.deepEqual(on.samples, before.samples, suite); assert.deepEqual(off.samples[0], on.samples[0]); assert.deepEqual(release.samples, on.samples);
    assert.equal(on.records.length, count); assert.equal(before.records.length, count); assert.equal(engine(on), 0, suite); assert.equal(engine(before), count);
    assert.equal(off.records.length, count / 2); assert.equal(engine(off), count / 2); assert.equal(release.records.length, 0);
}
assert.deepEqual(read('entrypoints-no-jit-ON').samples, read('entrypoints-ON').samples); assert.equal(engine(read('entrypoints-no-jit-ON')), 0);
assert.deepEqual(read('create-no-jit-ON').samples, read('create-no-jit-before').samples); assert.equal(engine(read('create-no-jit-ON')), 0); assert.equal(engine(read('create-no-jit-before')), 40);
assert.deepEqual(read('create-no-jit-OFF').samples[0], read('create-no-jit-ON').samples[0]); assert.equal(engine(read('create-no-jit-OFF')), 20); assert.deepEqual(read('create-no-jit-Release').samples, read('create-no-jit-ON').samples); assert.equal(read('create-no-jit-Release').records.length, 0);
const on = read('entrypoints-ON'); for (const sample of on.samples) { assert.equal(sample.namespaceShape.frozen, true); assert.equal(sample.namespaceShape.nullPrototype, true); for (const row of sample.shapes) assert.equal(row.at(-1), true); }
assert.deepEqual(read('entrypoints-unknown').samples, on.samples); assert.equal(engine(read('entrypoints-unknown')), 40);
assert.deepEqual(read('entrypoints-old-sdk').samples.map(({ namespaceShape, ...sample }) => sample), on.samples.map(({ namespaceShape, ...sample }) => sample)); assert.equal(engine(read('entrypoints-old-sdk')), 42);
for (const [name, file] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(file, 'utf8')).samples, name);
for (const [name, count] of Object.entries({ 'views-ON': 64, 'operations-event-ON': 78, 'targets-loaded-ON': 72, 'cpp-ON': 72, 'cpp-script-ON': 66 })) { assert.equal(read(name).records.length, count); assert.equal(engine(read(name)), 0); }
assert.equal(read('binding-ON').records.length, 30); assert.equal(engine(read('binding-ON')), 2); assert.equal(read('cache-ON').records.length, 66); assert.equal(engine(read('cache-ON')), 2);
for (const sample of read('owner-ON').samples) assert.deepEqual(sample.results, ['cpp-entry', 'shared-and-detached', 'descriptor-override', 'native-asset-owner', 'cycle']); assert.equal(read('owner-ON').samples.length, 2);
for (const name of ['entrypoints', 'operations']) { const report = read('pre-facade/' + name + '-ON'); assert.equal(engine(report), report.records.length); for (const row of report.records) assert.ok(functions(row).every(name => name.startsWith('get '))); }
const stack = read('stack'); assert.equal(stack.source, source); assert.equal(stack.object, hash(record.directory + '/NativeNodeRuntime-current.obj')); assert.equal(stack.frames.publishPrefabUtilities.bytes, 360); assert.ok(stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.tenUtilityBodiesAndFacadeNative, true);
for (const gate of ['allUtilityEntrypointsNative', 'nativeMapAuthorityComplete', 'fullPrefabGraph', 'sceneComplete', 'internalTypesHidden', 'wholeFrameComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_ENTRYPOINTS_VERIFIED directIntervals=284 engine=284->0 JITAndNonJIT=true unknownFallback=true wholeFrameComplete=false');
