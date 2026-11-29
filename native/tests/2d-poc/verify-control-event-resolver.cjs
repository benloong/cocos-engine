'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '63569f4169', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '2fe4b2a4c3de74d05a6719649c64d3f19122e4f231c6c2fba151a02f5de72f18');
const configurations = {}, outcomes = [], residualOperations = ['validity-override', 'registry-override', 'registry-before-id', 'name-getter', 'static-live-list'];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const value = read('resolver-' + profile);
    assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.fixture, hash(path.join(__dirname, 'control-event-resolver-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-control-event-resolver.cjs')));
    assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
    if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    assert.equal(value.samples[0].observations.length, 23); assert.equal(value.records.length, native ? 46 : 23);
    const residuals = value.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    assert.equal(residuals.length, native ? 10 : 23);
    if (native) {
        assert.deepEqual(residuals.map(record => record.operation), [...residualOperations, ...residualOperations]);
        for (const record of value.records.filter(record => !residualOperations.includes(record.operation)))
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation + ' ran engine code');
    }
    outcomes.push(value.samples[0].results);
    configurations[profile] = { player, api, director, resolverReport: hash(path.join(directory, 'resolver-' + profile + '.json')), intervals: value.records.length, engineIntervals: residuals.length };
}
assert.deepEqual(outcomes[0], outcomes[1]); assert.deepEqual(outcomes[0], outcomes[2]);
const regression = {};
for (const [kind, fixture, runner, count] of [['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122],
    ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40], ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = read(kind + '-ON'); assert.equal(value.player, configurations.ON.player); assert.equal(value.engineJS, sdk);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner))); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.records.length, count); assert.equal(value.samples.length, 2);
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, '0b77552d19e4b0b07f0dcc81559f032388a13de99ee81f3cb22309b850bdf4dd');
assert.equal(oldSDK.records.length, 40); assert.equal(oldSDK.log, hash(oldSDK.logFile));
for (const record of oldSDK.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
const calibration = fs.readFileSync(path.join(directory, 'calibration-old-ON.log'), 'utf8');
assert.match(calibration, /CONTROL_RESOLVER_FAILED Error: generator override bypassed/); assert.doesNotMatch(calibration, /ETIMEDOUT/);
assert.equal(git('diff', base, '--name-only', '--', 'cocos'), 'cocos/ui/button.jsb.ts');
assert.equal(git('diff', base, '--name-only', '--', 'cc.config.json', 'exports', 'pal', 'editor'), '');
const cpp = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const additions = git('diff', base, '--unified=0', '--', cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+37 passed, 37 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /CONTROL_RESOLVER_FORMAT_OK files=1/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const parent = 'docs/acceptance/native-2d-20261129/native-color-constructor-checkpoint.json';
const sources = [cpp, 'cocos/ui/button.jsb.ts', 'native/tests/2d-poc/control-event-resolver-fixture.js', 'native/tests/2d-poc/run-control-event-resolver.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native EventHandler dynamic resolver semantics checkpoint; public utility and constructor script residuals remain explicit',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; ON two VMs, actual Button dispatch, unchanged Web and prior-SDK baseline',
    gates: { dynamicGenerator: true, nameIdOverrides: true, privateAccessorOrder: true, dynamicValidity: true, dynamicRegistry: true,
        getterOrdering: true, customDataReadCount: true, handlerApplyOverride: true, rawExceptionIdentity: true, staticListMutation: true,
        instanceNameRecursion: true, callableProxyClassId: true, actualButtonDispatch: true, priorSDKBaseline: true,
        webUnchanged: true, nativeFormat: true, noNewPublicTypes: true, noNewSmartPointers: true,
        allResolverIntervalsNative: false, publicRegistryUtilitiesNative: false, publicValidityNative: false, eventHandlerConstructorNative: false,
        completeControlAPI: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    configurations, engineJS: sdk, web,
    observations: { nativeResolverIntervals: 46, nativeResolverZeroEngine: 36, explicitEngineResiduals: 10, residualOperations,
        regressionZeroEngineIntervals: 200, zeroEngineTotal: 236, fallbackEngineIntervalsEach: 23 },
    calibration: { oldPlayer: hash(path.join(directory, '../color-constructor/signed-ON/native-2d-m6-gpu.exe')), runnerLog: hash(path.join(directory, 'calibration-old-ON.log')), result: 'Prior ON executable bypasses the overridden generator with the same new SDK' },
    regression: { ...regression, oldSDK: hash(path.join(directory, 'old-SDK-bindings.json')),
        ...Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Native public isValid and class query utilities invoked explicitly by user overrides', 'Native public EventHandler construction inside list callbacks',
        'Remaining control APIs, Color/math methods and lexical constructors', 'Real OS/control pixels, ordinary Release rollback and current-source full Windows cohort',
        'Remaining UI/Root services, internal export hiding, other platforms/backends and whole-frame gates'],
    limitations: 'Default resolver helpers execute in C++, while user overrides can still call original public engine utilities; the resulting ten script intervals are failures of the complete zero-engine gate, not user-code exemptions. EventHandler construction inside one measured callback is retained and reported. Prior SDK metadata keeps its previous resolver path; its ordinary binding baseline passes, but new override semantics require the matching thin-shell identities.' }, null, 2) + '\n');
console.log('CONTROL_RESOLVER_CHECKPOINT_VERIFIED configurations=3 resolverZero=36 explicitResiduals=10 regressionZero=200');
