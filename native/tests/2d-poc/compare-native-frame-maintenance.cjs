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
const on = read('maintenance-camera-ON.json'), off = read('maintenance-camera-OFF.json');
const defaults = read('maintenance-camera-components-only.json');
const containers = { ON: read('maintenance-containers-ON.json'), OFF: read('maintenance-containers-OFF.json'),
    componentDefault: read('maintenance-containers-components-only.json') };
const coverageOn = read('maintenance-execution-ON.json'), coverageOff = read('maintenance-execution-OFF.json');
const driver = read('maintenance-driver-ON.json'), rollback = read('maintenance-release-rollback.json');
const engineFile = path.join(directory, 'data/src/cocos-js/cc.js');
assert.equal(hash(engineFile), on.engineJS);
const singleton = 'const scalableContainerManager = new ScalableContainerManager();';
const source = fs.readFileSync(engineFile, 'utf8');
assert.equal(source.split(singleton).length, 2);
const stagedHash = digest(source.replace(singleton, singleton + '\nglobalThis.__frameMaintenanceTestManager = scalableContainerManager;'));
for (const [name, camera, state, component, director] of [
    ['maintenance-ON', on, containers.ON, 'ON', 'ON'], ['maintenance-OFF', off, containers.OFF, 'OFF', 'OFF'],
    ['maintenance-components-only', defaults, containers.componentDefault, 'ON', 'OFF'],
]) {
    const cache = fs.readFileSync(path.join(directory, name, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '\\r?$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '\\r?$', 'm'));
    assert.equal(camera.player, hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
    assert.equal(state.player, camera.player);
    assert.equal(camera.engineJS, on.engineJS);
    assert.equal(state.engineJS, on.engineJS);
    assert.equal(state.stagedEngineJS, stagedHash);
    assert.equal(state.fixture, hash('native/tests/2d-poc/frame-maintenance-fixture.js'));
    assert.equal(state.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    assert.equal(state.samples.length, director === 'ON' ? 2 : 1);
    for (const sample of state.samples) {
        assert.equal(sample.native, director === 'ON');
        assert.deepEqual(sample.cases, containers.OFF.samples[0].cases, 'container behavior differs across players or VM restart');
        for (const item of sample.registered) assert.ok(['Pool', 'RecyclePool', 'CachedArray'].includes(item.type), 'unclassified active engine container');
    }
    assert.equal(camera.uiFixture, hash('native/tests/2d-poc/component-ui-fixture.js'));
    assert.equal(camera.ui.length, component === 'ON' ? 2 : 1);
    for (const sample of camera.ui) {
        const { direct, counters, ...behavior } = sample.layoutSignals;
        assert.equal(direct, director === 'ON');
        assert.deepEqual(behavior, { parameters: true, dedup: true, reentrant: true, destructionGC: true });
        assert.deepEqual(counters, component === 'OFF' ? {} : director === 'ON'
            ? { empty: 0, once: 2, after: 0, invalid: 0 } : { empty: 2, once: 2, after: 2, invalid: 2 });
        for (const key of ['full', 'faded', 'sorting']) assert.deepEqual(sample[key], off.ui[0][key]);
    }
    for (const key of ['renderers', 'composite', 'cameraCanvas']) {
        for (const sample of camera[key]) assert.deepEqual(sample, off[key][0], key + ' differs across profiles or VM restart');
    }
}
const records = containers.ON.execution.records;
assert.equal(records.length, Object.keys(containers.ON.samples[0].counts).length * 2);
for (const record of records) {
    if (['emptyDue', 'boundary', 'builtinsDue', 'notDue', 'largeDelta', 'gcShrink'].includes(record.operation)) {
        assert.deepEqual(record.scripts, [], 'native container operation executed JS: ' + record.operation);
    }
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
        if (coverage.native) assert.ok(!frame.dispatch.includes('frameCleanup'), 'TS maintenance stage remains in native frame');
    }
}
assert.deepEqual(coverageOn.callbacks, coverageOff.callbacks);
assert.deepEqual(coverageOn.probes, coverageOff.probes);
assert.equal(driver.player, on.player);
assert.equal(driver.engineJS, on.engineJS);
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) assert.equal(rollback.players[name], hash(path.join(directory, 'maintenance-release-' + name, 'native-2d-m6-gpu.exe')));
const checkLog = (name, pattern) => assert.match(fs.readFileSync(path.join(directory, 'maintenance-' + name + '.log'), 'utf8'), pattern);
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
const sources = ['cocos/game/director.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/core/Director.h',
    'native/cocos/core/Director.cpp', 'native/cocos/core/FrameMaintenance.h',
    'native/cocos/bindings/manual/jsb_frame_maintenance.h', 'native/cocos/bindings/manual/jsb_frame_maintenance.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/tests/2d-poc/component-perf-probe.h',
    'native/tests/2d-poc/frame-maintenance-fixture.js', 'native/tests/2d-poc/run-frame-maintenance.cjs',
    'native/tests/2d-poc/test-runtime-events.cpp', 'native/tests/2d-poc/compare-native-frame-maintenance.cjs'];
const report = { date: '2026-11-26', parent: '7a24dacc97', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'frame-end container clock and built-in shrink algorithms run in C++; whole-frame zero-JS gate pending',
    capability: 'Director._installFrameMaintenance in the Native Director profile; no public user declaration or Web changes',
    architecture: { clock: 'double elapsed/interval in C++; strict >, one pass per update, post-callback subtraction, failure/reentry semantics retained',
        containers: 'C++ reads existing pool storage and performs Pool/RecyclePool/CachedArray shrink; JS object/array identity retained',
        dispatch: 'native Director calls maintenance after node changed-flag cleanup and before END_FRAME, including paused frames',
        userWork: 'dynamic manager/pool overrides, getters and element destructors remain observable, called in existing order with the original receiver',
        ownership: 'one rooted singleton and original method identities released before VM cleanup; no per-pool roots or smart pointers',
        remainingCallbacks: 'legacy renderer/resource pool element destructors are still script callbacks; migrate their owning storage, including redundant TS 2D renderer pools' },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS: on.engineJS,
    containers, native: on, reference: off, componentDefault: defaults, frameDriver: driver,
    frameExecution: { diagnosticOnly: true, performanceComparable: false, ON: compact(coverageOn), OFF: compact(coverageOff) },
    ordinaryReleaseRollback: rollback,
    checks: ['C++ clock without VM', 'native 2D smoke', 'tsc', '11 Jest suites / 54 tests', 'HTML5 build',
        'three native configurations', 'strict threshold, one pass, rounding, dynamic mutation, callback exceptions and reentry',
        'paused frame stage order', 'truncated-element GC', 'two in-process VMs', 'native setter precise coverage with getter/destructor calibration',
        '60 frame+gap samples, getter/Proxy/listener/Promise calibration and 10 subsequent frames', 'ON/OFF/ON ordinary release rollback'],
    remaining: ['Widget.refreshScene', 'input dispatch and node input state', 'node script child-array publication and hierarchy/activation bridges',
        'legacy renderer/resource pool destructors', 'remaining built-in module/resource callbacks, platform coverage and whole-frame gates'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified native frame maintenance', output);
