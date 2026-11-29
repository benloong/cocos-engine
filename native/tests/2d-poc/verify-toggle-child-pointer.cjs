'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'd8f90e1ee9', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '3f154e4f89adf5a0f8ccf6829fca3f019d1cd39372e738410dc65a8da6d45233');
const cpp = git('diff', '--name-only', base, '--', '*.cpp', '*.h').split(/\r?\n/).filter(Boolean);
assert.equal(cpp.length, 15);
for (const file of cpp) {
    const additions = git('diff', '--unified=0', base, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
    assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/, file);
}
assert.equal(git('diff', '--name-only', base, '--', 'exports', 'pal', 'editor', 'cc.config.json'), '');
assert.deepEqual(git('diff', '--name-only', base, '--', 'cocos').split(/\r?\n/), ['cocos/2d/components/sprite.jsb.ts', 'cocos/scene-graph/node-runtime.legacy.ts']);
const web = read('web-parity.json'); assert.equal(web.unchanged, true); assert.equal(web.before, web.after);
assert.equal(web.after, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js')), web.after);
const configurations = {}, children = [], pointers = [];
for (const [profile, snapshot, api, director, native] of [['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false]]) {
    const executable = path.join(directory, snapshot, 'native-2d-m6-gpu.exe'), executableHash = hash(executable);
    const cacheFile = path.join(directory, snapshot, 'CMakeCache.txt'), cache = fs.readFileSync(cacheFile, 'utf8');
    for (const [name, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + name + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const values = {};
    for (const [name, fixture, runner] of [[profile, 'toggle-child-events-fixture.js', 'run-toggle-child-events.cjs'],
        ['pointer-' + profile, 'button-pointer-fixture.js', 'run-button-pointer.cjs'], ['bindings-' + profile, 'button-bindings-fixture.js', 'run-button-bindings.cjs']]) {
        const value = read(name + '.json'); values[name] = value;
        assert.equal(value.player, executableHash); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1);
        assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const child = values[profile], pointer = values['pointer-' + profile], binding = values['bindings-' + profile];
    assert.equal(child.records.length, native ? 14 : 7); assert.equal(child.samples[0].observations.length, 7);
    assert.equal(pointer.samples[0].operations.length, 19); assert.equal(pointer.records.length, native ? 38 : 0);
    assert.equal(binding.records.length, native ? 40 : 20);
    assert.ok(child.samples[0].results.failure.errorIdentity && child.samples[0].results.failure.threw);
    assert.deepEqual(child.samples[0].results.failure.trace, ['throw']); assert.equal(child.samples[0].results.targetOff.checked, false);
    children.push(child.samples[0].results); pointers.push(pointer.samples[0].states);
    if (native) {
        for (const record of [...child.records, ...pointer.records]) {
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation + ' ran engine code');
        }
        const pure = pointer.samples[0].operations.map((operation, index) => ({ operation, count: pointer.samples[0].counts[index] }))
            .filter(value => !['mixed-end', 'disabled-end', 'reenabled-end', 'static-override-end'].includes(value.operation));
        for (const value of pure) assert.equal(value.count, 0, value.operation);
        assert.deepEqual(pointer.samples[0].teardown, { threw: false });
    }
    const residuals = binding.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    if (native) {
        assert.equal(residuals.length, 2);
        for (const record of residuals) {
            assert.equal(record.operation, 'color-write');
            assert.deepEqual(record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName)), ['ValueType', 'Color']);
        }
    }
    const build = path.join(directory, snapshot, 'build.log'); assert.doesNotMatch(fs.readFileSync(build, 'utf8'), /FAILED:|error C\d/);
    configurations[profile] = { executable: executableHash, cache: hash(cacheFile), build: hash(build), childIntervals: child.records.length,
        pointerIntervals: pointer.records.length, bindingIntervals: binding.records.length, teardown: pointer.samples[0].teardown,
        childReport: hash(path.join(directory, profile + '.json')), pointerReport: hash(path.join(directory, 'pointer-' + profile + '.json')),
        bindingReport: hash(path.join(directory, 'bindings-' + profile + '.json')) };
}
for (const value of children) assert.deepEqual(value, children[0]);
for (const value of pointers) assert.deepEqual(value, pointers[0]);
assert.deepEqual(configurations.OFF.teardown, { threw: true, name: 'TypeError' });
const before = read('before-ON.json'), reference = read('reference-OFF.json');
assert.notDeepEqual(before.samples[0].results.add, reference.samples[0].results.add);
assert.equal(before.samples[0].results.targetOff.checked, true); assert.equal(before.samples[0].results.failure.errorIdentity, false);
assert.deepEqual(children[0], reference.samples[0].results);
const widgets = read('widgets.json'), camera = read('camera-canvas.json');
for (const value of [widgets, camera]) { assert.equal(value.player, configurations.ON.executable); assert.equal(value.engineJS, sdk); }
assert.equal(widgets.numericCases, 1152); assert.equal(widgets.vmRuns, 2); assert.ok(camera.cameraCanvas && camera.composite && camera.renderers && camera.ui);
const cores = {};
for (const [target, marker] of Object.entries({ cc2d_toggle_core: 'NATIVE_TOGGLE_CORE_OK noVM=true', cc2d_button_core: 'NATIVE_BUTTON_CORE_OK', cc2d_button_input: 'NATIVE_BUTTON_INPUT_OK noVM=true clicks=9',
    cc2d_runtime_events: 'NATIVE_RUNTIME_EVENTS_OK', cc2d_node_pointer: 'NATIVE_NODE_POINTER_OK noVM=true', cc2d_pointer_dispatcher: 'NATIVE_POINTER_DISPATCHER_OK' })) {
    const log = path.join(directory, target + '.log'); assert.ok(fs.readFileSync(log, 'utf8').includes(marker));
    cores[target] = { log: hash(log), executable: hash(path.join(directory, target + '.exe')) };
}
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /NATIVE_CHILD_POINTER_FORMAT_OK files=15/);
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /clang-format version 12\.0\.1/);
assert.equal(fs.readFileSync(path.join(directory, 'typecheck.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+10 passed, 10 total/);
const sources = [...cpp, 'native/tools/swig-config/scene.i', 'native/.clang-format', 'cocos/2d/components/sprite.jsb.ts', 'cocos/scene-graph/node-runtime.legacy.ts',
    'native/tests/2d-poc/toggle-child-events-fixture.js', 'native/tests/2d-poc/run-toggle-child-events.cjs', 'native/tests/2d-poc/button-pointer-fixture.js', 'native/tests/2d-poc/run-button-pointer.cjs', __filename];
const parent = 'docs/acceptance/native-2d-20261129/native-button-bindings-checkpoint.json';
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Ordered native child events and actual JSB pointer handoff checkpoint; remaining control and fallback gates are open',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release, ON/OFF/component-only; Native paths checked in two VMs',
    gates: { orderedChildListeners: true, targetOff: true, reenableOrdering: true, childViewBeforeCallbacks: true,
        rawChildException: true, interruptedOrder: true, actualJSBInputHandoff: true, mouseOnlyAdapterTouch: true,
        disabledButtonScriptRoute: true, nativeFallbackRestoration: true, pointerCancel: true, staticHandlerOverride: true,
        emptyHandlersZeroVMEntries: true, childAndPointerZeroEngine: true, nativeTeardown: true, legacyRendererReference: true,
        webUnchanged: true, noNewSmartPointers: true, noNewScriptInterfaces: true, nativeFormat: true,
        fallbackSpriteFirstTeardown: false, completePublicAPI: false, colorConstructorNative: false,
        actualOSIngress: false, fullWindowsCohort: false, ordinaryReleaseRollback: false, fullFrame: false },
    configurations, engineJS: sdk, childResult: children[0], pointerStates: pointers[0],
    observations: { nativeChildIntervals: 14, nativePointerIntervals: 38, nativeChildAndPointerZeroEngine: 52,
        bindingIntervals: 80, nativeBindingZeroEngine: 38, explicitTSColorConstructorIntervals: 2 },
    calibration: { oldNativeReport: hash(path.join(directory, 'before-ON.json')), oldReferenceReport: hash(path.join(directory, 'reference-OFF.json')),
        oldNativeInputFailure: 'Initial real pointer test lost the user touch-end callback after disabling Button; raw failure log is retained locally',
        fallbackTeardown: 'OFF Sprite-first node destruction still raises TypeError while Button resets a destroyed renderer; input/color behavior matches, teardown is not signed off' },
    regression: { cores, widgets: hash(path.join(directory, 'widgets.json')), cameraCanvas: hash(path.join(directory, 'camera-canvas.json')),
        web, format: hash(path.join(directory, 'format.log')), typecheck: hash(path.join(directory, 'typecheck.log')), jest: hash(path.join(directory, 'jest.log')) },
    sourceHashes: Object.fromEntries([...new Set(sources)].sort().map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Fix OFF Sprite-first teardown and complete destruction/reentry parity', 'Complete serialized resolver/getter overrides and remaining control APIs',
        'Migrate observed TS Color construction', 'Actual OS input, control GPU pixel parity, ordinary Release rollback and full current-source Windows cohort',
        'Remaining UI components, Root services, internal export hiding, other platforms/backends and final whole-frame gates'],
    limitations: 'Native touch packets enter the real C++ dispatcher and actual ScriptProcessor, not an OS frontend. Renderer RGB values and callbacks are compared; no new control pixel gate is claimed. OFF pointer behavior is checked through the legacy TS route without equivalent execution intervals. Its Sprite-first teardown failure is reported rather than waived. The unchanged Web bundle and Native-only legacy import establish that no Web implementation was edited.' }, null, 2) + '\n');
console.log('CHILD_POINTER_CHECKPOINT_VERIFIED configurations=3 nativeZero=52 fallbackTeardown=false');
