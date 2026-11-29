'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), stage = path.dirname(directory);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges[0].count > 0).map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })));
const sdk = hash(path.join(directory, 'engine/cc.js')); assert.equal(sdk, hash(path.join(directory, 'data/src/cocos-js/cc.js')));
const players = {}, evidence = {};
for (const [role, component, director] of [['signed-ON', 'ON', 'ON'], ['signed-OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF'],
    ['release-ON', 'ON', 'ON'], ['release-OFF', 'OFF', 'OFF'], ['release-ON-return', 'ON', 'ON']]) {
    const folder = path.join(directory, role), cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('CC_NATIVE_COMPONENT_API:BOOL=' + component)); assert.match(cache, new RegExp('CC_NATIVE_DIRECTOR:BOOL=' + director));
    assert.match(cache, /CMAKE_BUILD_TYPE:STRING=Release/);
    if (role.startsWith('release-')) assert.doesNotMatch(cache, /CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/);
    else assert.match(cache, /CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/);
    const build = path.join(folder, 'build.log'); assert.match(fs.readFileSync(build, 'utf8'), /Linking CXX executable native-2d-m6-gpu.exe/);
    players[role] = { executable: hash(path.join(folder, 'native-2d-m6-gpu.exe')), cache: hash(path.join(folder, 'CMakeCache.txt')), build: hash(build) };
}
function report(name, player, expectedSDK = sdk) {
    const file = path.join(directory, name + '.json'), value = read(file);
    assert.equal(value.player, player); assert.equal(value.engineJS, expectedSDK);
    if (value.logFile) assert.equal(value.log, hash(value.logFile));
    evidence[name] = hash(file); return value;
}
const current = report('ON', players['signed-ON'].executable), before = report('before', hash(path.join(stage, 'label-public-api/signed-ON/native-2d-m6-gpu.exe')));
const fixture = hash(path.join(__dirname, 'graphics-public-api-fixture.js')), runner = hash(path.join(__dirname, 'run-graphics-public-api.cjs'));
function fixtureReport(value) { assert.equal(value.fixture, fixture); assert.equal(value.runner, runner); }
fixtureReport(current); fixtureReport(before); assert.deepEqual(current.samples, before.samples); assert.equal(current.records.length, 320);
assert.ok(current.records.every(record => engine(record).length === 0)); assert.equal(before.records.filter(record => engine(record).length).length, 298);
for (const name of ['impl-reread', 'impl-destroyed-no-write', 'ensure-create', 'ensure-constructor-error', 'ensure-style-error', 'ensure-native-reread',
    'fillRect-reentrant-fill', 'fillRect-rect-error', 'color-channel-error', 'warning-default', 'warning-override', 'warning-error', 'real-material-set'])
    assert.ok(current.samples[0].observations.includes(name), name);
const warningOperations = new Set(['warning-default', 'warning-override', 'warning-error']);
const shared = sample => ({ ...sample, native: true, diagnostics: false,
    observations: sample.observations.filter(name => !warningOperations.has(name)), results: sample.results.filter(row => row.name !== 'warning') });
