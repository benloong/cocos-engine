'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'f2212f6ee3', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '31bc7e1d617daaea01ecb50c35eb2239fb286608e03bc570d73d0a5d6b29a498');
const configurations = {}, outcomes = [], resolverOutcomes = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const reports = {};
    for (const [kind, fixture, runner] of [['constructor', 'event-handler-constructor-fixture.js', 'run-event-handler-constructor.cjs'],
        ['resolver', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs']]) {
        const value = read(kind + '-' + profile); reports[kind] = value;
        assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const ctor = reports.constructor, resolver = reports.resolver;
    assert.equal(ctor.samples[0].observations.length, 12); assert.equal(ctor.records.length, native ? 24 : 12); assert.equal(ctor.samples[0].collected, true);
    assert.equal(resolver.samples[0].observations.length, 23); assert.equal(resolver.records.length, native ? 46 : 23);
    const residuals = ctor.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    assert.equal(residuals.length, native ? 2 : 11);
    if (native) {
        assert.deepEqual(residuals.map(record => record.operation), ['instantiate', 'instantiate']);
        for (const record of residuals) {
            const names = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName));
            assert.ok(names.includes('doInstantiate')); assert.ok(names.includes('enumerateCCClass')); assert.ok(!names.includes('EventHandler'));
        }
        for (const record of [...ctor.records.filter(record => record.operation !== 'instantiate'), ...resolver.records])
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    } else assert.equal(resolver.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js')).length, 23);
    outcomes.push(ctor.samples[0].results); resolverOutcomes.push(resolver.samples[0].results);
    configurations[profile] = { player, api, director, constructor: hash(path.join(directory, 'constructor-' + profile + '.json')),
        resolver: hash(path.join(directory, 'resolver-' + profile + '.json')), constructorEngineIntervals: residuals.length };
}
for (const values of [outcomes, resolverOutcomes]) { assert.deepEqual(values[0], values[1]); assert.deepEqual(values[0], values[2]); }
const regression = {};
for (const [kind, fixture, runner, count] of [['queries', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs', 86],
    ['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122], ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40],
    ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = read(kind + '-ON'); assert.equal(value.player, configurations.ON.player); assert.equal(value.engineJS, sdk);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner))); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.records.length, count); assert.equal(value.samples.length, 2);
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
const old = read('calibration-old-ON'); assert.equal(old.player, hash(path.join(directory, '../public-class-queries/signed-ON/native-2d-m6-gpu.exe')));
assert.equal(old.engineJS, sdk); assert.equal(old.log, hash(old.logFile));
const oldResiduals = old.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
assert.equal(oldResiduals.length, 2); assert.deepEqual(oldResiduals.map(record => record.operation), ['static-live-list', 'static-live-list']);
for (const record of oldResiduals) assert.ok(record.scripts.some(script => script.functions.some(fn => fn.functionName === 'EventHandler')));
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, '351b7329e1d83df9d38bd5276f7366bea9c00468e219acbea3fe1a600ab0095d');
assert.equal(oldSDK.records.length, 40); assert.equal(oldSDK.log, hash(oldSDK.logFile));
for (const record of oldSDK.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
assert.equal(hash('cocos/scene-graph/component-event-handler.ts'), hash('cocos/scene-graph/component-event-handler.legacy.ts'));
assert.equal(git('diff', base, '--name-only', '--', 'cocos/scene-graph/component-event-handler.ts', 'exports', 'pal', 'editor'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), override = config.moduleOverrides.find(entry => entry.overrides['cocos/scene-graph/component-event-handler.ts']);
assert.equal(override.test, 'context.buildTimeConstants.NATIVE'); assert.equal(override.overrides['cocos/scene-graph/component-event-handler.ts'], 'cocos/scene-graph/component-event-handler.jsb.ts');
const cpp = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const added = git('diff', base, '--unified=0', '--', cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(added, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+39 passed, 39 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /EVENT_HANDLER_CTOR_FORMAT_OK files=1/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const parent = 'docs/acceptance/native-2d-20261129/native-public-class-query-checkpoint.json';
const sources = [cpp, 'cc.config.json', 'cocos/scene-graph/component-event-handler.jsb.ts', 'cocos/scene-graph/component-event-handler.legacy.ts',
    'tests/scene-graph/native-event-handler-source.test.ts', 'native/tests/2d-poc/event-handler-constructor-fixture.js', 'native/tests/2d-poc/run-event-handler-constructor.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native EventHandler construction and complete measured resolver checkpoint; newly measured general CCClass instantiation remains in TS',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only, Native two VMs; matching public/static/imported type and serialization identity',
    gates: { eventHandlerConstructorNative: true, measuredResolverNative: true, defaultFieldOrder: true, inheritedSetters: true,
        derivedNewTarget: true, reflectNewTarget: true, baseClassParentSemantics: true, rawExceptionIdentity: true,
        readonlyPartialInitialization: true, staticInstanceofIdentity: true, serializationInterop: true, collectedInstances: true,
        fallbackSourceParity: true, priorSDKBaseline: true, webUnchanged: true, nativeFormat: true, noNewPublicTypes: true, noNewSmartPointers: true,
        generalCCClassCloneNative: false, allMeasuredIntervalsNative: false, completeControlAPI: false,
        ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    configurations, engineJS: sdk, web,
    observations: { constructorAndCloneIntervals: 24, nativeConstructorIntervals: 22, resolverZeroEngine: 46,
        priorConstructorResiduals: 2, currentConstructorResiduals: 0, newlyMeasuredGeneralCloneResiduals: 2,
        otherRegressionZeroEngine: 286, zeroEngineTotal: 354, fallbackConstructorEngineIntervalsEach: 11 },
    calibration: { oldPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')), constructorEngineIntervals: 2 },
    regression: { ...regression, oldSDK: hash(path.join(directory, 'old-SDK-bindings.json')),
        ...Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['General runtime CCClass object-graph cloning: doInstantiate/enumerateCCClass/enumerateObject and dependent classification/postprocessing helpers',
        'Remaining registry writes/aliases, lexical references, math/control APIs and UI components', 'OS/control pixels, ordinary Release rollback and current-source full Windows cohort',
        'Root services, internal export hiding, actual DEBUG/other platforms/backends and whole-frame gates'],
    limitations: 'All Native imports select the same EventHandler thin-shell constructor; the byte-identical legacy declaration supplies metadata and OFF/old-player fallback. Serialization remains in TS and its interop assertions are outside constructor intervals. cc.instantiate is deliberately measured separately and still executes generic TS cloning; no EventHandler-specific clone shortcut is added and that failure is not waived.' }, null, 2) + '\n');
console.log('EVENT_HANDLER_CTOR_CHECKPOINT_VERIFIED configurations=3 resolverZero=46 constructorZero=22 generalCloneResiduals=2');
