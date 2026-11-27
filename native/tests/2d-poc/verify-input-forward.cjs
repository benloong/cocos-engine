'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output, 'expected result-directory acceptance.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'input-forward-' + name + '.json'), 'utf8'));
const snapshot = (name, release = false) => path.join(directory, 'input-forward-' + (release ? 'release-' : 'signed-') + name);
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(path.join(snapshot(name), 'native-2d-m6-gpu.exe'))]));
const engineJS = hash(path.join(directory, 'input-forward-data/src/cocos-js/cc.js'));
const checked = (name, player = 'ON', fixture) => {
    const value = read(name); assert.equal(value.player, players[player], name); assert.equal(value.engineJS, engineJS, name);
    if (fixture) assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js')); return value;
};
const functional = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, checked(name, name, 'input-forward')]));
const before = read('before'); assert.equal(before.player, hash(path.join(directory, 'input-dispatch-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.engineJS, engineJS); assert.equal(before.fixture, functional.ON.fixture);
for (const value of [...Object.values(functional), before]) assert.deepEqual(value.samples[0].cases, functional.ON.samples[0].cases);
assert.equal(functional.ON.samples.length, 2); assert.deepEqual(functional.ON.samples[0], functional.ON.samples[1]);
const zeroApi = ['defaultMouse', 'defaultTouch', 'afterOff', 'afterOnce', 'extraInstance', 'inputOff'];
for (const sample of functional.ON.samples) for (const name of zeroApi) assert.equal(sample.counts[name], 0, name);
assert.equal(functional.ON.records.length, Object.keys(functional.ON.samples[0].counts).length * 2);
for (const record of functional.ON.records) if (zeroApi.includes(record.operation)) assert.deepEqual(record.scripts, [], record.operation);
const routing = checked('routing', 'ON', 'input-dispatch'), routingBefore = read('routing-before');
assert.equal(routingBefore.player, before.player); assert.equal(routingBefore.engineJS, engineJS); assert.equal(routingBefore.fixture, routing.fixture);
assert.deepEqual(routing.samples[0].cases, routingBefore.samples[0].cases);
for (const sample of routingBefore.samples) assert.equal(sample.counts.defaultAdapters, 30);
for (const sample of routing.samples) assert.equal(sample.counts.defaultAdapters, 0);
for (const record of routing.records) if (record.operation === 'defaultAdapters') assert.deepEqual(record.scripts, []);
for (const record of routingBefore.records) if (record.operation === 'defaultAdapters') assert.ok(record.scripts.length);
const regressions = Object.fromEntries(['frame', 'mouse', 'touch', 'manager'].map(name => [name,
    checked(name, 'ON', ({ frame: 'input-frame', mouse: 'node-mouse', touch: 'node-touch', manager: 'touch-manager' })[name])]));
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(path.join(snapshot(name, true), 'native-2d-m6-gpu.exe')));
    assert.doesNotMatch(fs.readFileSync(path.join(snapshot(name, true), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, marker] of Object.entries({ tsc: 'TSC_OK', jest: '54 passed', web: 'M6_GPU_ENGINE_READY' })) {
    const file = path.join(directory, 'input-forward-' + name + '.log'); assert.ok(fs.readFileSync(file, 'utf8').includes(marker)); logs[name] = hash(file);
}
const changed = execFileSync('git', ['diff', '--name-only', 'ea0677ad1d', '--', 'cocos', 'pal'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const file of changed) assert.ok(file.endsWith('.jsb.ts'), 'Web/PAL implementation changed: ' + file);
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const selectedOverride = config.moduleOverrides.filter(row => Object.hasOwn(row.overrides, 'cocos/input/system-event.ts'));
assert.equal(selectedOverride.length, 1); assert.equal(selectedOverride[0].test, 'context.buildTimeConstants.NATIVE');
const nativeOverrides = selectedOverride[0].overrides;
assert.equal(nativeOverrides['cocos/input/system-event.ts'], 'cocos/input/system-event.jsb.ts'); delete nativeOverrides['cocos/input/system-event.ts'];
assert.deepEqual(config, JSON.parse(execFileSync('git', ['show', 'ea0677ad1d:cc.config.json'], { encoding: 'utf8' })), 'non-native module configuration changed');
const sources = ['cc.config.json', 'cocos/input/system-event.jsb.ts', 'native/cocos/bindings/manual/jsb_input_dispatch.cpp',
    ...['component-perf-probe.h', 'input-forward-fixture.js', 'run-input-forward.cjs', 'verify-input-forward.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const compact = value => ({ ...value, records: value.records?.map(record => ({ ...record,
    scripts: record.scripts.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) })) });
const report = { date: '2026-11-27', parent: 'ea0677ad1d', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'default empty compatibility input forwarding runs in C++; selected compatibility callbacks still use existing emitter; sources and platform pending',
    nativeEmptyCompatibilityForwardGate: true, ordinaryEmptyListCleanupGate: true, compatibilityArgumentOrderGate: true,
    forwardReceiverLifetimeGate: true, forwardReceiverCycleGCGate: true, activeForwardVMTeardownGate: true,
    defaultHostPointerZeroActualJsGate: true, defaultHostPointerZeroApiGate: true,
    completeCompatibilityEventTargetGate: false, sourceEmitterGate: false, platformFrontendGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, engineJS, players, zeroApi,
    defaultMouseComparison: { before: 30, after: 0, sameEngineBundle: true, actualJsAfter: 0 },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), functional: Object.fromEntries(Object.entries(functional).map(([name, value]) => [name, compact(value)])),
    before: compact(before), routing: compact(routing), routingBefore: compact(routingBefore),
    regressions: Object.fromEntries(Object.entries(regressions).map(([name, value]) => [name, compact(value)])), execution, cameras, rollback, logs,
    limitations: ['default zero-entry intervals retain compatibility forward registrations and inject native host pointer events; they do not describe OS message processing or a full input frame',
        'selected compatibility listeners and explicit storage/method overrides retain the actual script emitter',
        'source emitters, raw packet/platform ingress, multi-window, batch microtasks and built-in controls remain pending',
        'full legacy OFF Node/UITransform GC remains outside the accepted scope'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_INPUT_FORWARD_VERIFIED', output);
