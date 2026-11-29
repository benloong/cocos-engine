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
for (const [role, component, director] of [['signed-ON', 'ON', 'ON'], ['signed-OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF'], ['release-ON', 'ON', 'ON']]) {
    const folder = path.join(directory, role), cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('CC_NATIVE_COMPONENT_API:BOOL=' + component)); assert.match(cache, new RegExp('CC_NATIVE_DIRECTOR:BOOL=' + director));
    assert.match(cache, /CMAKE_BUILD_TYPE:STRING=Release/);
    if (role === 'release-ON') assert.doesNotMatch(cache, /CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/);
    players[role] = { executable: hash(path.join(folder, 'native-2d-m6-gpu.exe')), cache: hash(path.join(folder, 'CMakeCache.txt')), build: hash(path.join(folder, 'build.log')) };
}
function report(name, player, expectedSDK = sdk) {
    const file = path.join(directory, name + '.json'), value = read(file);
    assert.equal(value.player, player); assert.equal(value.engineJS, expectedSDK);
    if (value.logFile) assert.equal(value.log, hash(value.logFile));
    evidence[name] = hash(file); return value;
}
const current = report('ON', players['signed-ON'].executable), before = report('before', hash(path.join(stage, 'vec2-constructor/signed-ON/native-2d-m6-gpu.exe')));
assert.deepEqual(current.samples, before.samples); assert.equal(current.records.length, 320);
assert.equal(current.fixture, hash(path.join(__dirname, 'sprite-public-api-fixture.js'))); assert.equal(current.runner, hash(path.join(__dirname, 'run-sprite-public-api.cjs')));
assert.equal(before.fixture, current.fixture); assert.equal(before.runner, current.runner);
assert.ok(current.records.every(record => engine(record).length === 0));
assert.equal(before.records.filter(record => engine(record).length).length, 302);
for (const name of ['atlas-default-warning', 'atlas-missing-warning', 'atlas-warning-error', 'real-material-new', 'real-material-set', 'real-material-get', 'real-material-clear', 'real-material-refresh'])
    assert.ok(current.samples[0].observations.includes(name), name);
