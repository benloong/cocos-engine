'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '6e728b27e2', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, 'a4122a114e59be0229c4f59691e105220515c44d1cf4ccd56b947fab432b7cd3');
assert.equal(hash(path.join(directory, 'data/src/cocos-js/cc.js')), sdk);
const engine = report => report.records.filter(record => record.scripts.some(script => script.url !== 'main.js'));
const verify = (name, player, fixture, runner, samples, expectedSDK = sdk) => {
    const value = read(name);
    assert.equal(value.player, player); assert.equal(value.engineJS, expectedSDK); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
    assert.equal(value.samples.length, samples);
    if (samples === 2) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    return value;
};
const configurations = {}, results = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const report = verify('coordinate-' + profile, player, 'camera-coordinate-fixture.js', 'run-camera-coordinate.cjs', native ? 2 : 1);
    assert.equal(report.samples[0].observations.length, 62); assert.equal(report.records.length, native ? 124 : 62);
    assert.equal(engine(report).length, native ? 0 : 62);
    results.push(report.samples[0].results);
    configurations[profile] = { player, api, director, report: hash(path.join(directory, 'coordinate-' + profile + '.json')), engineIntervals: engine(report).length };
}
for (const result of results.slice(1)) assert.deepEqual(result, results[0]);
const calibration = {};
for (const [profile, snapshot, samples, intervals] of [['ON', 'signed-ON', 2, 124], ['OFF', 'signed-OFF', 1, 62]]) {
    const player = hash(path.join(directory, '../camera-special-views', snapshot, 'native-2d-m6-gpu.exe'));
    const report = verify('calibration-old-' + profile, player, 'camera-coordinate-fixture.js', 'run-camera-coordinate.cjs', samples);
    assert.equal(report.records.length, intervals); assert.equal(engine(report).length, intervals);
    assert.deepEqual(report.samples[0].results, results[0]);
    calibration[profile] = { player, engineIntervals: intervals, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-' + profile + '.json')) };
}
const regression = {};
let regressionIntervals = 0;
for (const [name, fixture, runner, count] of [
    ['camera-ON', 'camera-special-views-fixture.js', 'run-camera-special-views.cjs', 110],
    ['restore-ON', 'node-component-restore-fixture.js', 'run-node-component-restore.cjs', 76],
    ['clone-ON', 'object-graph-clone-fixture.js', 'run-object-graph-clone.cjs', 48],
    ['constructor-ON', 'event-handler-constructor-fixture.js', 'run-event-handler-constructor.cjs', 24],
    ['resolver-ON', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs', 46],
    ['queries-ON', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs', 86],
    ['color-ON', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122],
    ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40],
    ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38],
]) {
    const report = verify(name, configurations.ON.player, fixture, runner, 2);
    assert.equal(report.records.length, count); assert.equal(engine(report).length, 0); regressionIntervals += count;
    regression[name] = hash(path.join(directory, name + '.json'));
}
assert.equal(regressionIntervals, 590);
const oldSDK = verify('old-SDK-bindings', configurations.ON.player, 'button-bindings-fixture.js', 'run-button-bindings.cjs', 2, '2008786c16c8196812da69b51946ccc1a3b6c072c43acb04050afb754f53ac5f');
assert.equal(oldSDK.records.length, 40); assert.equal(engine(oldSDK).length, 0);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(widgets.fixture, hash(path.join(__dirname, 'native-widget-fixture.js')));
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+40 passed, 40 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /CAMERA_COORDINATE_FORMAT_OK files=2/);
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeScreenAdapter.cpp'];
const additions = git('diff', base, '--unified=0', '--', ...cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const changed = git('diff', base, '--name-only', '--', 'cocos').split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.endsWith('.jsb.ts')));
assert.equal(git('diff', base, '--name-only', '--', 'exports', 'pal', 'editor'), '');
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const stack = read('stack'); assert.equal(stack.source, hash(cpp[0])); assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.coordinates.bytes < 16384); assert.ok(stack.frames.cameraShell.bytes < 16384);
const parent = 'docs/acceptance/native-2d-20261129/native-camera-special-views-checkpoint.json';
const sources = [...cpp, ...changed, 'native/tests/2d-poc/camera-coordinate-fixture.js', 'native/tests/2d-poc/run-camera-coordinate.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date:'2026-11-29', batch:88, predecessor:base,
    status:'Native Camera coordinate conversion and dependency checkpoint', goalComplete:false, allGatesAccepted:false,
    scope:'Windows MSVC x64 instrumented Release ON/OFF/components-only; Native two VMs; API and existing render fixtures',
    parent:{file:parent,sha256:hash(parent)}, configurations, calibration, engineJS:sdk, web,
    gates:{ cameraCoordinateMethods:true, renderCameraCoordinateBuffers:true, worldMatrixToScreen:true,
        defaultRayFactoryAndType:true, vectorAndMatrixStaticSet:true, nodeWorldPosition:true, uiTransformSpaceConversions:true,
        viewVisibleSize:true, sizeObjectOverloadAndDynamicParent:true, dynamicMethodsAndGetters:true,
        outputIdentityAndPartialWrites:true, rawExceptionsAndBigInt:true, sharedTemporaryAndReentry:true,
        actualCameraProjections:true, twoVMs:true, previousSDK:true, webUnchanged:true, nativeFormat:true, nativeStack:true,
        noNewPublicTypes:true, noNewSmartPointers:true, completeCameraAPI:false, completeMathAPI:false,
        legacyShellFrozenView:false, actualDebugSDK:false, ordinaryReleaseRollback:false, fullWindowsCohort:false, fullFrame:false },
    observations:{ nativeCoordinateIntervals:124, nativeCoordinateZeroEngine:124, priorPlayerSameSDKEngineIntervals:124,
        regressionZeroEngine:590, zeroEngineTotal:714, oldSDKZeroEngine:40, allOffIntervals:62, componentsOnlyIntervals:62 },
    regression:{...regression, ...Object.fromEntries(['old-SDK-bindings.json','widgets.json','camera-canvas.json','tsc.log','jest.log','format.log','web-build.log','stack.json'].map(file=>[file,hash(path.join(directory,file))]))},
    sourceHashes:Object.fromEntries(sources.map(file=>[path.relative(process.cwd(),path.resolve(file)).replaceAll('\\','/'),hash(file)])),
    pending:['Other default renderer restoration, Prefab hooks and ScriptComponent construction',
        'Remaining Camera/math APIs, internal lexical constructors and UI/Root/registry services',
        'Prior legacy shell frozen-child-view gate and current-source full Windows cohort',
        'OS/pixels, ordinary Release rollback, actual DEBUG/Editor, other platforms and implementation hiding'],
    limitations:'C++ does not serialize/deserialize. JSB only supplies declarations, descriptors and private references for these new routes. Original fallback bodies remain for disabled/old configurations. Public Ray construction and all other math APIs are not covered by this checkpoint. API intervals and existing render fixtures do not prove whole-frame execution or complete platform release acceptance.' },null,2)+'\n');
console.log('CAMERA_COORDINATE_CHECKPOINT_VERIFIED newZero=124 regressionZero=590 totalZero=714 configurations=3');
