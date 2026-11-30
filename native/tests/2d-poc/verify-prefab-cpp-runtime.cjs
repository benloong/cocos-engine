'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8').replace(/^\uFEFF/, '');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.resolve(root, file))).digest('hex');
const record = JSON.parse(read('docs/acceptance/native-2d-20261130/native-prefab-cpp-runtime-checkpoint.json'));
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(entry.path), entry.sha256, entry.path);
const phase = record.directory, report = name => JSON.parse(read(phase + '/' + name + '.json'));
const executed = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const tests = ['cc2d_prefab_core', 'cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime'];
for (const mode of ['ON', 'OFF']) {
    const folder = phase + '/core-' + mode, build = JSON.parse(read(folder + '/build-result.json'));
    assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    for (const source of build.sources) assert.equal(hash(source.path), source.sha256);
    for (const flag of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(read(folder + '/CMakeCache.txt'), new RegExp('^' + flag + ':BOOL=' + mode + '$', 'm'));
    const units = [...read(folder + '/build.ninja').matchAll(/^build ([^\r\n]+): CXX_COMPILER[^\r\n]*\r?\n((?:[ \t]+[^\r\n]*\r?\n)*)/gm)];
    let engine = 0, consumers = 0, directorUnits = 0;
    for (const [, name, block] of units) {
        const target = name.replaceAll('\\', '/'), consumer = tests.some(test => target.includes('CMakeFiles/' + test + '.dir/'));
        if (!consumer && !target.includes('CMakeFiles/cocos_engine.dir/')) continue;
        const definitions = /^  DEFINES = (.*)$/m.exec(block)?.[1] || '';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(definitions), mode === 'ON', target);
        if (/(?:^|\/)(?:NativeNodeRuntime|jsb_scene_manual|EventDispatcher)\.cpp\.obj$/.test(target)) {
            assert.equal(/(?:^|\s)-DCC_NATIVE_DIRECTOR=1(?:\s|$)/.test(definitions), mode === 'ON', target); ++directorUnits;
        }
        if (consumer) ++consumers; else ++engine;
    }
    assert.equal(consumers, 4); assert.ok(engine > 400); assert.equal(directorUnits, 3);
    const results = JSON.parse(read(folder + '/results.json')); assert.equal(results.length, 4);
    for (const test of tests) assert.equal(results.find(row => row.test === test)?.exitCode, 0, mode + ' ' + test);
    assert.match(read(folder + '/cc2d_prefab_core.log'), /automaticRuntimeCycles=50 preparedGraphCycles=50/);
    assert.match(read(folder + '/cc2d_node_clone_core.log'), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    assert.match(read(folder + '/cc2d_component_model.log'), new RegExp('COMPONENT_MODEL_VERIFIED cycles=100 mode=' + mode + ' vm=false'));
    assert.match(read(folder + '/cc2d_node_lifetime.log'), /NODE_LIFETIME_VERIFIED cycles=100 vm=false/);
}
const current = report('cpp-ON'), script = report('cpp-script-ON'), before = report('cpp-reference'), release = report('cpp-release-ON');
for (const [value, count] of [[current, 72], [script, 66], [before, 66], [release, 0]]) {
    assert.equal(value.samples.length, 2); assert.equal(value.records.length, count);
    assert.equal(value.engineJS, record.validation.nativeSDK.sha256);
    assert.equal(value.fixture, hash('native/tests/2d-poc/prefab-cpp-runtime-fixture.js'));
    assert.equal(value.runner, hash('native/tests/2d-poc/run-prefab-cpp-runtime.cjs'));
    assert.equal(value.log, hash(value.logFile));
    assert.deepEqual(value.samples[0].results, value.samples[1].results);
    for (const sample of value.samples) assert.equal(sample.results.length, 33);
}
for (const value of [current, script]) for (const row of value.records) assert.equal(executed(row).length, 0, row.operation);
assert.deepEqual(current.samples, release.samples);
for (let vm = 0; vm < 2; ++vm) {
    assert.deepEqual(current.samples[vm].results, script.samples[vm].results);
    let fixedPositions = 0;
    for (let index = 0; index < 33; ++index) {
        const actual = current.samples[vm].results[index], old = before.samples[vm].results[index];
        const live = actual.policy === 'SINGLE_INSTANCE' || (actual.policy === 'AUTO' && actual.i < 2);
        if (live) {
            assert.equal(old.position, 0); assert.equal(actual.position, 5 + actual.i);
            assert.deepEqual({ ...old, position: actual.position }, actual); ++fixedPositions;
        } else assert.deepEqual(actual, old);
        if (actual.policy) {
            assert.equal(actual.count, actual.i + 1);
            assert.equal(actual.cached, actual.policy === 'MULTI_INSTANCE' || (actual.policy === 'AUTO' && actual.i >= 2));
            assert.deepEqual(actual.trace, ['root:true', 'user:true']);
        }
    }
    assert.equal(fixedPositions, 12);
    assert.deepEqual(current.samples[vm].nativeOnly, ['stack', 'compile', vm ? 'expired-vm' : 'keep-vm']);
    assert.deepEqual(script.samples[vm].nativeOnly, []);
}
for (const name of record.regressionReports) {
    const value = report(name), previous = JSON.parse(read(record.previousDirectory + '/' + name + '.json'));
    assert.deepEqual(value.samples, previous.samples, name);
    assert.equal(value.player, hash(phase + (name.includes('-release-') ? '/release-ON/' : '/signed-ON/') + 'native-2d-m6-gpu.exe'));
    if (value.records) {
        assert.deepEqual(value.records.map(row => row.nativeWrites), previous.records.map(row => row.nativeWrites), name + ' native writes');
        const oldResidual = previous.records.filter(row => executed(row).length).length;
        const residual = value.records.filter(row => executed(row).length).length;
        assert.ok(residual <= oldResidual, name + ' engine intervals increased');
        const residuals = {'components-ON': 2, 'cache-ON': 6, 'reference-ON': 4};
        assert.equal(residual, residuals[name] || 0, name);
    }
}
for (const [name, count, writes] of [['transform-ON', 30, 178], ['fields-ON', 28, 112], ['components-ON', 38, 98]]) {
    const value = report(name); assert.equal(value.records.length, count);
    assert.equal(value.records.reduce((sum, row) => sum + row.nativeWrites.filter(field => name !== 'transform-ON' || field >= 9).length, 0), writes);
}
let intervals = 0;
for (const name of record.zeroRegressionReports) {
    const value = report(name); intervals += value.records.length;
    for (const row of value.records) assert.equal(executed(row).length, 0, name);
}
assert.equal(intervals, 1570); assert.equal(report('input-ON').packetRecords.length, 8);
for (const name of ['composite-ON', 'camera-canvas-ON', 'widgets-ON']) {
    const value = report(name), previous = JSON.parse(read(record.previousDirectory + '/' + name + '.json'));
    assert.equal(value.engineJS, record.validation.nativeSDK.sha256);
    assert.equal(value.player, hash(phase + '/signed-ON/native-2d-m6-gpu.exe'));
    if (name !== 'widgets-ON') {
        assert.equal(value.restarted, true); assert.equal(value.executionObserverSessions, 2);
        for (const key of ['calls', 'before', 'after', 'ui', 'renderers', 'composite']) {
            assert.ok(value[key]); assert.deepEqual(value[key], previous[key], name + ' ' + key);
        }
        if (name === 'camera-canvas-ON') assert.deepEqual(value.cameraCanvas, previous.cameraCanvas);
    } else {
        const stable = value => Object.fromEntries(Object.entries(value).filter(([key]) => !['numericFile', 'player'].includes(key)));
        assert.deepEqual(stable(value), stable(previous));
        assert.equal(value.vmRuns, 2);
    }
}
const stack = report('stack');
for (const [name, expected] of [['current', 64], ['body', 27304], ['prefabCoreExecute', 192], ['prefabExecuteBody', 192]]) assert.equal(stack.frames[name].bytes, expected);
for (const obj of [stack.prefabCore, stack.prefabPlan]) assert.equal(obj.object, hash(obj.frozen));
for (const folder of ['signed-ON', 'release-ON']) {
    const build = JSON.parse(read(phase + '/' + folder + '/build-result.json'));
    assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    assert.equal(build.player, hash(phase + '/' + folder + '/native-2d-m6-gpu.exe'));
    for (const source of build.sources) assert.equal(hash(source.path), source.sha256);
}
assert.doesNotMatch(read(phase + '/generated-assets.cpp'), /\bjs_cc_Prefab_(?:setScriptRuntime|getScriptRuntime|instantiateGraph|setCache|isCacheScriptOwned)\b/);
assert.equal(record.gates.automaticCppScriptRuntime, true); assert.equal(record.gates.rawNativePrefabCacheRoot, true);
assert.equal(record.gates.actualNativeTransformCommit, true);
for (const gate of ['graphKernelUnified', 'bindingCoreCacheUnified', 'allNativeFields', 'explicitNativeCacheScriptProjection', 'activeRootRedirection', 'nativePrefabComplete', 'wholeFrameComplete', 'fullCurrentWindowsCohort', 'sevenConfigurationRollback', 'startupStability', 'performance', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
assert.equal(record.goalComplete, false);
console.log('PREFAB_CPP_RUNTIME_CHECKPOINT_VERIFIED cppIntervals=72 scriptIntervals=66 legacyPositionFixesPerVM=12 coreConfigurations=2 zeroRegressionIntervals=1570 fullFrame=false');
