'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-callback-' + name + '.json'), 'utf8'));
const snapshot = (name, release = false) => path.join(directory, 'input-callback-' + (release ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const engineJS = hash(path.join(directory, 'input-callback-data/src/cocos-js/cc.js'));
const checked = (name, mode = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[mode], name); assert.equal(value.engineJS, engineJS, name);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js')); return value;
};
const direct = Object.fromEntries(['ON', 'OFF', 'components-only'].map(mode => [mode, checked(mode, mode, 'input-callback')]));
const directBefore = read('before'); assert.equal(directBefore.player, hash(path.join(directory, 'pointer-callback-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(directBefore.engineJS, engineJS); assert.equal(directBefore.fixture, direct.ON.fixture);
const engineFree = name => ['selected', 'proxyReceiver', 'nodeReceiver', 'scriptReceiver', 'scriptFlagsOverride', 'scriptFlagsInvalid', 'once', 'hookGetter', 'applyOverride', 'afterApply', 'applyGetterError',
    ...Array.from({ length: 9 }, (_, i) => 'error' + i), ...Array.from({ length: 9 }, (_, i) => 'receiver' + i)].includes(name);
const emptyDirect = ['empty', 'afterOff', 'afterOnce', 'afterErrors', 'afterDrain'];
for (const [mode, value] of Object.entries(direct)) {
    assert.equal(value.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
        assert.ok(Object.values(sample.fidelity).every(value => value === true), mode + ': raw exception fidelity');
        assert.equal(sample.callStyle, mode === 'ON' ? 'apply' : 'call');
    }
}
assert.equal(direct.ON.samples.length, 2); assert.deepEqual(direct.ON.samples[0], direct.ON.samples[1]);
assert.equal(direct.ON.records.length, direct.ON.samples[0].observations.length * 2);
for (const sample of direct.ON.samples) for (const name of emptyDirect) assert.equal(sample.counts[name], 0);
for (const record of direct.ON.records) {
    if (emptyDirect.includes(record.name)) assert.deepEqual(record.scripts, []);
    if (engineFree(record.name)) assert.ok(!record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), record.name);
}
for (const sample of directBefore.samples) assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
assert.equal(directBefore.samples[0].fidelity.native6, false, 'old Symbol corruption calibration');
assert.equal(directBefore.samples[0].fidelity.native7, false, 'old large BigInt corruption calibration');
assert.ok(directBefore.records.some(record => record.name === 'selected' && record.scripts.some(script => script.url === 'src/cocos-js/cc.js')));
const caches = Object.fromEntries(['ON', 'OFF', 'components-only'].map(mode => [mode, checked('cache-' + mode, mode, 'pointer-cache')]));
const callbacks = Object.fromEntries(['ON', 'OFF', 'components-only'].map(mode => [mode, checked('pointer-' + mode, mode, 'pointer-callback')]));
const beforeCallback = read('pointer-before'); assert.equal(beforeCallback.player, hash(path.join(directory, 'pointer-callback-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(beforeCallback.engineJS, engineJS); assert.equal(beforeCallback.fixture, callbacks.ON.fixture);
for (const value of [...Object.values(callbacks), beforeCallback]) for (const sample of value.samples) assert.deepEqual(sample.cases, callbacks.ON.samples[0].cases);
assert.equal(callbacks.ON.samples.length, 2); assert.deepEqual(callbacks.ON.samples[0], callbacks.ON.samples[1]);
const defaultCallback = name => /^(cold|convenience|detached|reentrant|copy|view|after)/.test(name);
for (const sample of callbacks.ON.samples) for (const { name, kind } of sample.observations) if (defaultCallback(name)) assert.equal(sample.counts[name], kind === 'callback' ? 1 : 0, name);
for (const [mode, result] of Object.entries(callbacks)) {
    assert.equal(result.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    assert.equal(result.records.length, result.samples[0].observations.length * result.samples.length);
    if (mode === 'ON') for (const record of result.records) {
        if (defaultCallback(record.name)) assert.deepEqual(record.scripts, [], record.name);
        if (record.name === 'foreign') assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'selectedForeignHandle'));
    } else assert.ok(result.records.some(record => record.name === 'coldDown' && record.scripts.length), 'original callback calibration');
}
const ingress = Object.fromEntries(['ON', 'OFF', 'components-only'].map(mode => [mode, checked('ingress-' + mode, mode, 'pointer-ingress')]));
for (const [mode, result] of Object.entries(ingress)) {
    assert.equal(result.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    assert.equal(result.osCounts.length, result.samples.length); assert.equal(result.osRecords.length, result.samples.length);
    for (const sample of result.samples) { assert.deepEqual(sample.cases, ingress.ON.samples[0].cases); assert.equal(sample.cases.osMouse, 1); }
    for (const count of result.osCounts) { assert.equal(count.observed, 1); if (mode === 'ON') assert.equal(count.entries, 0); else assert.ok(count.entries > 0); }
    for (const scripts of result.osRecords) { if (mode === 'ON') assert.deepEqual(scripts, []); else assert.ok(scripts.length); }
    assert.equal(result.records.length, result.samples[0].observations.length * result.samples.length);
    if (mode === 'ON') {
        for (const record of result.records) if (/^(cold|reentrant|view|projected|retained|afterOverrides|afterOverridePacket|cancel)/.test(record.name)) assert.deepEqual(record.scripts, [], record.name);
    } else assert.ok(result.records.some(record => record.name === 'coldDown' && record.scripts.length));
}
assert.equal(ingress.ON.samples.length, 2); assert.deepEqual(ingress.ON.samples[0], ingress.ON.samples[1]);
const admissionComparisons = Object.fromEntries(ingress.ON.samples[0].observations.filter(row => row.kind === 'ingress').map(({ name }) => [name,
    Object.fromEntries(Object.entries(ingress).map(([mode, value]) => [mode, value.samples[0].counts[name]]))]));
for (const value of Object.values(caches)) {
    assert.equal(value.probe, hash('native/tests/2d-poc/component-perf-probe.h'));
    for (const sample of value.samples) assert.deepEqual(sample.cases, caches.ON.samples[0].cases);
}
assert.equal(caches.ON.samples.length, 2); assert.deepEqual(caches.ON.samples[0], caches.ON.samples[1]);
const zeroApi = ['directMouse', 'directTouch', 'directPackets', 'copiedPackets', 'afterView', 'cleanupTouch'];
const zeroActualJS = [...zeroApi, 'pushMouse', 'pushTouch', 'viewMousePush', 'viewTouchPush', 'viewMouseGrowth', 'viewTouchGrowth'];
for (const sample of caches.ON.samples) {
    for (const name of zeroApi) assert.equal(sample.counts[name], 0, name);
    for (const name of ['pushMouse', 'pushTouch', 'viewMousePush', 'viewTouchPush', 'viewMouseGrowth', 'viewTouchGrowth']) assert.equal(sample.counts[name], 1, 'actual native V8 function call remains visible');
}
assert.equal(caches.ON.records.length, caches.ON.samples[0].observations.length * 2);
for (const record of caches.ON.records) if (zeroActualJS.includes(record.name)) assert.deepEqual(record.scripts, [], record.name);
for (const mode of ['OFF', 'components-only']) for (const name of ['pushMouse', 'pushTouch', 'viewMousePush', 'viewTouchPush', 'viewMouseGrowth', 'viewTouchGrowth'])
    assert.ok(caches[mode].records.some(record => record.name === name && record.scripts.length), 'script cache calibration');
const sources = {};
for (const prefix of ['default', 'touch']) {
    sources[prefix] = Object.fromEntries(['ON', 'OFF', 'components-only'].map(mode => [mode, checked(prefix + '-source-' + mode, mode, 'pointer-source')]));
    const before = read(prefix + '-source-before'); assert.equal(before.player, hash(path.join(directory, 'pointer-callback-signed-ON/native-2d-m6-gpu.exe')));
    assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, sources[prefix].ON.fixture); sources[prefix].before = before;
    for (const value of Object.values(sources[prefix])) {
        assert.equal(value.touchProfile, prefix === 'touch'); assert.equal(value.testBundle, sources[prefix].ON.testBundle);
        for (const sample of value.samples) assert.deepEqual(sample.cases, sources[prefix].ON.samples[0].cases);
    }
    assert.equal(sources[prefix].ON.samples.length, 2);
    for (const sample of sources[prefix].ON.samples) {
        for (const name of ['coldMouse', 'idleMove', 'afterSourceOff', 'emptyTouch', 'afterOverride', 'afterEventPrototype', 'afterDrain']) assert.equal(sample.counts[name], 0, prefix + name);
        assert.equal(sample.counts.afterCapacity, 32);
    }
    for (const record of sources[prefix].ON.records) if (['coldMouse', 'idleMove', 'afterSourceOff', 'emptyTouch', 'afterOverride', 'afterEventPrototype', 'afterDrain', 'afterCapacity'].includes(record.operation)) assert.deepEqual(record.scripts, []);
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
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const oldBundle = read('old-bundle'); assert.equal(oldBundle.player, players.ON); assert.equal(oldBundle.engineJS, hash(path.join(directory, 'pointer-callback-data/src/cocos-js/cc.js')));
const oldIngress = read('old-ingress'); assert.equal(oldIngress.player, players.ON); assert.equal(oldIngress.engineJS, oldBundle.engineJS);
assert.equal(oldIngress.fixture, ingress.ON.fixture); assert.deepEqual(oldIngress.samples[0].cases, ingress.ON.samples[0].cases);
for (const count of oldIngress.osCounts) assert.equal(count.entries, 0, 'stage 13 bundle retains native bus admission');
const oldCallback = read('old-pointer'); assert.equal(oldCallback.player, players.ON); assert.equal(oldCallback.engineJS, oldBundle.engineJS);
assert.equal(oldCallback.fixture, callbacks.ON.fixture); assert.deepEqual(oldCallback.samples[0].cases, callbacks.ON.samples[0].cases);
assert.equal(oldCallback.samples[0].native, true, 'stage 14 bundle retains native pointer callbacks');
const directOld = read('old-callback'); assert.equal(directOld.player, players.ON); assert.equal(directOld.engineJS, oldBundle.engineJS);
assert.equal(directOld.fixture, direct.ON.fixture); assert.equal(directOld.samples.length, 2); assert.deepEqual(directOld.samples[0], directOld.samples[1]);
for (const sample of directOld.samples) { assert.deepEqual(sample.cases, direct.ON.samples[0].cases); assert.ok(Object.values(sample.fidelity).every(value => value === true)); }
assert.ok(directOld.records.some(record => record.name === 'selected' && record.scripts.some(script => script.url === 'src/cocos-js/cc.js')), 'old bundle retains actual callback wrapper');
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    assert.doesNotMatch(fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'input-callback-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', 'bfa894a87b', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.deepEqual(changed, ['cocos/core/event/native-event-bridge.jsb.ts', 'cocos/input/input-dispatch.jsb.ts', 'cocos/scene-graph/component.jsb.ts']);
const sourceFiles = ['cocos/input/pointer-source.jsb.ts', 'native/CMakeLists.txt',
    ...changed,
    'native/cocos/bindings/event/EventDispatcher.cpp', 'native/cocos/bindings/event/EventDispatcher.h',
    ...['PointerInput.h', 'PointerInput.cpp', 'PointerPacketCache.h'].map(file => 'native/cocos/core/input/' + file),
    ...['jsb_pointer_cache.h', 'jsb_pointer_cache.cpp', 'jsb_pointer_source.h', 'jsb_pointer_source.cpp', 'jsb_input_frame.cpp', 'jsb_input_dispatch.cpp', 'NativeEventScope.h', 'NativeEventScope.cpp', 'jsb_scene_manual.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'test-pointer-input.cpp', 'pointer-cache-fixture.js', 'run-pointer-cache.cjs', 'pointer-ingress-fixture.js', 'run-pointer-ingress.cjs', 'pointer-callback-fixture.js', 'run-pointer-callback.cjs', 'input-callback-fixture.js', 'run-input-callback.cjs', 'verify-input-callback.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record, scripts: record.scripts.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) })) });
const report = { date: '2026-11-27', parent: 'bfa894a87b', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'selected Input function callbacks run directly from C++ with raw exception forwarding and native ScriptComponent flags accessors; source and compatibility targets remain pending',
    nativeCachePoolGate: true, ordinaryCachePushGate: true, nativeValueProducerDiagnosticGate: true,
    testedLiveCacheViewGate: true, cacheSnapshotAndReentryGate: true, copyIsolationGate: true, vmRestartGate: true,
    namedZeroActualJsGate: true, namedZeroApiGate: true, allNamedApiZeroGate: false,
    defaultPointerBusProducerGate: true, singleWindowPostedWindowsMouseGate: true, exposedViewNativeIngressGate: true,
    explicitPointerCallbacksGate: true, mouseConvenienceMethodsGate: true, rawArgumentAndPrimitiveCacheGate: true,
    directInputFunctionCallbacksGate: true, nativeScriptComponentFlagsGate: true, rawInputExceptionFidelityGate: true,
    rawProducerGate: false, sourceEventTargetGate: false, platformFrontendGate: false, multiWindowGate: false,
    physicalWindowsTouchGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, zeroApi, zeroActualJS, admissionComparisons, engineJS, players,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct: Object.fromEntries(Object.entries(direct).map(([mode, value]) => [mode, compact(value)])),
    directBefore: compact(directBefore), directOld: compact(directOld), callbacks: Object.fromEntries(Object.entries(callbacks).map(([mode, value]) => [mode, compact(value)])),
    beforeCallback: compact(beforeCallback), oldCallback: compact(oldCallback), ingress: Object.fromEntries(Object.entries(ingress).map(([mode, value]) => [mode, compact(value)])),
    caches: Object.fromEntries(Object.entries(caches).map(([mode, value]) => [mode, compact(value)])),
    sources: Object.fromEntries(Object.entries(sources).map(([name, values]) => [name, Object.fromEntries(Object.entries(values).map(([mode, value]) => [mode, compact(value)]))])),
    regressions: Object.fromEntries(Object.entries(regressions).map(([name, value]) => [name, compact(value)])), execution, cameras, oldBundle, oldIngress: compact(oldIngress), rollback, logs,
    limitations: ['EventDispatcher still constructs and updates shared raw V8 objects in C++; no allocation savings are established',
        'explicit callbacks are native; custom cache functions/getters and non-ordinary copy payloads retain actual adapters, some of which still execute engine script',
        'normal explicit host calls retain one V8/native-function API entry even when actual script coverage is empty; CPU and allocation gains are not established',
        'the old stage 14 bundle retains actual Input script wrappers and flags facades; raw exception forwarding still preserves values with the new player',
        'Input on/off/emit thin methods and event utility methods may still execute script when explicitly called; default selected callback intervals exclude registration work',
        'the existing native Input callback.apply convention is retained; full OFF keeps the original target callback.call convention, with separate override calibration',
        'node user callbacks, source event targets and selected SystemEvent forwarding still have script adapters; this is shared invocation/error groundwork, not full source migration',
        'the real OS diagnostic covers one posted WM_MOUSEMOVE in window 1; touch/cancel/window-transition batches are bus-injected, not hardware input; wider OS/window/background gates remain open',
        'ordinary live-view admission selects native push with one raw API entry and no actual JS; readonly raw fields retain original Set API behavior',
        'cache.push called from V8 still has one raw API/native-function entry; actual script coverage is empty; CPU/GC/allocation gains are not established',
        'extension payloads, accessors and opaque storage/length select the existing actual adapter; ordinary materialized rows continue in C++',
        'touch constructor profile changes exactly three startup anchors; it does not prove physical touch input',
        'materialized touch Map maintenance retains 32 native Map::Delete API entries in afterCapacity, with no actual script functions',
        'generic source/compatibility event targets, other devices, wider OS events, built-in controls and cross-platform promotion remain pending',
        'full legacy OFF Node/UITransform GC remains outside the accepted scope'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_INPUT_CALLBACK_VERIFIED', output);
