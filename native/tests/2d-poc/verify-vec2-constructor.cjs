'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), stage = path.dirname(directory);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges[0].count > 0).map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })));
const sdk = hash(path.join(directory, 'engine/cc.js')); assert.equal(sdk, hash(path.join(directory, 'data/src/cocos-js/cc.js')));
const players = {}, evidence = {}, results = {};
for (const [role, component, director] of [['signed-ON', 'ON', 'ON'], ['signed-OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF'], ['release-ON', 'ON', 'ON']]) {
    const folder = path.join(directory, role), cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('CC_NATIVE_COMPONENT_API:BOOL=' + component));
    assert.match(cache, new RegExp('CC_NATIVE_DIRECTOR:BOOL=' + director)); assert.match(cache, /CMAKE_BUILD_TYPE:STRING=Release/);
    if (role === 'release-ON') assert.doesNotMatch(cache, /CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/);
    players[role] = { executable: hash(path.join(folder, 'native-2d-m6-gpu.exe')), cache: hash(path.join(folder, 'CMakeCache.txt')), build: hash(path.join(folder, 'build.log')) };
}
function report(name, player) {
    const file = path.join(directory, name + '.json'), value = read(file);
    assert.equal(value.player, player); assert.equal(value.engineJS, sdk);
    if (value.logFile) assert.equal(value.log, hash(value.logFile));
    evidence[name] = hash(file); return value;
}
const current = report('ON', players['signed-ON'].executable);
assert.equal(current.records.length, 140); assert.equal(current.coverageObserved, true);
assert.equal(current.fixture, hash(path.join(__dirname, 'vec2-constructor-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-vec2-constructor.cjs')));
assert.ok(current.records.every(record => engine(record).length === 0));
for (const [name, player, count] of [['before', hash(path.join(stage, 'renderer-restoration/signed-ON/native-2d-m6-gpu.exe')), 140],
    ['components-only', players['components-only'].executable, 140], ['signed-OFF', players['signed-OFF'].executable, 70]]) {
    const value = report(name, player); assert.equal(value.records.length, count);
    assert.equal(value.fixture, current.fixture); assert.equal(value.runner, current.runner);
    assert.deepEqual(value.samples[0].results, current.samples[0].results);
    assert.deepEqual(value.samples[0].observations, current.samples[0].observations);
    results[name] = { intervals: count, engineIntervals: value.records.filter(record => engine(record).length).length };
}
assert.equal(results.before.engineIntervals, 136);
const release = report('release-ON', players['release-ON'].executable);
assert.equal(release.coverageObserved, false); assert.equal(release.records.length, 0); assert.deepEqual(release.samples, current.samples);
let total = 0;
for (const name of ['renderer-restoration', 'node-component-restore', 'object-graph-clone', 'camera-coordinate', 'camera-special-views',
    'color-constructor', 'node-shell-errors', 'public-class-queries', 'widget-operations']) {
    const value = report('reg-' + name, players['signed-ON'].executable);
    assert.ok(value.records.length > 0); assert.ok(value.records.every(record => engine(record).length === 0), name);
    total += value.records.length;
}
assert.equal(total, 836);
for (const name of ['reg-object-commit', 'reg-object-commit-getter']) {
    const value = report(name, players['signed-ON'].executable); assert.equal(value.records.length, 610);
    assert.deepEqual(value.records.filter(record => engine(record).length).map(record => record.operation),
        ['materialApplyOverride', 'textureApplyOverride', 'assetNamedURL', 'materialApplyOverride', 'textureApplyOverride', 'assetNamedURL']);
}
const widgets = report('reg--widgets', players['signed-ON'].executable), camera = report('reg--camera-canvas', players['signed-ON'].executable);
assert.equal(widgets.numericCases, 1152); assert.equal(widgets.vmRuns, 2); assert.ok(camera.cameraCanvas && camera.renderers && camera.composite);
const api = report('public-ON', players['signed-ON'].executable);
assert.equal(api.records.length, 170); assert.equal(api.records.filter(record => engine(record).length).length, 102);
const prior = read(path.join(stage, 'renderer-public-api/ON.json'));
assert.deepEqual(api.samples[0].results, prior.samples[0].results); assert.deepEqual(api.samples[0].observations, prior.samples[0].observations);
const vectorCalls = api.records.filter(record => ['sprite-fillCenter-set', 'label-shadowOffset-set'].includes(record.operation));
assert.equal(vectorCalls.length, 4);
for (const record of vectorCalls) assert.deepEqual(engine(record).map(fn => fn.name), [record.operation === 'sprite-fillCenter-set' ? 'set fillCenter' : 'set shadowOffset']);
const stack = read(path.join(directory, 'dispatch-stack.json')); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.ok(stack.frames.vec2Constructor.bytes < 16384); evidence.stack = hash(path.join(directory, 'dispatch-stack.json'));
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /clang-format version 12\.0\.1[\s\S]*NativeNodeRuntime.cpp: PASS/);
evidence.format = hash(path.join(directory, 'format.log'));
for (const [label, file, pattern] of [['jest', 'vec2-constructor-jest.log', /Test Suites: 8 passed, 8 total/],
    ['nativeSDKBuild', 'vec2-constructor-sdk.log', /M6_GPU_ENGINE_READY/], ['html5Build', 'vec2-constructor-html5.log', /M6_GPU_ENGINE_READY/]]) {
    const full = path.join(__dirname, 'build', file); assert.match(fs.readFileSync(full, 'utf8'), pattern); evidence[label] = hash(full);
}
const typeLog = path.join(__dirname, 'build/vec2-constructor-types.log'); assert.equal(fs.readFileSync(typeLog, 'utf8').trim(), ''); evidence.typeCheck = hash(typeLog);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sourceFiles = ['cocos/core/math/index.jsb.ts', 'cocos/core/math/vec2.jsb.ts', 'native/cocos/bindings/manual/NativeNodeRuntime.cpp',
    'native/tests/2d-poc/vec2-constructor-fixture.js', 'native/tests/2d-poc/run-vec2-constructor.cjs', 'native/tests/2d-poc/verify-vec2-constructor.cjs',
    'native/tests/2d-poc/run-native-dispatch-stack.cjs'];
