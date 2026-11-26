'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected results-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const hash = file => digest(fs.readFileSync(file));
const on = read('batcher-camera-ON.json'), off = read('batcher-camera-OFF.json');
const defaults = read('batcher-camera-components-only.json');
const containers = { ON: read('batcher-containers-ON.json'), OFF: read('batcher-containers-OFF.json'),
    componentDefault: read('batcher-containers-components-only.json') };
const coverageOn = read('batcher-execution-ON.json'), coverageOff = read('batcher-execution-OFF.json');
const driver = read('batcher-driver-ON.json'), rollback = read('batcher-release-rollback.json');
const engine = path.join(directory, 'data/src/cocos-js/cc.js');
assert.equal(hash(engine), on.engineJS);
const singleton = 'const scalableContainerManager = new ScalableContainerManager();';
const source = fs.readFileSync(engine, 'utf8');
assert.equal(source.split(singleton).length, 2);
const staged = digest(source.replace(singleton, singleton + '\nglobalThis.__frameMaintenanceTestManager = scalableContainerManager;'));
for (const [name, camera, state, component, director] of [
    ['batcher-ON', on, containers.ON, 'ON', 'ON'], ['batcher-OFF', off, containers.OFF, 'OFF', 'OFF'],
    ['batcher-components-only', defaults, containers.componentDefault, 'ON', 'OFF'],
]) {
    const cache = fs.readFileSync(path.join(directory, name, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '\\r?$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '\\r?$', 'm'));
    assert.equal(camera.player, hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
    assert.equal(state.player, camera.player);
    assert.equal(camera.engineJS, on.engineJS);
    assert.equal(state.engineJS, on.engineJS);
    assert.equal(state.stagedEngineJS, staged);
    assert.equal(state.fixture, hash('native/tests/2d-poc/frame-maintenance-fixture.js'));
    assert.equal(state.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    assert.equal(state.samples.length, director === 'ON' ? 2 : 1);
    for (const sample of state.samples) {
        assert.equal(sample.native, director === 'ON');
        assert.equal(sample.directBatcher, director === 'ON');
        assert.deepEqual(sample.cases, containers.OFF.samples[0].cases, 'container behavior differs across players or VM restart');
        assert.equal(sample.registered.length, director === 'ON' ? 5 : 8);
        assert.equal(sample.registered.filter(pool => pool.destructor).length, director === 'ON' ? 0 : 2);
    }
    for (const [field, file] of [['uiFixture', 'component-ui-fixture.js'], ['cameraFixture', 'component-camera-canvas-fixture.js'],
        ['rendererFixture', 'component-renderer-fixture.js'], ['compositeFixture', 'component-composite-fixture.js']]) {
        assert.equal(camera[field], hash(path.join('native/tests/2d-poc', file)));
    }
    for (const sample of camera.ui) {
        const { direct, counters, ...behavior } = sample.layoutSignals;
        assert.equal(direct, director === 'ON');
        assert.deepEqual(behavior, { parameters: true, dedup: true, reentrant: true, destructionGC: true });
        assert.deepEqual(counters, component === 'OFF' ? {} : director === 'ON'
            ? { empty: 0, once: 2, after: 0, invalid: 0 } : { empty: 2, once: 2, after: 2, invalid: 2 });
        for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], off.ui[0][field]);
    }
    assert.equal(camera.ui.length, component === 'ON' ? 2 : 1);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) {
        assert.equal(camera[field].length, component === 'ON' ? 2 : 1);
        for (const sample of camera[field]) assert.deepEqual(sample, off[field][0], field + ' differs across profiles or VM restart');
    }
}
assert.deepEqual(containers.ON.batcherLifetime, { invalidated: true, retainedWrapper: true, repeatedAccess: true, gc: true });
assert.deepEqual(containers.ON.batcherExecution.records.map(record => record.operation), ['query', 'sort', 'query', 'sort', 'destroy']);
for (const record of containers.ON.batcherExecution.records) assert.deepEqual(record.scripts, [], 'native batcher executed JS');
for (const record of containers.ON.execution.records) {
    if (['emptyDue', 'boundary', 'builtinsDue', 'notDue', 'largeDelta', 'gcShrink'].includes(record.operation)) assert.deepEqual(record.scripts, []);
}
for (const [coverage, camera, entries, invocations] of [[coverageOn, on, 2, 19], [coverageOff, off, 1, 54]]) {
    assert.equal(coverage.player, camera.player);
    assert.equal(coverage.engineJS, on.engineJS);
    assert.equal(coverage.fixture, hash('native/tests/2d-poc/native-frame-sample-fixture.js'));
    assert.deepEqual(coverage.entries, { min: entries, max: entries });
    assert.deepEqual(coverage.executionCoverage.functionInvocations, { min: invocations, max: invocations });
    assert.equal(coverage.samples.length, 60);
    assert.equal(coverage.after.length, 10);
    for (const frame of [...coverage.samples, ...coverage.after]) {
        assert.deepEqual(frame.gap.executedFunctions, []);
        assert.equal(frame.gap.v8Entries, 0);
    }
}
assert.deepEqual(coverageOn.callbacks, coverageOff.callbacks);
assert.deepEqual(coverageOn.probes, coverageOff.probes);
assert.equal(driver.player, on.player);
assert.equal(driver.engineJS, on.engineJS);
assert.equal(driver.fixture, hash('native/tests/2d-poc/native-driver-fixture.js'));
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) assert.equal(rollback.players[name], hash(path.join(directory, 'batcher-release-' + name, 'native-2d-m6-gpu.exe')));
const checkLog = (name, pattern) => assert.match(fs.readFileSync(path.join(directory, 'batcher-' + name + '.log'), 'utf8'), pattern);
checkLog('unit', /NATIVE_RUNTIME_EVENTS_OK/);
checkLog('smoke', /native 2D PoC: PASS/);
checkLog('tsc', /TSC_OK/);
checkLog('jest', /Test Suites: 11 passed/);
checkLog('jest', /Tests:\s+54 passed/);
checkLog('web', /M6_GPU_ENGINE_READY/);
function compact(report) {
    const dictionary = [], keys = new Map();
    const interval = value => ({ apiEntries: value.v8Entries, promiseReactions: value.promiseReactions,
        functions: value.executedFunctions.map(fn => {
            const key = JSON.stringify(fn);
            if (!keys.has(key)) { keys.set(key, dictionary.length); dictionary.push(fn); }
            return keys.get(key);
        }) });
    const frame = value => ({ id: value.id, end: interval(value.end), gap: interval(value.gap) });
    return { player: report.player, apiEntries: report.entries, executionCoverage: report.executionCoverage,
        samples: report.samples.map(frame), calibration: frame(report.calibration), after: report.after.map(frame), dictionary };
}
const sources = ['cocos/root.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/2d/renderer/Batcher2d.h',
    'native/cocos/2d/renderer/Batcher2d.cpp', 'native/tools/swig-config/2d.i',
    'native/cocos/bindings/manual/jsb_native_batcher.h', 'native/cocos/bindings/manual/jsb_native_batcher.cpp',
    'native/cocos/bindings/manual/jsb_module_register.cpp', 'native/tests/2d-poc/component-perf-probe.h',
    'native/tests/2d-poc/frame-maintenance-fixture.js', 'native/tests/2d-poc/run-frame-maintenance.cjs',
    'native/tests/2d-poc/component-camera-canvas-fixture.js', 'native/tests/2d-poc/test-runtime-events.cpp',
    'native/tests/2d-poc/compare-native-batcher.cjs'];
