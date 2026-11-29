'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges[0].count > 0).map(fn => ({ url: script.url, name: fn.functionName, count: fn.ranges[0].count })));
const sdk = hash(path.join(directory, 'data/src/cocos-js/cc.js'));
assert.equal(sdk, hash(path.join(directory, 'engine/cc.js')));
const evidence = {}, players = {};
for (const role of ['signed-ON', 'signed-OFF', 'components-only', 'release-ON', 'release-OFF']) {
    const folder = path.join(directory, role), cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /CMAKE_BUILD_TYPE:STRING=Release/);
    assert.match(cache, new RegExp('CC_NATIVE_COMPONENT_API:BOOL=' + (role.endsWith('-OFF') ? 'OFF' : 'ON')));
    assert.match(cache, new RegExp('CC_NATIVE_DIRECTOR:BOOL=' + (role === 'components-only' || role.endsWith('-OFF') ? 'OFF' : 'ON')));
    if (role.startsWith('release')) assert.doesNotMatch(cache, /CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/);
    assert.match(fs.readFileSync(path.join(folder, 'build.log'), 'utf8'), /Linking CXX executable native-2d-m6-gpu.exe/);
    players[role] = { player: hash(path.join(folder, 'native-2d-m6-gpu.exe')), cache: hash(path.join(folder, 'CMakeCache.txt')), build: hash(path.join(folder, 'build.log')) };
}
function report(name, playerRole) {
    const file = path.join(directory, name + '.json'), value = read(file);
    assert.equal(value.engineJS, sdk, name + ' SDK');
    assert.equal(value.player, players[playerRole].player, name + ' player');
    if (value.logFile) assert.equal(value.log, hash(value.logFile), name + ' raw log');
    evidence[name] = hash(file);
    return value;
}
const current = report('ON', 'signed-ON'), beforeFile = path.join(directory, 'before.json'), before = read(beforeFile);
const calibrationPlayer = path.resolve(directory, '../frame-runtime-cohort-after-color/frame-runtime-signed-ON/native-2d-m6-gpu.exe');
assert.equal(before.player, hash(calibrationPlayer));
assert.equal(before.engineJS, sdk); assert.equal(before.fixture, current.fixture); assert.equal(before.runner, current.runner);
assert.equal(hash(before.logFile), before.log); assert.deepEqual(before.samples, current.samples);
evidence.before = hash(beforeFile);
assert.equal(current.fixture, hash(path.join(__dirname, 'renderer-restoration-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-renderer-restoration.cjs')));
assert.equal(current.records.length, 186); assert.equal(current.samples.length, 2);
assert.equal(current.coverageObserved, true); assert.equal(before.coverageObserved, true);
assert.ok(current.records.every(record => engine(record).length === 0));
assert.ok(before.records.filter(record => engine(record).length > 0).length >= 180, 'old player positively calibrates actual engine execution');
for (const name of ['Sprite', 'Label', 'Graphics', 'RichText', 'UIRenderer', 'Mask'])
    assert.ok(current.samples[0].results.some(value => value.name === name && value.available !== false), name + ' is exercised');
for (const name of ['Sprite', 'Label', 'Graphics', 'RichText', 'Mask'])
    for (const operation of ['restore', 'mount', 'clone']) assert.ok(current.samples[0].observations.includes(name + '-real-' + operation));