fs.mkdirSync(path.dirname(path.resolve(outputArg)), { recursive: true });
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-30', status: 'Native public Vec2 construction checkpoint verified',
    goalComplete: false, allGatesAccepted: false, parent: 'ecb820cc00', sdk, web, players, calibration: results,
    gates: { constructorIntervals: 140, constructorEngineExecution: 0, regressionIntervalsWithoutEngineExecution: total,
        ordinaryReleaseBehavior: true, widgetNumericCasesPerVM: 1152, remainingPublicAPIEngineIntervals: 102, remainingPublicAPIZeroGate: false,
        newWindowsFullCohort: false, inheritedWindowsProductSource: '9357765e80', nativeFormat: '12.0.1', stack: stack.frames.vec2Constructor.bytes },
    evidence, sources: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    limitations: ['Only public Vec2/v2 construction, clone and existing set initialization are migrated; shared Web declarations are untouched.',
        'Default empty ValueType construction is skipped when allocating Vec2; the public ValueType class and other math APIs are not claimed migrated.',
        'Public API intervals still execute Sprite/Label/Graphics wrappers. The Vec2/ValueType constructor functions disappeared from four real setter intervals.',
        'Ordinary Release verifies behavior without a coverage probe. Two object-commit profiles retain their six historical script intervals.',
        'Full Windows cohort remains accepted for product source 9357765e80; broader APIs, state authority, implementation hiding and platform gates remain open.'] }, null, 2) + '\n');
console.log('VEC2_CONSTRUCTOR_CHECKPOINT_VERIFIED intervals=140 regression=836 publicGate=false');