const report = { date: '2026-11-26', parent: '2e7918d8a0', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Root uses the C++ batcher binding; redundant TS renderer pools removed; whole-frame zero-JS gate pending',
    capability: 'Root._getNativeBatcher2D, installed only after native 2D types in the Native Director profile',
    architecture: { identity: 'Root.batcher2D, Root.getBatcher2D and nativeObj share the canonical C++ Batcher2d wrapper',
        storage: 'C++ owns active draw batches, the native batch pool, descriptor cache and root registry; TS Batcher2D constructor is bypassed',
        pools: 'duplicate TS batch/descriptor pools and CachedArray disappear; current profile has five remaining containers, all without element destructors',
        camera: 'first scene camera with visibility & node.layer, in existing camera-array order; detached/missing scenes return null',
        ownership: 'Root retains native ownership; wrapper has a private Root edge, and an instance destruction notification invalidates borrowed native metadata before deletion',
        teardown: 'cleared wrappers may enter native getters with no State.thisObject; nullable guards and repeated access tested',
        compatibility: 'component ON/Director OFF and OFF/OFF keep their existing TS batcher path; Web unchanged; no C++ serialization or new smart pointers' },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS: on.engineJS,
    containers, native: on, reference: off, componentDefault: defaults, frameDriver: driver,
    frameExecution: { diagnosticOnly: true, performanceComparable: false, ON: compact(coverageOn), OFF: compact(coverageOff) },
    ordinaryReleaseRollback: rollback,
    checks: ['native lifetime notification and null camera lookup without VM', 'native 2D smoke', 'tsc', '11 Jest suites / 54 tests',
        'HTML5 build', 'three native configurations', 'canonical wrapper/no duplicate TS state', 'first visible camera and detached node',
        'C++ query/sort/Root destruction zero actual JS', 'retained wrapper access after destruction and GC', 'two in-process VMs',
        'real camera/Canvas, renderer and composite pixels', 'RAF/Promise/pause/resume/step', 'ON/OFF/ON ordinary release rollback',
        '60 frame+gap samples, getter/Proxy/listener/Promise calibration and 10 subsequent frames'],
    remaining: ['Widget.refreshScene', 'input dispatch and node input state', 'node script child-array publication and hierarchy/activation bridges',
        'other supported module/resource callbacks, platform coverage and whole-frame gates'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified native batcher binding and resource ownership', output);
