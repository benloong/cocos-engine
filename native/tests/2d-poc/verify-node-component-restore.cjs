'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '3927be9e69', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, 'f1dec346bfae487ad02ac0db9871927b1b319454944b5e9b2fb5d7a01a7d639a');
const engineRecords = value => value.records.filter(record => record.scripts.some(script => script.url !== 'main.js'));
const verify = (name, player, fixture, runner, samples) => {
    const value = read(name);
    assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
    assert.equal(value.samples.length, samples);
    if (samples === 2) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    return value;
};
const configurations = {}, clones = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const clone = verify('clone-' + profile, player, 'object-graph-clone-fixture.js', 'run-object-graph-clone.cjs', native ? 2 : 1);
    assert.equal(clone.records.length, native ? 48 : 24); assert.equal(engineRecords(clone).length, native ? 0 : 24);
    clones.push(clone.samples[0].results);
    configurations[profile] = { player, api, director, clone: hash(path.join(directory, 'clone-' + profile + '.json')), graphEngineIntervals: engineRecords(clone).length };
}
assert.deepEqual(clones[0], clones[1]); assert.deepEqual(clones[0], clones[2]);
const restore = verify('restore-ON', configurations.ON.player, 'node-component-restore-fixture.js', 'run-node-component-restore.cjs', 2);
const fallback = verify('restore-components-only', configurations['components-only'].player, 'node-component-restore-fixture.js', 'run-node-component-restore.cjs', 1);
assert.equal(restore.records.length, 76); assert.equal(fallback.records.length, 34);
assert.equal(restore.samples[0].observations.length, 38); assert.equal(fallback.samples[0].observations.length, 34);
assert.deepEqual(restore.samples[0].results, fallback.samples[0].results);
assert.equal(restore.samples[0].classResults.length, 16); assert.equal(fallback.samples[0].classResults.length, 0);
assert.ok(restore.samples[0].results.some(value => value.scopeCollected === true));
assert.ok(restore.samples[0].results.some(value => value.depth === 12));
const remaining = engineRecords(restore);
assert.deepEqual(remaining.map(value => value.operation), ['canvas-camera-clone', 'canvas-camera-clone']);
for (const record of remaining) {
    const names = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName));
    assert.ok(names.includes('toUint32') && names.includes('equals'));
    for (const name of ['readComponents', 'mountComponent', 'commitComponents', 'directUIComponentName', 'assertScriptComponentBase', 'doInstantiate']) assert.ok(!names.includes(name), name);
}
assert.equal(engineRecords(fallback).length, 34);
const old = verify('calibration-old-ON', hash(path.join(directory, '../object-graph-clone/signed-ON/native-2d-m6-gpu.exe')), 'node-component-restore-fixture.js', 'run-node-component-restore.cjs', 2);
assert.equal(old.records.length, 76); assert.deepEqual(old.samples[0].results, restore.samples[0].results); assert.deepEqual(old.samples[0].classResults, restore.samples[0].classResults);
for (const record of old.records.filter(value => value.operation === 'node-clone'))
    assert.ok(record.scripts.some(script => script.functions.some(fn => fn.functionName === 'commitComponents')));
