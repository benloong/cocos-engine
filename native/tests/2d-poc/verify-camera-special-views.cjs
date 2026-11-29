'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'f1a61d7800', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '2008786c16c8196812da69b51946ccc1a3b6c072c43acb04050afb754f53ac5f');
const engineRecords = value => value.records.filter(record => record.scripts.some(script => script.url !== 'main.js'));
const verify = (name, player, fixture, runner, samples) => {
    const value = read(name);
    assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
    assert.equal(value.samples.length, samples);
    if (samples === 2) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    return value;
};
const configurations = {}, cameras = [], graphs = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const camera = verify('camera-' + profile, player, 'camera-special-views-fixture.js', 'run-camera-special-views.cjs', native ? 2 : 1);
    assert.equal(camera.samples[0].direct, profile !== 'OFF'); assert.equal(camera.samples[0].collected, true);
    assert.equal(camera.records.length, native ? 110 : profile === 'OFF' ? 20 : 55);
    assert.equal(engineRecords(camera).length, native ? 0 : profile === 'OFF' ? 19 : 54);
    const graph = verify('clone-' + profile, player, 'object-graph-clone-fixture.js', 'run-object-graph-clone.cjs', native ? 2 : 1);
    assert.equal(graph.records.length, native ? 48 : 24); assert.equal(engineRecords(graph).length, native ? 0 : 24);
    cameras.push(camera.samples[0]); graphs.push(graph.samples[0].results);
    configurations[profile] = { player, api, director, camera: hash(path.join(directory, 'camera-' + profile + '.json')),
        cameraEngineIntervals: engineRecords(camera).length, graph: hash(path.join(directory, 'clone-' + profile + '.json')) };
}
for (const sample of cameras.slice(1)) assert.deepEqual(sample.math, cameras[0].math);
assert.deepEqual(cameras[0].camera, cameras[2].camera); assert.equal(cameras[1].camera.length, 0);
assert.deepEqual(graphs[0], graphs[1]); assert.deepEqual(graphs[0], graphs[2]);
const old = verify('calibration-old-ON', hash(path.join(directory, '../node-component-restore/signed-ON/native-2d-m6-gpu.exe')), 'camera-special-views-fixture.js', 'run-camera-special-views.cjs', 2);
assert.equal(old.records.length, 110); assert.equal(engineRecords(old).length, 106);
assert.deepEqual(old.samples[0].math, cameras[0].math); assert.deepEqual(old.samples[0].camera, cameras[0].camera);
for (const operation of ['real-canvas-camera-clone', 'real-create-camera', 'real-postprocess', 'rect-constructor', 'color-to-bits'])
    assert.equal(old.records.filter(record => record.operation === operation && record.scripts.some(script => script.url === 'src/cocos-js/cc.js')).length, 2, operation);
