'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2);
assert.ok(directory && output, 'expected results-directory acceptance.json');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const on = read('renderer-base-camera-ON.json'), off = read('renderer-base-camera-OFF.json');
const defaults = read('renderer-base-camera-components-only.json');
const coverageOn = read('renderer-base-execution-ON.json'), coverageOff = read('renderer-base-execution-OFF.json');
const driver = read('renderer-base-driver-ON.json');
const rollback = read('renderer-base-release-rollback.json');
const expected = { identity: true, metadata: true, serialization: true, childAlpha: 128, detachedColor: true };
for (const [name, value, component, director] of [
    ['renderer-base-ON', on, 'ON', 'ON'], ['renderer-base-OFF', off, 'OFF', 'OFF'],
    ['renderer-base-components-only', defaults, 'ON', 'OFF'],
]) {
    const cache = fs.readFileSync(path.join(directory, name, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '\\r?$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '\\r?$', 'm'));
    assert.equal(value.player, hash(path.join(directory, name, 'native-2d-m6-gpu.exe')));
    assert.equal(value.engineJS, on.engineJS);
    assert.equal(value.renderers.length, component === 'ON' ? 2 : 1);
    for (const sample of value.renderers) {
        assert.deepEqual(sample.base, expected);
        assert.deepEqual(sample, off.renderers[0], 'renderer output differs across configurations or VM restart');
    }
}
assert.equal(coverageOn.player, on.player);
assert.equal(coverageOff.player, off.player);
assert.equal(coverageOn.engineJS, on.engineJS);
assert.equal(coverageOff.engineJS, on.engineJS);
assert.equal(coverageOn.fixture, coverageOff.fixture);
assert.deepEqual(coverageOn.callbacks, coverageOff.callbacks);
assert.deepEqual(coverageOn.probes, coverageOff.probes);
for (const frame of [...coverageOn.samples, ...coverageOn.after]) {
    assert.ok(!frame.dispatch.includes('prepareRender'), 'native renderer queue still used the TS prepare stage');
    assert.ok([...frame.end.executedFunctions, ...frame.gap.executedFunctions]
        .every(fn => fn.name !== 'updateAllDirtyRenderers'), 'native frame still executed the TS dirty renderer loop');
}
assert.equal(driver.player, on.player);
assert.equal(driver.engineJS, on.engineJS);
assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
const checkLog = (name, pattern) => assert.match(fs.readFileSync(path.join(directory, name), 'utf8'), pattern);
checkLog('renderer-base-unit.log', /NATIVE_RUNTIME_EVENTS_OK/);
checkLog('renderer-base-smoke.log', /native 2D PoC: PASS/);
checkLog('renderer-base-tsc.log', /TSC_OK/);
checkLog('renderer-base-jest.log', /Test Suites: 7 passed/);
checkLog('renderer-base-jest.log', /Tests:\s+40 passed/);
checkLog('renderer-base-web.log', /M6_GPU_ENGINE_READY/);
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
const sources = ['cocos/2d/framework/ui-renderer.jsb.ts', 'cocos/2d/framework/native-component-backend.jsb.ts',
    'cocos/2d/framework/native-ui-color.jsb.ts', 'cocos/2d/framework/native-ui-component.jsb.ts',
    'cocos/game/director.jsb.ts', 'cocos/scene-graph/node.jsb.ts', 'native/cocos/2d/framework/UIRenderer.cpp',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/cocos/bindings/jswrapper/v8/HelperMacros.cpp',
    'native/tests/2d-poc/component-renderer-fixture.js', 'native/tests/2d-poc/test-runtime-events.cpp'];
const report = { date: '2026-11-26', parent: '07022be4de', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'native public UIRenderer and authoritative C++ UI queue verified; whole-frame zero-JS gate pending',
    capability: 'new _installNativeUIQueue API; only CC_NATIVE_DIRECTOR=ON publishes the native UIRenderer declaration adapter',
    architecture: { nativeBase: 'UIRenderer directly inherits Component and owns its optional RenderEntity with explicit addRef/release',
        subclasses: 'Sprite/Label/Mask/Graphics retain native base entry points independently from thin-shell prototypes',
        queue: 'public UI dirty/registration API delegates to C++; the automatic Director prepare stage no longer enters the TS manager',
        color: 'JSB Color view follows Uint8ClampedArray scalar/bulk semantics, with C++ authoritative channels and detach on destruction',
        serialization: 'original class ID, customMaterial/color schema and transient material slots; no C++ serialize/deserialize',
        exclusions: 'UIStaticBatch/UIMeshRenderer deprecated; SpriteRenderer/ModelRenderer deferred as requested; metadata retained, construction rejected in native frame profile',
        compatibility: 'component ON/Director OFF and OFF/OFF retain original TS UIRenderer; Web source unchanged' },
    sourceHashes: Object.fromEntries(sources.map(file => [file, hash(file)])), engineJS: on.engineJS,
    cases: expected, native: on, reference: off, componentDefault: defaults, frameDriver: driver,
    execution: { diagnosticOnly: true, performanceComparable: false, ON: compact(coverageOn), OFF: compact(coverageOff) },
    ordinaryReleaseRollback: rollback,
    checks: ['C++ without VM', 'native 2D smoke', 'tsc', '7 Jest suites / 40 tests', 'HTML5 build',
        'three native configurations', 'ON/OFF/ON release rollback', 'GC and in-process VM restart', 'getter/Proxy/listener/Promise coverage calibration'],
    remaining: ['Widget.refreshScene', 'input dispatch and node input state', 'node script child-array publication',
        'UITransform property signal bridges', 'container maintenance', 'remaining planned module/platform and whole-frame gates'] };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified native UIRenderer base and UI queue', output);
