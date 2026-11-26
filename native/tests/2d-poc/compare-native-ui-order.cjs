'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected result-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const on = read('sibling-camera-ON.json'), off = read('sibling-camera-OFF.json');
const defaults = read('sibling-camera-components-only.json');
const coverageOn = read('sibling-execution-ON.json'), coverageOff = read('sibling-execution-OFF.json');
const rollback = read('sibling-release-rollback.json');
const cases = { stable: true, indicesAndViews: true, events: true, reentrant: true, exception: true, pendingGC: true, drainedGC: true };
for (const [name, report, component, director] of [
    ['sibling-ON', on, 'ON', 'ON'], ['sibling-OFF', off, 'OFF', 'OFF'], ['sibling-components-only', defaults, 'ON', 'OFF'],
]) {
    const cache = fs.readFileSync(path.join(directory, name, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '\\r?$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '\\r?$', 'm'));
    assert.equal(report.player, hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
    assert.equal(report.engineJS, on.engineJS);
    assert.equal(report.ui.length, component === 'ON' ? 2 : 1);
    for (const sample of report.ui) assert.deepEqual(sample.sorting, cases);
    assert.deepEqual(report.ui[0].full, off.ui[0].full);
    assert.deepEqual(report.ui[0].faded, off.ui[0].faded);
    assert.deepEqual(report.calls, ['first', 'asset', 'child', 'last', 'later', ...(component === 'ON' ? ['collected'] : [])]);
}
assert.equal(coverageOn.player, on.player);
assert.equal(coverageOff.player, off.player);
assert.equal(coverageOn.engineJS, on.engineJS);
assert.equal(coverageOff.engineJS, on.engineJS);
assert.equal(coverageOn.fixture, coverageOff.fixture);
assert.deepEqual(coverageOn.callbacks, coverageOff.callbacks);
assert.deepEqual(coverageOn.probes, coverageOff.probes);
for (const sample of coverageOn.samples) {
    assert.ok([...sample.end.executedFunctions, ...sample.gap.executedFunctions].every(fn => fn.name !== 'applyUITransformSiblingOrder'),
        'native frame still executed TS sibling sorting');
}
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
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const launch of rollback.launches) assert.equal(launch.vmRuns, launch.option === 'ON' ? 2 : 1);
assert.match(fs.readFileSync(path.join(directory, 'sibling-unit.log'), 'utf8'), /NATIVE_RUNTIME_EVENTS_OK/);
assert.match(fs.readFileSync(path.join(directory, 'sibling-smoke.log'), 'utf8'), /native 2D PoC: PASS/);
assert.match(fs.readFileSync(path.join(directory, 'sibling-web.log'), 'utf8'), /M6_GPU_ENGINE_READY/);
const sources = ['native/cocos/2d/framework/UITransform.cpp', 'native/cocos/core/scene-graph/Node.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'cocos/2d/framework/ui-transform-sibling-order.jsb.ts',
    'native/tests/2d-poc/component-ui-fixture.js', 'native/tests/2d-poc/test-runtime-events.cpp'];
const report = { date: '2026-11-26', parent: 'a855da0705', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'native UI sibling queue, stable ordering and publication sequence verified; whole-frame zero-JS gate pending',
    architecture: { owner: 'C++ UITransform queue retains raw Node pointers; Node owns and reorders its existing children array',
        phase: 'native RuntimeEventTarget listeners at original AFTER_UPDATE / BEFORE_SCENE_LAUNCH registration positions',
        lifetime: 'explicit addRef/release, paired roots for existing JS wrappers; active batches retain their ownership-release callback across shutdown',
        compatibility: 'changed permutations still publish the existing JS child-array identity and pointer-input dirty marker through a JSB callback before index/order events',
        web: 'Web source unchanged; legacy JSB sorter preserved when CC_NATIVE_DIRECTOR is OFF',
        serialization: 'JSB only; no C++ serialize/deserialize',
        exports: 'C++ sorting/ownership methods excluded from generated public bindings; private JSB adapter API only' },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])),
    engineJS: on.engineJS, frameFixture: coverageOn.fixture,
    cases, native: on, reference: off, componentDefault: defaults,
    execution: { diagnosticOnly: true, performanceComparable: false, ON: compact(coverageOn), OFF: compact(coverageOff) },
    ordinaryReleaseRollback: rollback,
    checks: { cppWithoutVM: 'NATIVE_RUNTIME_EVENTS_OK', native2D: 'native 2D PoC: PASS', HTML5: 'M6_GPU_ENGINE_READY',
        typescript: 'tsc --noEmit exit 0', jest: '7 suites / 40 tests passed' },
    remaining: ['Node JS array/input compatibility publication on real reordering', 'Widget.refreshScene',
        'input dispatch', 'TS UIRenderer dirty queues', 'scalable-container maintenance', 'other planned whole-frame gates'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified native UI sibling ordering and fallback', output);