const nativeCamera = read('camera-ON');
const main = fs.readFileSync(path.join(path.dirname(nativeCamera.logFile), 'Resources/main.js'), 'utf8');
for (const record of nativeCamera.records) for (const script of record.scripts) if (script.url === 'main.js') for (const fn of script.functions) {
    if (fn.ranges[0].count === 0) continue;
    const source = main.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset);
    assert.ok(!source.includes('state.descriptor(target, name)') && !source.includes('return state.define(target, properties)'), record.operation);
}
const regression = {};
let regressionIntervals = 0;
for (const [kind, fixture, runner, count] of [['restore', 'node-component-restore-fixture.js', 'run-node-component-restore.cjs', 76],
    ['constructor', 'event-handler-constructor-fixture.js', 'run-event-handler-constructor.cjs', 24], ['resolver', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs', 46],
    ['queries', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs', 86], ['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122],
    ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40], ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = verify(kind + '-ON', configurations.ON.player, fixture, runner, 2);
    assert.equal(value.records.length, count); assert.equal(engineRecords(value).length, 0); regressionIntervals += count;
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
assert.equal(regressionIntervals, 432);
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, 'f1dec346bfae487ad02ac0db9871927b1b319454944b5e9b2fb5d7a01a7d639a');
assert.equal(oldSDK.log, hash(oldSDK.logFile)); assert.equal(oldSDK.records.length, 40); assert.equal(engineRecords(oldSDK).length, 0);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(widgets.fixture, hash(path.join(__dirname, 'native-widget-fixture.js')));
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeScreenAdapter.cpp'];
const additions = git('diff', base, '--unified=0', '--', ...cppFiles).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
for (const file of cppFiles) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /CAMERA_DEBUG|cameraDebugKinds|CameraDebugFrame/);
assert.equal(git('diff', base, '--name-only', '--', 'cocos/core/math/rect.ts', 'cocos/core/math/color.ts', 'cocos/core/math/index.ts', 'cocos/misc/camera-component.ts', 'exports', 'pal', 'editor'), '');
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+40 passed, 40 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /CAMERA_SPECIAL_VIEWS_FORMAT_OK files=2/);
const parent = 'docs/acceptance/native-2d-20261129/native-node-component-restore-checkpoint.json';
const sources = [...cppFiles, 'cocos/core/math/index.jsb.ts', 'cocos/core/math/rect.jsb.ts', 'cocos/misc/camera-component.jsb.ts',
    'native/tests/2d-poc/camera-special-views-fixture.js', 'native/tests/2d-poc/run-camera-special-views.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88, predecessor: base,
    status: 'Native Camera special views/restoration, public Rect construction and value operations checkpoint',
    goalComplete: false, allGatesAccepted: false, scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; Native two VMs; full Camera shell only on component API configurations',
    parent: { file: parent, sha256: hash(parent) }, configurations, engineJS: sdk, web,
    gates: { cameraSpecialViews: true, sharedDescriptorIdentity: true, signedVisibility: true, bitwiseBigIntErrors: true,
        colorAndViewportCaches: true, optionalNative: true, borrowedCalls: true, dynamicMethodsAndGetters: true, rawExceptions: true,
        cameraRestoration: true, renderCameraCreatedCallback: true, postProcessHandoff: true, nativeNodeCameraCanvasClone: true,
        publicRectConstructorAndFactory: true, derivedRect: true, reflectNewTarget: true, dynamicRectParentAndClone: true,
        constructorPartialState: true, rectSetAndEquals: true, colorToUint32: true, rectRegistryAndDeserializeIdentity: true,
        screenAdapterProxyConstructors: true, twoVMsAndGC: true, metadataObserverNotRunInIntervals: true, previousSDK: true,
        webUnchanged: true, nativeFormat: true, noNewPublicTypes: true, noNewSmartPointers: true,
        completeCameraAPI: false, completeMathAPI: false, completeCloneAPI: false, legacyShellFrozenView: false,
        actualDebugSDK: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    observations: { nativeCameraIntervals: 110, nativeCameraZeroEngine: 110, priorPlayerSameSDKEngineIntervals: 106,
        nodeRestoreZeroEngine: 76, previousNodeRestoreCameraResiduals: 2, currentNodeRestoreCameraResiduals: 0,
        genericGraphZeroEngine: 48, otherRegressionZeroEngine: 356, zeroEngineTotal: 590,
        componentsOnlyCameraIntervals: 55, componentsOnlyEngineIntervals: 54, allOffMathIntervals: 20, allOffEngineIntervals: 19 },
    calibration: { previousPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')) },
    regression: { ...regression, ...Object.fromEntries(['old-SDK-bindings.json', 'widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Camera coordinate conversion APIs and remaining math/lexical constructors', 'Other default renderer restoration, Prefab hooks and ScriptComponent construction',
        'Prior legacy shell frozen-child-view gate and current-source full Windows cohort', 'Other UI/Root/registry services, OS/pixels, ordinary Release rollback, actual DEBUG/Editor and other platforms'],
    limitations: 'C++ does not serialize/deserialize. Rect retains shared declarations and serialization schema; identity/deserialization is checked outside the measured API intervals. Public Rect changes do not replace all lexical imports. All-OFF has no direct Camera shell and checks common math plus graph fallback. API intervals are not a whole-frame acceptance result.' }, null, 2) + '\n');
console.log('CAMERA_SPECIAL_VIEWS_CHECKPOINT_VERIFIED cameraZero=110 restoreZero=76 totalZero=590 configurations=3');
