'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8').replace(/^\uFEFF/, '');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.resolve(root, file))).digest('hex');
const record = JSON.parse(read('docs/acceptance/native-2d-20261201/native-prefab-source-discovery-checkpoint.json'));
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(entry.path), entry.sha256, entry.path);
const phase = record.directory, report = name => JSON.parse(read(phase + '/' + name + '.json'));
const previous = name => JSON.parse(read(record.previousDirectory + '/' + name + '.json'));
const executed = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const tests = ['cc2d_prefab_core', 'cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime'];
for (const mode of ['ON', 'OFF']) {
    const folder = phase + '/core-' + mode, build = JSON.parse(read(folder + '/build-result.json'));
    assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    for (const source of build.sources) assert.equal(hash(source.path), source.sha256);
    for (const flag of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(read(folder + '/CMakeCache.txt'), new RegExp('^' + flag + ':BOOL=' + mode + '$', 'm'));
    const units = [...read(folder + '/build.ninja').matchAll(/^build ([^\r\n]+): CXX_COMPILER[^\r\n]*\r?\n((?:[ \t]+[^\r\n]*\r?\n)*)/gm)];
    let consumers = 0, engine = 0, director = 0, kernels = 0, topologies = 0;
    for (const [, name, block] of units) {
        const target = name.replaceAll('\\', '/'), consumer = tests.some(test => target.includes('CMakeFiles/' + test + '.dir/'));
        if (!consumer && !target.includes('CMakeFiles/cocos_engine.dir/')) continue;
        if (target.endsWith('/NodeCloneProgram.cpp.obj')) ++kernels;
        if (target.endsWith('/NodeCloneTopology.cpp.obj')) ++topologies;
        const defines = /^  DEFINES = (.*)$/m.exec(block)?.[1] || '';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(defines), mode === 'ON', target);
        if (/(?:^|\/)(?:NativeNodeRuntime|jsb_scene_manual|EventDispatcher)\.cpp\.obj$/.test(target)) {
            assert.equal(/(?:^|\s)-DCC_NATIVE_DIRECTOR=1(?:\s|$)/.test(defines), mode === 'ON', target); ++director;
        }
        if (consumer) ++consumers; else ++engine;
    }
    assert.equal(consumers, 4); assert.ok(engine > 400); assert.equal(director, 3); assert.equal(kernels, 1); assert.equal(topologies, 1);
    for (const source of ['native/CMakeLists.txt', 'native/cocos/core/scene-graph/NodeCloneProgram.cpp', 'native/cocos/core/scene-graph/NodeCloneProgram.h', 'native/cocos/core/scene-graph/NodeCloneTopology.cpp', 'native/cocos/core/scene-graph/NodeCloneTopology.h']) assert.ok(build.sources.some(entry => entry.path === source), source);
    const results = JSON.parse(read(folder + '/results.json')); assert.equal(results.length, 4);
    for (const test of tests) assert.equal(results.find(row => row.test === test)?.exitCode, 0, mode + ' ' + test);
    assert.match(read(folder + '/cc2d_prefab_core.log'), /automaticRuntimeCycles=50 preparedGraphCycles=50 sharedRegistryCycles=50 sharedKernelCycles=50 topologyCycles=50 componentTopologyCycles=50 sourceDiscoveryCycles=50 precollectedCycles=50 discoveryDepth=20000 batchDepth=20000/);
    assert.match(read(folder + '/cc2d_node_clone_core.log'), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    assert.match(read(folder + '/cc2d_component_model.log'), new RegExp('COMPONENT_MODEL_VERIFIED cycles=100 mode=' + mode + ' vm=false'));
    assert.match(read(folder + '/cc2d_node_lifetime.log'), /NODE_LIFETIME_VERIFIED cycles=100 vm=false/);
}
for (const [name, count] of [['topology', 20], ['restore', 76]]) {
    const before = report(name + '-before'), current = report(name + '-ON'), release = report(name + '-release-ON');
    assert.deepEqual(current.samples, before.samples, name + ' reference');
    assert.deepEqual(current.samples, release.samples, name + ' Release');
    assert.equal(current.samples.length, 2); assert.equal(current.records.length, count); assert.equal(before.records.length, count); assert.equal(release.records.length, 0);
    for (const row of current.records) assert.equal(executed(row).length, 0, name + ' ' + row.operation);
    const fixture = name === 'topology' ? 'prefab-topology' : 'node-component-restore';
    for (const value of [before, current, release]) {
        assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'));
        assert.equal(value.runner, hash('native/tests/2d-poc/run-' + fixture + '.cjs'));
        assert.equal(value.log, hash(value.logFile));
    }
    assert.equal(current.player, hash(phase + '/signed-ON/native-2d-m6-gpu.exe'));
    assert.equal(release.player, hash(phase + '/release-ON/native-2d-m6-gpu.exe'));
    assert.equal(before.player, hash(record.previousDirectory + '/signed-ON/native-2d-m6-gpu.exe'));
}
for (const [name, count] of [['cpp-script-ON', 66], ['cpp-ON', 72], ['cpp-release-ON', 0]]) {
    const value = report(name); assert.deepEqual(value.samples, previous(name).samples, name);
    assert.equal(value.samples.length, 2); assert.equal(value.records.length, count);
    assert.equal(value.fixture, hash('native/tests/2d-poc/prefab-cpp-runtime-fixture.js'));
    assert.equal(value.runner, hash('native/tests/2d-poc/run-prefab-cpp-runtime.cjs'));
    assert.equal(value.log, hash(value.logFile));
    assert.equal(value.player, hash(phase + (name.includes('-release-') ? '/release-ON/' : '/signed-ON/') + 'native-2d-m6-gpu.exe'));
    for (const row of value.records) assert.equal(executed(row).length, 0, name + ' ' + row.operation);
}
assert.deepEqual(report('cpp-ON').samples, report('cpp-release-ON').samples);
for (const name of record.regressionReports) {
    const value = report(name), old = previous(name); assert.deepEqual(value.samples, old.samples, name);
    assert.equal(value.player, hash(phase + (name.includes('-release-') ? '/release-ON/' : '/signed-ON/') + 'native-2d-m6-gpu.exe'));
    if (value.records) {
        assert.deepEqual(value.records.map(row => row.nativeWrites), old.records.map(row => row.nativeWrites), name + ' native writes');
        assert.deepEqual(value.records.filter(row => executed(row).length).map(row => row.operation), old.records.filter(row => executed(row).length).map(row => row.operation), name + ' engine intervals');
    }
}
let intervals = 0;
for (const name of record.zeroRegressionReports) {
    const value = report(name); intervals += value.records.length;
    assert.equal(value.player, hash(phase + '/signed-ON/native-2d-m6-gpu.exe'));
    for (const row of value.records) assert.equal(executed(row).length, 0, name);
}
assert.equal(intervals, 1570); assert.equal(report('input-ON').packetRecords.length, 8);
for (const name of ['composite-ON', 'camera-canvas-ON', 'widgets-ON']) {
    const value = report(name), old = previous(name);
    const stable = value => Object.fromEntries(Object.entries(value).filter(([key]) => !['layoutExecution', 'numericFile', 'player'].includes(key)));
    assert.deepEqual(stable(value), stable(old), name);
    assert.equal(value.player, hash(phase + '/signed-ON/native-2d-m6-gpu.exe'));
}
const stack = report('stack');
for (const [name, expected] of [['current', 64], ['body', 27304], ['prefabCoreExecute', 712], ['prefabExecuteBody', 216], ['cloneProgramExecute', 128], ['cloneGraph', 216], ['topologyImport', 280], ['topologyWalk', 96], ['componentTransaction', 72]]) assert.equal(stack.frames[name].bytes, expected);
for (const object of [stack.prefabCore, stack.prefabPlan, stack.cloneProgram, stack.cloneContext, stack.cloneTopology]) assert.equal(object.object, hash(object.frozen));
for (const folder of ['signed-ON', 'release-ON']) {
    const build = JSON.parse(read(phase + '/' + folder + '/build-result.json'));
    assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    assert.equal(build.player, hash(phase + '/' + folder + '/native-2d-m6-gpu.exe'));
    for (const source of build.sources) assert.equal(hash(source.path), source.sha256);
}
for (const file of ['generated-assets.cpp', 'generated-2d.cpp', 'generated-scene.cpp']) assert.doesNotMatch(read(phase + '/' + file), /\b(?:NodeCloneContext|NodeCloneProgram|NodeCloneTopology|CacheContext)\b|\bjs_cc_Prefab_(?:executeCache|getCache|setCache)\b/);
assert.equal(record.validation.nativeSDK.sha256, '4ff2a08f0c7ab9a6f9126e51aae25ad62e8f9b83d565b2c076d2a865c9813308');
assert.equal(record.validation.webSDK.sha256, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
for (const gate of ['nativeTargetRegistryShared', 'singleTransactionTargetClaim', 'directNativePlanExecution', 'sharedNativeGraphScheduler', 'ordinaryTopologyInstructions', 'coreStagedTopologyImport', 'coreComponentReplacementTransaction', 'nativeSourceAndStagedWalkShared', 'nativeSourceDiscoveryIterative', 'nativeBatchIterative', 'precollectedOrderPreserved']) assert.equal(record.gates[gate], true, gate);
for (const gate of ['cachedTopologyCommitUnified', 'sourceDiscoveryUnified', 'graphKernelUnified', 'bindingCoreCacheUnified', 'allNativeFields', 'explicitNativeCacheScriptProjection', 'activeRootRedirection', 'nativePrefabComplete', 'wholeFrameComplete', 'fullCurrentWindowsCohort', 'sevenConfigurationRollback', 'startupStability', 'performance', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
assert.equal(record.goalComplete, false);
const failure = JSON.parse(read(phase + '/core-first-result.json'));
assert.notEqual(failure.exitCode, 0);
assert.match(read(phase + '/core-first.log'), /PRECOLLECT_CONSTRUCT requested\r?\nPRECOLLECT_CONSTRUCT earlier/);
assert.match(read(phase + '/core-first.log'), /PREFAB_CORE_FAILED precollected roots preserve source discovery constructor order/);
assert.equal(record.validation.sourceDiscoveryDepth, 20000); assert.equal(record.validation.batchDepth, 20000);
assert.equal(record.validation.deepFullCloneVerified, false);
console.log('PREFAB_SOURCE_DISCOVERY_CHECKPOINT_VERIFIED coreConfigurations=2 topologyIntervals=20 restoreIntervals=76 cppIntervals=72 scriptIntervals=66 zeroRegressionIntervals=1570 graphKernelComplete=false');
