'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'a6713be3f3', changed = git('diff', '--name-only', base, '--', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json');
assert.ok(changed.split(/\r?\n/).every(file => file.endsWith('.jsb.ts')), 'non-JSB engine source changed');
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_scene_manual.cpp',
    'native/cocos/bindings/manual/jsb_node_events.cpp', 'native/cocos/bindings/manual/jsb_node_events.h',
    'native/cocos/bindings/jswrapper/v8/HelperMacros.cpp'];
for (const file of cpp) {
    const additions = git('diff', '--unified=0', base, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
    assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/, file);
}
const sdkFile = path.join(directory, 'engine/cc.js'), sdk = hash(sdkFile);
assert.equal(sdk, '378b8967eccef7a3c40a1c8fe495921e09027255a641201b6806f0afe38a0003');
const configurations = {}, sourceSamples = [];
for (const [profile, snapshot, component, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false],
    ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const value = read(profile + '.json'), player = path.join(directory, snapshot, 'native-2d-m6-gpu.exe');
    assert.equal(value.player, hash(player)); assert.equal(value.engineJS, sdk);
    assert.equal(value.fixture, hash(path.join(__dirname, 'button-bindings-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-button-bindings.cjs')));
    assert.equal(value.log, hash(value.logFile));
    const cacheFile = path.join(directory, snapshot, 'CMakeCache.txt'), cache = fs.readFileSync(cacheFile, 'utf8');
    for (const [name, expected] of [['CC_NATIVE_COMPONENT_API', component], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + name + ':(?:BOOL|STRING)=' + expected + '\\r?$', 'm'));
    assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.native, native); assert.equal(sample.prefab, true); assert.equal(sample.observations.length, 20);
        const { native: selected, restarted, ...behavior } = sample;
        sourceSamples.push(behavior);
    }
    assert.equal(value.records.length, native ? 40 : 20);
    const residuals = [];
    for (const record of value.records) {
        for (const script of record.scripts) assert.ok(['main.js', 'src/cocos-js/cc.js'].includes(script.url), script.url);
        const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
        if (native && functions.length) {
            assert.equal(record.operation, 'color-write');
            assert.deepEqual(functions.map(value => ({ name: value.functionName, ranges: value.ranges })), [
                { name: 'ValueType', ranges: [{ startOffset: 65349, endOffset: 65365, count: 1 }] },
                { name: 'Color', ranges: [{ startOffset: 206227, endOffset: 206588, count: 1 },
                    { startOffset: 206376, endOffset: 206430, count: 0 }, { startOffset: 206516, endOffset: 206572, count: 0 }] },
            ]);
            residuals.push({ operation: record.operation, functions });
        }
        if (!native) assert.ok(functions.length > 0, 'OFF must exercise the real TS control API: ' + record.operation);
    }
    if (native) assert.equal(residuals.length, 2);
    const build = path.join(directory, snapshot, 'build.log'); assert.doesNotMatch(fs.readFileSync(build, 'utf8'), /FAILED:|error C\d/);
    configurations[profile] = { player: value.player, cache: hash(cacheFile), build: hash(build), report: hash(path.join(directory, profile + '.json')),
        samples: value.samples.length, observedIntervals: value.records.length, zeroEngineIntervals: native ? 38 : 0, residuals };
}
for (const sample of sourceSamples) assert.deepEqual(sample, sourceSamples[0], 'ON/OFF/component-only control behavior differs');
const widgets = read('widgets.json'), camera = read('camera-canvas.json'), player = configurations.ON.player;
for (const value of [widgets, camera]) { assert.equal(value.player, player); assert.equal(value.engineJS, sdk); }
assert.equal(widgets.native, true); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(widgets.numeric.length, 1152); assert.ok(widgets.identity && widgets.serializedFields && widgets.retainedView);
assert.ok(camera.cameraCanvas && camera.composite && camera.renderers && camera.ui);
assert.equal(camera.cameraFixture, hash(path.join(__dirname, 'component-camera-canvas-fixture.js')));
const formatFile = path.join(directory, 'format.log'), format = fs.readFileSync(formatFile, 'utf8');
assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /NATIVE_BUTTON_BINDINGS_FORMAT_OK files=5/);
const typeFile = path.join(directory, 'typecheck.log'); assert.equal(fs.readFileSync(typeFile, 'utf8'), '');
const jestFile = path.join(directory, 'jest.log'); assert.match(fs.readFileSync(jestFile, 'utf8'), /Test Suites:\s+2 passed, 2 total/);
assert.match(fs.readFileSync(jestFile, 'utf8'), /Tests:\s+7 passed, 7 total/);
const cores = {};
for (const [target, marker] of Object.entries({ cc2d_toggle_core: 'NATIVE_TOGGLE_CORE_OK noVM=true', cc2d_button_core: 'NATIVE_BUTTON_CORE_OK', cc2d_button_input: 'NATIVE_BUTTON_INPUT_OK noVM=true clicks=9' })) {
    const file = path.join(directory, target + '.log'); assert.ok(fs.readFileSync(file, 'utf8').includes(marker));
    cores[target] = { log: hash(file), executable: hash(path.join(__dirname, 'build/component-enable-release', target + '.exe')) };
}
const sources = [...cpp, 'native/tools/swig-config/2d.i', 'native/.clang-format',
    ...changed.split(/\r?\n/), 'cocos/ui/button.jsb.ts', 'cocos/ui/toggle.jsb.ts', 'cocos/ui/toggle-container.jsb.ts',
    'native/tests/2d-poc/button-bindings-fixture.js', 'native/tests/2d-poc/run-button-bindings.cjs', __filename];
