'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected results-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const on = read('layout-signals-camera-ON.json'), off = read('layout-signals-camera-OFF.json');
const defaults = read('layout-signals-camera-components-only.json');
const regionOn = read('layout-signals-regions-ON.json'), regionDefault = read('layout-signals-regions-components-only.json');
const coverageOn = read('layout-signals-execution-ON.json'), coverageOff = read('layout-signals-execution-OFF.json');
const rollback = read('layout-signals-release-rollback.json');
const engineFile = path.join(directory, 'data/src/cocos-js/cc.js');
assert.equal(hash(engineFile), on.engineJS);
const engineSource = fs.readFileSync(engineFile, 'utf8');
const forwarderAssignment = engineSource.indexOf('proto._onNativeTransformChange = function');
assert.ok(forwarderAssignment >= 0, 'missing legacy layout forwarder');
const forwarderOffset = engineSource.indexOf('function', forwarderAssignment);
const behavior = { parameters: true, dedup: true, reentrant: true, destructionGC: true };
const nativeCounters = { empty: 0, once: 2, after: 0, invalid: 0 };
const oldCounters = { empty: 2, once: 2, after: 2, invalid: 2 };
for (const [name, value, component, director] of [
    ['layout-signals-ON', on, 'ON', 'ON'], ['layout-signals-OFF', off, 'OFF', 'OFF'],
    ['layout-signals-components-only', defaults, 'ON', 'OFF'],
]) {
    const cache = fs.readFileSync(path.join(directory, name, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '\\r?$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '\\r?$', 'm'));
    assert.equal(value.player, hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
    assert.equal(value.engineJS, on.engineJS);
    assert.equal(value.uiFixture, hash('native/tests/2d-poc/component-ui-fixture.js'));
    assert.equal(value.ui.length, component === 'ON' ? 2 : 1);
    for (const sample of value.ui) {
        const { direct, counters, ...actual } = sample.layoutSignals;
        assert.deepEqual(actual, behavior);
        assert.equal(direct, director === 'ON');
        assert.deepEqual(counters, component === 'OFF' ? {} : direct ? nativeCounters : oldCounters);
        assert.deepEqual(sample.full, off.ui[0].full);
        assert.deepEqual(sample.faded, off.ui[0].faded);
        assert.deepEqual(sample.sorting, off.ui[0].sorting);
    }
    for (const key of ['renderers', 'composite', 'cameraCanvas']) {
        for (const sample of value[key]) assert.deepEqual(sample, off[key][0], key + ' differs across profiles or VM restart');
    }
}
for (const [regions, camera, direct] of [[regionOn, on, true], [regionDefault, defaults, false]]) {
    assert.equal(regions.player, camera.player);
    assert.equal(regions.engineJS, camera.engineJS);
    assert.equal(regions.uiFixture, camera.uiFixture);
    assert.deepEqual(regions.ui, camera.ui);
    assert.equal(regions.executionObserverSessions, 2);
    assert.equal(regions.layoutExecution.records.length, 8);
    const records = regions.layoutExecution.records;
    for (let vm = 0; vm < 2; ++vm) {
        for (const step of [0, 2, 3]) {
            const scripts = records[vm * 4 + step].scripts;
            if (direct) assert.deepEqual(scripts, [], 'native layout executed unrequested JS');
            else assert.ok(scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions)
                .some(fn => fn.ranges[0].startOffset === forwarderOffset && fn.ranges[0].count === 2),
                'reference did not exercise the old TS layout forwarder');
        }
        const functions = records[vm * 4 + 1].scripts.flatMap(script => script.functions);
        for (const name of ['onSize', 'onAnchor']) {
            assert.equal(functions.filter(fn => fn.functionName === name && fn.ranges[0].count === 1).length, 1);
        }
    }
}
for (const [coverage, camera, entries, invocations] of [[coverageOn, on, 3, 24], [coverageOff, off, 1, 54]]) {
    assert.equal(coverage.player, camera.player);
    assert.equal(coverage.engineJS, camera.engineJS);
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
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.deepEqual(rollback.launches.map(value => value.layoutSignals.direct), [true, false, true]);
for (const name of ['ON', 'OFF']) assert.equal(rollback.players[name], hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
const checkLog = (name, pattern) => assert.match(fs.readFileSync(path.join(directory, 'layout-signals-' + name + '.log'), 'utf8'), pattern);
checkLog('unit', /NATIVE_RUNTIME_EVENTS_OK/);
checkLog('smoke', /native 2D PoC: PASS/);
checkLog('tsc', /TSC_OK/);
checkLog('jest', /Test Suites: 7 passed/);
checkLog('jest', /Tests:\s+40 passed/);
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
const sources = ['cocos/2d/framework/ui-transform.jsb.ts', 'native/cocos/2d/framework/UITransform.h',
    'native/cocos/2d/framework/UITransform.cpp', 'native/cocos/core/Director.cpp', 'native/cocos/core/event/RuntimeEventTarget.h',
    'native/cocos/bindings/manual/jsb_node_events.cpp', 'native/cocos/bindings/jswrapper/v8/FrameTrace.h',
    'native/cocos/bindings/jswrapper/v8/ScriptEngine.cpp', 'native/tools/swig-config/2d.i',
    'native/tests/2d-poc/component-perf-probe.h', 'native/tests/2d-poc/component-ui-fixture.js',
    'native/tests/2d-poc/test-runtime-events.cpp', 'native/tests/2d-poc/run-frame-baseline.cjs',
    'native/tests/2d-poc/layout-execution-coverage.cjs', 'native/tests/2d-poc/run-component-release-rollback.cjs',
    'native/tests/2d-poc/compare-native-layout-signals.cjs'];
const report = { date: '2026-11-26', parent: '1f69a91af0', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'UITransform size/anchor signals owned by C++; whole-frame zero-JS gate pending',
    capability: 'Node._installUITransformSignals exists only in the native Director profile; old binaries/default Director OFF retain the TS forwarder',
    architecture: { dispatch: 'C++ RuntimeEventTarget selects listeners; no script listener means no argument adaptation or JS execution',
        anchor: 'borrowed native value token resolves the original JS Vec2 lazily once per synchronous emission; a scoped root preserves identity through reentry/destruction/GC',
        ownership: 'explicit source addRef/release during synchronous setters, private wrapper view table; no extra per-view global root or smart pointers',
        serialization: 'JSB retains class metadata/value views and TS serialization; C++ has no serialize/deserialize',
        compatibility: 'Web implementation unchanged; component ON/Director OFF and OFF/OFF verified' },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS: on.engineJS,
    cases: behavior, apiCounters: { native: nativeCounters, componentDefault: oldCounters },
    native: on, reference: off, componentDefault: defaults,
    mutationExecution: { diagnosticOnly: true, performanceComparable: false,
        native: regionOn.layoutExecution, componentDefault: regionDefault.layoutExecution },
    frameExecution: { diagnosticOnly: true, performanceComparable: false, ON: compact(coverageOn), OFF: compact(coverageOff) },
    ordinaryReleaseRollback: rollback,
    checks: ['C++ without VM', 'native 2D smoke', 'tsc', '7 Jest suites / 40 tests', 'HTML5 build',
        'three native configurations', 'native setter precise-coverage checkpoints across two VMs',
        'argument identity/arity/receiver/dedup/reentry/destruction/GC', 'ON/OFF/ON ordinary release rollback',
        '60 frame+gap samples, getter/Proxy/listener/Promise calibration and 10 subsequent frames'],
    remaining: ['Widget.refreshScene', 'input dispatch and node input state', 'node script child-array publication and hierarchy/activation bridges',
        'container maintenance', 'remaining planned module/platform and whole-frame gates'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified native UITransform layout signals', output);