const regression = {};
let regressionIntervals = 0;
for (const [kind, fixture, runner, count] of [['constructor', 'event-handler-constructor-fixture.js', 'run-event-handler-constructor.cjs', 24],
    ['resolver', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs', 46], ['queries', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs', 86],
    ['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122], ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40],
    ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = verify(kind + '-ON', configurations.ON.player, fixture, runner, 2);
    assert.equal(value.records.length, count); assert.equal(engineRecords(value).length, 0); regressionIntervals += count;
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
assert.equal(regressionIntervals, 356);
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, 'ba034ba955e4be951516d9d5dc14e9974732e4c9b85b2606ed737659e7f81563');
assert.equal(oldSDK.log, hash(oldSDK.logFile)); assert.equal(oldSDK.records.length, 40); assert.equal(engineRecords(oldSDK).length, 0);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(widgets.fixture, hash(path.join(__dirname, 'native-widget-fixture.js')));
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const legacyCurrentRun = fs.readFileSync(path.join(directory, 'legacy-shell-current-run.log'), 'utf8');
assert.match(legacyCurrentRun, /native Widget operations failed/);
const legacyCurrentLog = /Native Widget operations log: ([^\r\n]+)/.exec(legacyCurrentRun)[1];
const legacyShell = {};
for (const [name, log, player, engine] of [
    ['current', legacyCurrentLog, configurations.ON.player, sdk],
    ['previousPlayerNewSDK', path.join(__dirname, 'build/widget-native-operations-ogsQg5/player.log'), old.player, sdk],
    ['previousPlayerPreviousSDK', path.join(__dirname, 'build/widget-native-operations-x9QkVH/player.log'), old.player, oldSDK.engineJS],
]) {
    assert.match(fs.readFileSync(log, 'utf8'), /WIDGET_NATIVE_OPERATIONS_FAILED TypeError: Native Node hierarchy view is not writable/);
    const runDirectory = path.dirname(log);
    assert.equal(hash(path.join(runDirectory, 'native-2d-m6-gpu.exe')), player);
    assert.equal(hash(path.join(runDirectory, 'Resources/src/cocos-js/cc.js')), engine);
    legacyShell[name] = { player, engine, logFile: log, log: hash(log) };
}
legacyShell.fixture = hash(path.join(__dirname, 'widget-native-operations-fixture.js'));
legacyShell.runner = hash(path.join(__dirname, 'run-widget-native-operations.cjs'));
legacyShell.currentRun = hash(path.join(directory, 'legacy-shell-current-run.log'));
const stackLog = fs.readFileSync(path.join(directory, 'stack-calibration-run.log'), 'utf8');
assert.match(stackLog, /3221225725 !== 0/);
assert.notEqual(hash(path.join(directory, 'stack-calibration/native-2d-m6-gpu.exe')), configurations.ON.player);
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_node_shell.cpp'];
const cpp = fs.readFileSync(cppFiles[0], 'utf8'); assert.doesNotMatch(cpp, /NATIVE_DEBUG|debugFrames|DebugFrame/);
assert.match(cpp, /bool componentRestoreCall\(/); assert.match(cpp, /bool runBody\(/);
assert.equal(git('diff', base, '--name-only', '--', 'cocos/scene-graph/node.ts', 'cocos/core/math', 'exports', 'pal', 'editor'), '');
const additions = git('diff', base, '--unified=0', '--', ...cppFiles).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+40 passed, 40 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /NODE_COMPONENT_RESTORE_FORMAT_OK files=2/);
const parent = 'docs/acceptance/native-2d-20261129/native-object-graph-clone-checkpoint.json';
const sources = [...cppFiles, 'cocos/core/utils/component-class.jsb.ts', 'cocos/scene-graph/node.jsb.ts',
    'native/tests/2d-poc/node-component-restore-fixture.js', 'native/tests/2d-poc/run-node-component-restore.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88, predecessor: base,
    status: 'Native Node component restoration and default Node clone checkpoint; Camera/Canvas clone retains explicit thin-shell execution',
    goalComplete: false, allGatesAccepted: false, scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; Native two VMs',
    parent: { file: parent, sha256: hash(parent) }, configurations, engineJS: sdk, web,
    gates: { nativeComponentRestore: true, snapshotAndStaging: true, commonPrefixAndReorder: true, validationAndOwnerGetters: true,
        hookOrder: true, rawExceptionAndRollbackPrecedence: true, nestedScopes: true, entryIterator: true, scopeCollection: true,
        writableView: true, nativeClassGuard: true, defaultNodeClone: true, nestedNodeClone: true, valueTypeSets: true,
        prefabBehavior: true, prefabStackOverflowFixed: true, priorSDK: true, webUnchanged: true, nativeFormat: true, noNewPublicTypes: true,
        noNewSmartPointers: true, cameraCanvasCloneZeroEngine: false, completeCloneAPI: false, legacyShellFrozenView: false,
        actualDebugSDK: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    observations: { restoreIntervals: 76, restoreZeroEngine: 74, cameraCanvasResiduals: 2, genericGraphZeroEngine: 48,
        otherRegressionZeroEngine: regressionIntervals, zeroEngineTotal: 478, componentsOnlyRestoreEngineIntervals: 34 },
    calibration: { previousPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')),
        stackOverflowPlayer: hash(path.join(directory, 'stack-calibration/native-2d-m6-gpu.exe')), stackOverflowRun: hash(path.join(directory, 'stack-calibration-run.log')),
        expectedFailingNativeExit: '0xC00000FD' },
    legacyShellFrozenView: legacyShell,
    regression: { ...regression, restore: hash(path.join(directory, 'restore-ON.json')), fallbackRestore: hash(path.join(directory, 'restore-components-only.json')),
        ...Object.fromEntries(['old-SDK-bindings.json', 'widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Camera special accessors/restore, Rect.set/equals and Color.toUint32 still execute engine script in measured Camera/Canvas cloning',
        'Default renderer restoration, Prefab hooks and ScriptComponent construction coverage', 'Legacy shell frozen-child-view operations failure is reproduced with the previous player and previous SDK; resolve contract/test before full cohort acceptance',
        'Other UI/Root/registry/lexical APIs, OS/pixels, ordinary Release rollback, current-source full Windows cohort, actual DEBUG/Editor and other platforms'],
    limitations: 'C++ manages runtime component attachment and restore transactions; serialize/deserialize remains in TS/JSB. API measurements do not establish a whole-frame result. The original Button/Toggle Prefab fixture exercises cloning outside its measured callback intervals: behavior and stack safety pass, not zero-script Prefab acceptance.' }, null, 2) + '\n');
console.log('NODE_COMPONENT_RESTORE_CHECKPOINT_VERIFIED graphZero=48 restoreZero=74 cameraResiduals=2 configurations=3');