const parent = 'docs/acceptance/native-2d-20261129/native-toggle-core-checkpoint.json';
const report = { date: '2026-11-29', batch: 88, status: 'Native Button/Toggle/ToggleContainer direct binding checkpoint; full control/input acceptance remains open',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release, three component/Director configurations; Native ON tested across two VMs',
    gates: { directPublicTypes: true, nativeOnlyInheritance: true, metadataShells: true, noNativeFacade: true,
        nativeColors: true, retainedColorGC: true, serializedUserHandlers: true, originalEventIdentity: true,
        rawExceptionIdentity: true, errorRecovery: true, userEmitOverride: true, sharedArgumentArray: true,
        prefabDeserializeAndClone: true, fallbackSelection: true, tsBehaviorComparison: true,
        widgetRegression: true, cameraCanvasRegression: true, nativeFormat: true, typecheck: true, uiJest: true,
        webChanged: false, newSmartPointers: false, newImplementationClassExports: false,
        allIntervalsZeroEngine: false, completeHandlerOverrideSemantics: false, mixedScriptChildListenerOrder: false,
        actualJSBInputHandoff: false, actualOSIngress: false, controlPixels: false, fullWindowsCohort: false, fullFrame: false },
    configurations, regression: { widgets: hash(path.join(directory, 'widgets.json')), cameraCanvas: hash(path.join(directory, 'camera-canvas.json')), cores,
        format: hash(formatFile), typecheck: hash(typeFile), jest: hash(jestFile) }, engineJS: sdk,
    implementation: ['Native direct bindings and factories for all three public types; no additional script Component implementation',
        'Native runtime installs colors, forwards Node APIs and dispatches real serialized user callbacks',
        'Per-instance arrays stay on their wrapper; native listeners borrow the receiver and do not add global script roots',
        'The common V8 native constructor boundary rejects script subclasses before creating a native object',
        'Color storage and runtime callback implementation classes are omitted from binding generation; no C++ serialization'],
    sourceHashes: Object.fromEntries([...new Set(sources)].sort().map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Unify Native ToggleContainer child notifications with ordered script Node listeners and targetOff',
        'Exercise actual JSB input processor takeover, disable/destroy reentry and OS ingress with the public controls',
        'Complete EventHandler resolver/getter/prototype override parity and remaining public control API edges',
        'Remove the observed TS Color constructor dependency; currently two explicit positive calibration intervals remain',
        'Control GPU pixels, ordinary Release rollback, the full current-source Windows cohort and remaining UI/full-frame/platform gates'],
    limitations: 'This checkpoint verifies typed public APIs and normal serialized handler resolution, not every resolver override. Input is sent through Node.dispatchEvent; actual shared pointer-route takeover remains unverified. The child-group no-VM implementation still uses typed native child notifications. Color construction is observed and is not exempted or counted as zero script. No historical cohort result is attributed to this source.' };
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('BUTTON_BINDINGS_CHECKPOINT_VERIFIED configurations=3 intervals=80 nativeZero=38 nativeColorConstructor=2');
