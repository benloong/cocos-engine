'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const digest = value => crypto.createHash('sha256').update(value).digest('hex'), hash = file => digest(fs.readFileSync(file));
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pointer-source-' + name + '.json'), 'utf8'));
const snapshot = (name, release = false) => path.join(directory, 'pointer-source-' + (release ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const bundle = fs.readFileSync(path.join(directory, 'pointer-source-data/src/cocos-js/cc.js'), 'utf8'), engineJS = digest(bundle);
let touchBundle = bundle;
for (const [from, to] of [
    ['if (sys.hasFeature(sys.Feature.INPUT_TOUCH))', 'if (true)'],
    ['const shouldSimulateTouch = !sys.hasFeature(sys.Feature.INPUT_TOUCH);', 'const shouldSimulateTouch = false;'],
    ['simulate: !sys.hasFeature(sys.Feature.INPUT_TOUCH)', 'simulate: false'],
]) { assert.equal(touchBundle.split(from).length, 2); touchBundle = touchBundle.replace(from, to); }
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name); assert.equal(value.engineJS, engineJS, name);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js')); return value;
};
const zeroApi = ['coldMouse', 'idleMove', 'afterSourceOff', 'emptyTouch', 'afterOverride', 'afterEventPrototype', 'afterDrain'];
const forbidden = ['EventMouse', 'EventTouch', '_ccprivate$_dispatchEvent', '_ccprivate$_dispatchMouseWheel', '_ccprivate$_getLocation',
    '_simulateEventTouch', '_dispatchEventTouch', '_dispatchEventMouse', 'get devicePixelRatio'];
const profiles = {}, comparisons = {};
for (const prefix of ['', 'touch-']) {
    const functional = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(prefix + name, name, 'pointer-source')]));
    const before = read(prefix + 'before'); assert.equal(before.player, hash(path.join(directory, 'input-forward-signed-ON/native-2d-m6-gpu.exe')));
    assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, functional.ON.fixture);
    const expectedBundle = prefix ? digest(touchBundle) : engineJS;
    for (const value of [...Object.values(functional), before]) {
        assert.equal(value.touchProfile, !!prefix); assert.equal(value.testBundle, expectedBundle);
        assert.equal(value.testBundleTransform, prefix ? 'enable constructor touch registration and disable mouse simulation at three anchors' : null);
        assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
        assert.equal(value.samples[0].cases.nodeTouch, prefix ? 1 : 0); assert.equal(value.samples[0].cases.nodeMouse, true);
    }
    assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
    for (const sample of functional.ON.samples) {
        for (const name of zeroApi) assert.equal(sample.counts[name], 0, prefix + name);
        assert.equal(sample.counts.afterCapacity, 32, 'Map deletion maintenance');
    }
    const names = Object.keys(functional.ON.samples[0].counts); assert.equal(functional.ON.records.length, names.length * 2);
    for (const record of functional.ON.records) {
        if (zeroApi.includes(record.operation) || record.operation === 'afterCapacity') assert.deepEqual(record.scripts, [], record.operation);
        if (['selected', 'selectedTouch', 'microtasks'].includes(record.operation)) for (const script of record.scripts) if (script.url === 'src/cocos-js/cc.js') {
            for (const fn of script.functions) assert.ok(!forbidden.includes(fn.functionName), record.operation + ': ' + fn.functionName);
        }
        if (record.operation === 'getterFailure') assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'sourceLocationFailure' && fn.ranges[0].count === 1));
    }
    assert.ok(before.samples[0].counts.coldMouse > 0); assert.ok(before.records.some(record => record.operation === 'coldMouse' && record.scripts.length));
    comparisons[prefix ? 'touchConstructorProfile' : 'windowsDefault'] = Object.fromEntries(names.map(name => [name, {
        before: before.samples[0].counts[name], after: functional.ON.samples[0].counts[name],
    }]));
    profiles[prefix ? 'touchConstructorProfile' : 'windowsDefault'] = { functional, before };
}
const regressions = Object.fromEntries(['frame', 'forward', 'routing', 'packets', 'manager'].map(name => [name,
    checked(name, 'ON', ({ frame: 'input-frame', forward: 'input-forward', routing: 'input-dispatch', packets: 'pointer-input', manager: 'touch-manager' })[name])]));
const execution = checked('execution'); assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, name);
    const cache = fs.readFileSync(path.join(snapshot(name), 'CMakeCache.txt'), 'utf8'); assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const oldBundle = read('old-bundle'); assert.equal(oldBundle.player, players.ON); assert.equal(oldBundle.engineJS, hash(path.join(directory, 'input-forward-data/src/cocos-js/cc.js')));
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    assert.doesNotMatch(fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'pointer-source-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ': ' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', 'c4116739a9', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web/PAL implementation changed: ' + file);
const sources = [...new Set([...changed, 'cocos/input/pointer-source.jsb.ts', 'native/CMakeLists.txt', 'native/cocos/core/input/PointerInput.h',
    ...['jsb_pointer_source.h', 'jsb_pointer_source.cpp', 'jsb_input_frame.cpp', 'NativeEventScope.h', 'NativeEventScope.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['test-pointer-input.cpp', 'pointer-source-fixture.js', 'run-pointer-source.cjs', 'verify-pointer-source.cjs', 'component-perf-probe.h'].map(file => 'native/tests/2d-poc/' + file)])];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record,
    scripts: record.scripts.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) })) });
const report = { date: '2026-11-27', parent: 'c4116739a9', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default pointer cache conversion and shared mouse state run in C++; producers/native cache pools/OS frontend pending',
    defaultPointerSourceConversionGate: true, sharedNativeMouseStateGate: true, directPacketQueueOwnershipGate: true,
    sourceListenerScopeAndReentryGate: true, calleeAndArgumentEvaluationGate: true, inputSlotMicrotaskGate: true,
    sourceNodeHitAndSwallowGate: true, touchConstructorBatchDiagnosticGate: true, vmRestartGate: true,
    namedZeroActualJsGate: true, namedZeroApiGate: true, allNamedApiZeroGate: false,
    materializedMapMaintenance: { operation: 'afterCapacity', apiEntries: 32, actualJsFunctions: 0 },
    rawProducerGate: false, nativeCachePoolGate: false, sourceEventTargetGate: false, platformFrontendGate: false,
    physicalWindowsTouchGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, touchTestBundle: digest(touchBundle), players, zeroApi, comparisons,
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    profiles: Object.fromEntries(Object.entries(profiles).map(([name, value]) => [name, {
        functional: Object.fromEntries(Object.entries(value.functional).map(([mode, result]) => [mode, compact(result)])), before: compact(value.before),
    }])), regressions: Object.fromEntries(Object.entries(regressions).map(([name, value]) => [name, compact(value)])), execution, cameras, oldBundle, rollback, logs,
    limitations: ['measured pointer intervals begin after raw cache production; the existing platform/jsb callbacks and cache push still execute script',
        'the touch constructor profile changes exactly three startup anchors in copied test data; it does not prove touch hardware or a platform frontend',
        'capacity diagnostics retain the actual adapter and materialize Map; subsequent Map::Delete maintenance has nonzero raw API count and no actual JS',
        'selected callback intervals retain event-view/user API VM visits; these diagnostics do not establish CPU or allocation gains',
        'native cache pools, raw producer ordering, generic source/compatibility event targets, other devices, OS messages and built-in controls remain pending',
        'full legacy OFF Node/UITransform GC remains outside the accepted scope'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_POINTER_SOURCE_VERIFIED', output);