function shared(rows, off) {
    return rows.filter(row => row.name !== 'atlas-warning').map(row => {
        if (row.name !== 'frame-path') return row;
        assert.deepEqual(row.trace, off ? ['frame-sync'] : []); return { ...row, trace: [] };
    });
}
const warningOperations = new Set(['atlas-default-warning', 'atlas-missing-warning', 'atlas-warning-error']);
for (const [role, count] of [['components-only', 314], ['signed-OFF', 157]]) {
    const value = report(role, players[role].executable); assert.equal(value.records.length, count);
    assert.equal(value.fixture, current.fixture); assert.equal(value.runner, current.runner);
    assert.equal(value.samples[0].diagnostics, false);
    assert.deepEqual(shared(current.samples[0].results, false), shared(value.samples[0].results, role === 'signed-OFF'));
    assert.deepEqual(current.samples[0].observations.filter(name => !warningOperations.has(name)), value.samples[0].observations);
}
const release = report('release-ON', players['release-ON'].executable);
assert.equal(release.coverageObserved, false); assert.equal(release.records.length, 0); assert.deepEqual(release.samples, current.samples);
const api = report('public-ON', players['signed-ON'].executable), oldAPI = read(path.join(stage, 'renderer-public-api/ON.json'));
assert.deepEqual(api.samples[0].results, oldAPI.samples[0].results); assert.deepEqual(api.samples[0].observations, oldAPI.samples[0].observations);
assert.equal(api.records.length, 170);
const residual = api.records.filter(record => engine(record).length);
assert.equal(residual.length, 46); assert.ok(residual.every(record => /^(label|graphics)-/.test(record.operation)));
assert.deepEqual(api.samples[0].inventory.Sprite.filter(row => !row.native).map(row => row.key), ['onLoad', 'onEnable', 'onDisable', 'onDestroy']);
const priorSDK = hash(path.join(stage, 'vec2-constructor/data/src/cocos-js/cc.js'));
const compatibility = report('old-SDK', players['signed-ON'].executable, priorSDK);
assert.deepEqual(compatibility.samples, oldAPI.samples);
let total = 0;
for (const name of ['vec2-constructor', 'renderer-restoration', 'node-component-restore', 'object-graph-clone', 'node-shell-errors',
    'camera-coordinate', 'camera-special-views', 'color-constructor', 'public-class-queries', 'widget-operations']) {
    const value = report('reg-' + name, players['signed-ON'].executable); assert.ok(value.records.length > 0);
    assert.ok(value.records.every(record => engine(record).length === 0), name); total += value.records.length;
}
assert.equal(total, 976);
for (const name of ['reg-object-commit', 'reg-object-commit-getter']) {
    const value = report(name, players['signed-ON'].executable); assert.equal(value.records.length, 610);
    assert.deepEqual(value.records.filter(record => engine(record).length).map(record => record.operation),
        ['materialApplyOverride', 'textureApplyOverride', 'assetNamedURL', 'materialApplyOverride', 'textureApplyOverride', 'assetNamedURL']);
}
const widgets = report('reg--widgets', players['signed-ON'].executable), camera = report('reg--camera-canvas', players['signed-ON'].executable);
assert.equal(widgets.numericCases, 1152); assert.equal(widgets.vmRuns, 2); assert.ok(camera.cameraCanvas && camera.renderers && camera.composite);
const stack = read(path.join(directory, 'dispatch-stack.json')); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.ok(stack.frames.spritePublic.bytes < 16384); evidence.stack = hash(path.join(directory, 'dispatch-stack.json'));
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /clang-format version 12\.0\.1[\s\S]*NativeNodeRuntime.cpp: PASS/);
evidence.format = hash(path.join(directory, 'format.log'));
for (const [label, file, pattern] of [['jest', 'sprite-public-api-jest.log', /Test Suites: 8 passed, 8 total/],
    ['nativeSDKBuild', 'sprite-public-api-sdk-final.log', /M6_GPU_ENGINE_READY/], ['html5Build', 'sprite-public-api-html5.log', /M6_GPU_ENGINE_READY/]]) {
    const full = path.join(__dirname, 'build', file); assert.match(fs.readFileSync(full, 'utf8'), pattern); evidence[label] = hash(full);
}
const typeLog = path.join(__dirname, 'build/sprite-public-api-types.log'); assert.equal(fs.readFileSync(typeLog, 'utf8').trim(), ''); evidence.typeCheck = hash(typeLog);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sourceFiles = ['cocos/2d/components/sprite.jsb.ts', 'native/cocos/bindings/manual/NativeNodeRuntime.cpp',
    'native/tests/2d-poc/sprite-public-api-fixture.js', 'native/tests/2d-poc/run-sprite-public-api.cjs', 'native/tests/2d-poc/verify-sprite-public-api.cjs',
    'native/tests/2d-poc/run-native-dispatch-stack.cjs'];
fs.mkdirSync(path.dirname(path.resolve(outputArg)), { recursive: true });
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-30', status: 'Native Sprite public accessors and atlas/material operations checkpoint verified',
    goalComplete: false, allGatesAccepted: false, parent: '1f12a9c572', sdk, web, players,
    gates: { spriteIntervals: 320, spriteEngineExecution: 0, positiveCalibrationEngineIntervals: 302, regressionIntervalsWithoutEngineExecution: total,
        ordinaryReleaseBehavior: true, widgetNumericCasesPerVM: 1152, publicAPIEngineIntervalsBefore: 102, publicAPIEngineIntervalsNow: 46,
        publicAPIZeroGate: false, newWindowsFullCohort: false, inheritedWindowsProductSource: '9357765e80', nativeFormat: '12.0.1', stack: stack.frames.spritePublic.bytes },
    residual: residual.slice(0, residual.length / 2).map(record => ({ operation: record.operation, functions: engine(record) })), evidence,
    sources: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    limitations: ['Release Sprite accessors and selected methods are verified; Editor/DEBUG warnings and frame-change behavior remain separately gated.',
        'The four old lifecycle methods remain visible on the Sprite prototype; lifecycle execution and implementation hiding are distinct gates.',
        'Components-only and OFF retain legacy scripting and warning-state availability; OFF invokes its existing frame-sync branch.',
        'Two object-commit profiles retain six historical engine intervals. The complete API and whole-frame objectives remain open.',
        'Full Windows cohort remains accepted for product source 9357765e80; broader APIs, state authority, implementation hiding and platform gates remain open.'] }, null, 2) + '\n');
console.log('SPRITE_PUBLIC_API_CHECKPOINT_VERIFIED intervals=320 regression=976 publicResidual=46');