const components = report('components-only', players['components-only'].executable), off = report('signed-OFF', players['signed-OFF'].executable);
assert.equal(current.samples[0].diagnostics, true);
for (const value of [components, off]) {
    fixtureReport(value); assert.equal(value.samples[0].diagnostics, false); assert.deepEqual(shared(value.samples[0]), shared(current.samples[0]));
}
assert.equal(components.records.length, 314); assert.equal(off.records.length, 157);
for (const role of ['release-ON', 'release-OFF', 'release-ON-return']) {
    const value = report(role, players[role].executable); fixtureReport(value);
    assert.equal(value.coverageObserved, false); assert.equal(value.records.length, 0);
    assert.deepEqual(value.samples, role === 'release-OFF' ? off.samples : current.samples);
}
const api = report('public-ON', players['signed-ON'].executable), baseline = read(path.join(stage, 'renderer-public-api/ON.json'));
assert.deepEqual(api.samples[0].results, baseline.samples[0].results); assert.deepEqual(api.samples[0].observations, baseline.samples[0].observations);
assert.equal(api.records.length, 170); assert.ok(api.records.every(record => engine(record).length === 0));
assert.deepEqual(api.samples[0].inventory.Graphics.filter(row => !row.native), []);
const priorSDK = hash(path.join(stage, 'label-public-api/data/src/cocos-js/cc.js'));
const compatibility = report('old-SDK', players['signed-ON'].executable, priorSDK);
assert.deepEqual(compatibility.samples, read(path.join(stage, 'label-public-api/public-ON.json')).samples);
let total = 0;
for (const name of ['label-public-api', 'sprite-public-api', 'vec2-constructor', 'renderer-restoration', 'node-component-restore', 'object-graph-clone', 'node-shell-errors',
    'camera-coordinate', 'camera-special-views', 'color-constructor', 'public-class-queries', 'widget-native-operations']) {
    const value = report('regression-' + name, players['signed-ON'].executable); assert.ok(value.records.length > 0);
    assert.ok(value.records.every(record => engine(record).length === 0), name); total += value.records.length;
}
assert.equal(total, 1694);
for (const name of ['regression-object-commit', 'regression-object-commit-getter']) {
    const value = report(name, players['signed-ON'].executable); assert.equal(value.records.length, 610);
    assert.deepEqual(value.records.filter(record => engine(record).length).map(record => record.operation),
        ['materialApplyOverride', 'textureApplyOverride', 'assetNamedURL', 'materialApplyOverride', 'textureApplyOverride', 'assetNamedURL']);
}
const widgets = report('widgets', players['signed-ON'].executable), camera = report('camera-canvas', players['signed-ON'].executable);
assert.equal(widgets.numericCases, 1152); assert.equal(widgets.vmRuns, 2); assert.ok(camera.cameraCanvas && camera.renderers && camera.composite);
const stack = read(path.join(directory, 'stack.json')); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.ok(stack.frames.graphicsPublic.bytes < 16384); assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256); evidence.stack = hash(path.join(directory, 'stack.json'));
for (const [label, file, pattern] of [['format', 'format.log', /clang-format version 12\.0\.1[\s\S]*NativeNodeRuntime.cpp: PASS/],
    ['jest', 'jest.log', /Test Suites: 8 passed, 8 total/], ['html5Build', 'html5-build.log', /M6_GPU_ENGINE_READY/]]) {
    const full = path.join(directory, file); assert.match(fs.readFileSync(full, 'utf8'), pattern); evidence[label] = hash(full);
}
const sdkBuild = path.join(__dirname, 'build/graphics-public-api-sdk.log'); assert.match(fs.readFileSync(sdkBuild, 'utf8'), /M6_GPU_ENGINE_READY/); evidence.nativeSDKBuild = hash(sdkBuild);
const types = path.join(directory, 'typescript.log'); assert.equal(fs.readFileSync(types, 'utf8').trim(), ''); evidence.typeCheck = hash(types);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sourceFiles = ['cocos/2d/components/graphics.jsb.ts', 'native/cocos/bindings/manual/NativeNodeRuntime.cpp',
    ...['graphics-public-api-fixture.js', 'run-graphics-public-api.cjs', 'verify-graphics-public-api.cjs', 'run-native-dispatch-stack.cjs'].map(file => 'native/tests/2d-poc/' + file)];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-30', status: 'Native Graphics public API and path dependencies checkpoint verified',
    goalComplete: false, allGatesAccepted: false, parent: '70011f85ae', sdk, web, players,
    gates: { graphicsIntervals: 320, graphicsEngineExecution: 0, positiveCalibrationEngineIntervals: 298, regressionIntervalsWithoutEngineExecution: total,
        ordinaryReleaseRollback: true, widgetNumericCasesPerVM: 1152, selectedPublicAPIIntervals: 170, selectedPublicAPIEngineIntervalsBefore: 102,
        selectedPublicAPIEngineIntervalsNow: 0, selectedPublicAPIZeroGate: true, completePublicAPIGate: false, newWindowsFullCohort: false,
        inheritedWindowsProductSource: '9357765e80', nativeFormat: '12.0.1', stack: stack.frames.graphicsPublic.bytes }, evidence,
    sources: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    limitations: ['Release Graphics accessors, path/draw methods, style/material dependencies and selected actual geometry operations are verified; DEBUG warning behavior remains separately gated.',
        'Components-only and OFF lack the captured Native diagnostics state. Three warning operations are omitted explicitly; shared results and operation order must match.',
        'Prototype inventory is diagnostic only. Implementation hiding, UI/Root/registry state authority, Prefab/ScriptComponent construction, DEBUG/Editor and platform gates remain open.',
        'Two object-commit profiles retain six historical engine intervals each. Full Windows cohort remains accepted for product source 9357765e80; selected API zero execution does not promote the whole-frame gate.'] }, null, 2) + '\n');
console.log('GRAPHICS_PUBLIC_API_CHECKPOINT_VERIFIED intervals=320 regression=1694 selectedPublicResidual=0');
