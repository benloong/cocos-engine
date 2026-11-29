'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '0766cef7ed', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, 'ba034ba955e4be951516d9d5dc14e9974732e4c9b85b2606ed737659e7f81563');
const configurations = {}, graphResults = [], constructorResults = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const reports = {};
    for (const [kind, fixture, runner] of [['clone', 'object-graph-clone-fixture.js', 'run-object-graph-clone.cjs'],
        ['constructor', 'event-handler-constructor-fixture.js', 'run-event-handler-constructor.cjs']]) {
        const value = read(kind + '-' + profile); reports[kind] = value;
        assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const clone = reports.clone, ctor = reports.constructor;
    assert.equal(clone.samples[0].observations.length, 24); assert.equal(clone.records.length, native ? 48 : 24);
    assert.equal(ctor.samples[0].observations.length, 12); assert.equal(ctor.records.length, native ? 24 : 12);
    const graphResiduals = clone.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    const ctorResiduals = ctor.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    assert.equal(graphResiduals.length, native ? 2 : 24); assert.equal(ctorResiduals.length, native ? 0 : 11);
    if (native) {
        assert.deepEqual(graphResiduals.map(record => record.operation), ['native-node-clone', 'native-node-clone']);
        for (const record of graphResiduals) {
            const names = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName));
            for (const name of ['readComponents', 'mountComponent', 'commitComponents']) assert.ok(names.includes(name), name);
            assert.ok(!names.includes('doInstantiate') && !names.includes('enumerateCCClass') && !names.includes('enumerateObject'));
        }
        for (const record of [...clone.records.filter(record => record.operation !== 'native-node-clone'), ...ctor.records])
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    }
    graphResults.push(clone.samples[0].results); constructorResults.push(ctor.samples[0].results);
    configurations[profile] = { player, api, director, clone: hash(path.join(directory, 'clone-' + profile + '.json')),
        constructor: hash(path.join(directory, 'constructor-' + profile + '.json')), graphEngineIntervals: graphResiduals.length, constructorEngineIntervals: ctorResiduals.length };
}
for (const values of [graphResults, constructorResults]) { assert.deepEqual(values[0], values[1]); assert.deepEqual(values[0], values[2]); }
const regression = {};
for (const [kind, fixture, runner, count] of [['resolver', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs', 46],
    ['queries', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs', 86], ['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122],
    ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40], ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = read(kind + '-ON'); assert.equal(value.player, configurations.ON.player); assert.equal(value.engineJS, sdk);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner))); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.records.length, count); assert.equal(value.samples.length, 2);
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
const old = read('calibration-old-ON'); assert.equal(old.player, hash(path.join(directory, '../event-handler-constructor/signed-ON/native-2d-m6-gpu.exe')));
assert.equal(old.engineJS, sdk); assert.equal(old.log, hash(old.logFile));
const oldResiduals = old.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
assert.equal(oldResiduals.length, 2); assert.deepEqual(oldResiduals.map(record => record.operation), ['instantiate', 'instantiate']);
for (const record of oldResiduals) assert.ok(record.scripts.some(script => script.functions.some(fn => fn.functionName === 'doInstantiate')));
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, '31bc7e1d617daaea01ecb50c35eb2239fb286608e03bc570d73d0a5d6b29a498');
assert.equal(oldSDK.records.length, 40); assert.equal(oldSDK.log, hash(oldSDK.logFile));
for (const record of oldSDK.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
assert.equal(hash('cocos/serialization/instantiate.ts'), hash('cocos/serialization/instantiate.legacy.ts'));
assert.equal(git('diff', base, '--name-only', '--', 'cocos/serialization/instantiate.ts', 'exports', 'pal', 'editor'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), override = config.moduleOverrides.find(entry => entry.overrides['cocos/serialization/instantiate.ts']);
assert.equal(override.test, 'context.buildTimeConstants.NATIVE'); assert.equal(override.overrides['cocos/serialization/instantiate.ts'], 'cocos/serialization/instantiate.jsb.ts');
const cpp = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const added = git('diff', base, '--unified=0', '--', cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(added, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+40 passed, 40 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /OBJECT_GRAPH_CLONE_FORMAT_OK files=1/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const parent = 'docs/acceptance/native-2d-20261129/native-event-handler-constructor-checkpoint.json';
const sources = [cpp, 'cc.config.json', 'cocos/serialization/instantiate.jsb.ts', 'cocos/serialization/instantiate.legacy.ts',
    'tests/serialization/native-instantiate-source.test.ts', 'native/tests/2d-poc/object-graph-clone-fixture.js', 'native/tests/2d-poc/run-object-graph-clone.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native generic runtime object-graph clone checkpoint; Node component restoration still executes thin-shell bridge code',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; Native two VMs; ordinary/CCClass graph and actual Node cloning with explicit residuals',
    gates: { eventHandlerCloneNative: true, sharedReferencesAndCycles: true, liveCCClassProperties: true, valueTypeReuse: true,
        sparseArrays: true, typedArrays: true, assetsAndUnknownTypes: true, destroyedReferences: true, suppliedTarget: true,
        getterAndProxyOrder: true, enumerabilityMutation: true, rawExceptionIdentity: true, exceptionStateAndRecovery: true,
        sharedNonReentrantCleanup: true, rootAssetError: true, customRootHook: true, childProjection: true, externalNodeParentFilter: true,
        fallbackSourceParity: true, priorSDKBaseline: true, webUnchanged: true, nativeFormat: true, noNewPublicTypes: true, noNewSmartPointers: true,
        nativeNodeCloneZeroEngine: false, completeCloneAPI: false, actualDebugSDK: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    configurations, engineJS: sdk, web,
    observations: { nativeGraphIntervals: 48, nativeGraphZeroEngine: 46, explicitNodeBridgeIntervals: 2,
        eventHandlerConstructorAndCloneZeroEngine: 24, priorEventHandlerCloneResiduals: 2, currentEventHandlerCloneResiduals: 0,
        otherRegressionZeroEngine: 332, zeroEngineTotal: 402, fallbackGraphEngineIntervalsEach: 24 },
    calibration: { oldPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')), genericCloneEngineIntervals: 2 },
    regression: { ...regression, oldSDK: hash(path.join(directory, 'old-SDK-bindings.json')),
        ...Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Native Node clone component restoration: readComponents/mountComponent/commitComponents and default bridge accessors',
        'Complete Node/Prefab/default engine hook coverage and actual DEBUG/Editor cloning', 'Remaining registry/lexical/math/control APIs and UI components',
        'OS/control pixels, ordinary Release rollback and current-source full Windows cohort', 'Root services, internal export hiding, other platforms/backends and whole-frame gates'],
    limitations: 'Runtime graph copying is implemented in C++, not serialize/deserialize. Shared TS cloning remains for OFF and old players. Native preserves the original shared temporary list and exception/non-reentrant behavior. Proxy enumeration is compared with actual V8 TS execution. The two remaining measured Node clone intervals still run component restoration bridge functions and are not signed off; user constructors and custom hooks are allowed only as actual user code.' }, null, 2) + '\n');
console.log('OBJECT_GRAPH_CLONE_CHECKPOINT_VERIFIED configurations=3 graphZero=46 eventHandlerCloneZero=24 nodeBridgeResiduals=2');