const components = report('components-only', 'components-only'), off = report('OFF', 'signed-OFF');
assert.equal(components.records.length, 172); assert.equal(off.records.length, 58);
function keyedResults(sample) {
    const counts = {}, result = new Map();
    for (const row of sample.results) result.set(row.name + ':' + (counts[row.name] = (counts[row.name] || 0) + 1), row);
    return result;
}
const fullResults = keyedResults(current.samples[0]);
for (const [role, value] of [['components-only', components], ['OFF', off]]) {
    assert.equal(value.fixture, current.fixture); assert.equal(value.runner, current.runner);
    let compared = 0;
    for (const [key, row] of keyedResults(value.samples[0])) {
        if (row.available === false) { assert.ok(key.startsWith('UIRenderer:') || key.startsWith('Mask:')); continue; }
        const expected = fullResults.get(key); assert.ok(expected, key);
        if (role === 'OFF' && key === 'RichText:1') {
            assert.deepEqual(row.trace.slice(-2), ['select:setImageAtlas', ['setImageAtlas', [null]]]);
            assert.deepEqual({ ...row, trace: row.trace.slice(0, -2) }, expected);
        } else assert.deepEqual(row, expected, role + ':' + key);
        ++compared;
    }
    assert.ok(compared >= 35, role + ' shared behavior calibration');
}
for (const [name, role, expected] of [['release-ON-first', 'release-ON', current], ['release-OFF-middle', 'release-OFF', off], ['release-ON-restored', 'release-ON', current]]) {
    const value = report(name, role);
    assert.deepEqual(value.samples, expected.samples);
    assert.equal(value.coverageObserved, false); assert.equal(value.records.length, 0);
}
const regression = {};
let zeroIntervals = 0;
for (const name of ['node-component-restore', 'object-graph-clone', 'node-shell-errors', 'color-constructor', 'camera-coordinate',
    'camera-special-views', 'control-event-resolver', 'public-class-queries', 'component-constructors', 'pointer-constructors', 'button-bindings', 'widget-operations']) {
    const value = report('reg-' + name, 'signed-ON');
    assert.ok(value.records.length > 0, name + ' actual coverage');
    assert.ok(value.records.every(record => engine(record).length === 0), name + ' engine execution');
    regression[name] = value.records.length; zeroIntervals += value.records.length;
}
assert.equal(zeroIntervals, 846);
for (const name of ['reg-object-commit', 'reg-object-commit-getter']) {
    const value = report(name, 'signed-ON'); assert.equal(value.records.length, 610);
    const residual = value.records.filter(record => engine(record).length > 0).map(record => record.operation);
    assert.deepEqual(residual, ['materialApplyOverride', 'textureApplyOverride', 'assetNamedURL', 'materialApplyOverride', 'textureApplyOverride', 'assetNamedURL']);
    regression[name] = { intervals: value.records.length, historicalResidual: residual };
}
const widgets = report('reg--widgets', 'signed-ON'), camera = report('reg--camera-canvas', 'signed-ON');
assert.equal(widgets.numericCases, 1152); assert.equal(widgets.vmRuns, 2);
assert.ok(camera.cameraCanvas && camera.renderers && camera.composite);
const stack = read(path.join(directory, 'dispatch-stack.json'));
assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.ok(stack.frames.rendererRestoration.bytes < 16384);
evidence.stack = hash(path.join(directory, 'dispatch-stack.json'));
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8');
assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /NativeNodeRuntime.cpp: PASS/);
evidence.format = hash(path.join(directory, 'format.log'));
for (const [label, file, pattern] of [
    ['jest', 'native/tests/2d-poc/build/renderer-restoration-jest.log', /Test Suites: 8 passed, 8 total/],
    ['nativeSDKBuild', 'native/tests/2d-poc/build/renderer-restoration-sdk-2.log', /M6_GPU_ENGINE_READY/],
    ['html5Build', 'native/tests/2d-poc/build/renderer-restoration-html5.log', /M6_GPU_ENGINE_READY/],
]) {
    assert.match(fs.readFileSync(file, 'utf8'), pattern); evidence[label] = hash(file);
}
const typeLog = 'native/tests/2d-poc/build/renderer-restoration-types.log';
assert.equal(fs.readFileSync(typeLog, 'utf8').trim(), ''); evidence.typeCheck = hash(typeLog);
const sourceFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'cocos/2d/components/label.jsb.ts', 'cocos/2d/components/sprite.jsb.ts',
    'cocos/2d/framework/native-ui-component.jsb.ts', 'cocos/2d/framework/native-ui-renderer.jsb.ts', 'native/tests/2d-poc/renderer-restoration-fixture.js',
    'native/tests/2d-poc/run-renderer-restoration.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-renderer-restoration.cjs'];
const web = hash('native/tests/2d-poc/build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js');
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const changes = execFileSync('git', ['diff', '--name-only', 'aa538ed85d', '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.ok(changes.every(file => sourceFiles.includes(file) && file.endsWith('.jsb.ts')), 'Web source unchanged');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', status: 'Windows Release renderer restoration checkpoint accepted',
    goalComplete: false, allGatesAccepted: false, parent: 'aa538ed85d', sdk, web, players,
    calibration: { nativeSourceCommit: '60cd699861', player: before.player, sameSDKAndFixture: true },
    gates: { restorationIntervals: 186, restorationEngineExecution: 0, positiveCalibration: before.records.filter(record => engine(record).length).length,
        regressionIntervalsWithoutEngineExecution: zeroIntervals, widgetNumericCasesPerVM: 1152, ordinaryReleaseOnOffOn: true, stack: stack.frames.rendererRestoration.bytes,
        componentOnlyAndOffBehavior: true, webUnchanged: true, typeCheck: true, jestSuites: 8, jestTests: 40, nativeFormat: '12.0.1' }, regression, evidence,
    sources: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    limitations: ['A scoped Windows checkpoint; the full 177-configuration cohort remains accepted only for product source 60cd699861.',
        'Ordinary Release checks behavior and ON/OFF/ON package selection; it contains no RECORD_JSB_INVOKING coverage probe and proves no engine execution count.',
        'OFF and components-only retain their existing scripted runtime and API availability; RichText OFF still applies its image atlas.',
        'Two object-commit profiles retain their six historical engine intervals; no exemption was added for restoration.',
        'Remaining component APIs, Prefab and ScriptComponent construction, state authority, implementation hiding, Editor/DEBUG, real OS/pixels and other platforms remain open.'] }, null, 2) + '\n');
console.log('RENDERER_RESTORATION_CHECKPOINT_VERIFIED', output);
