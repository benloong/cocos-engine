'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '49ed71aa3c', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '351b7329e1d83df9d38bd5276f7366bea9c00468e219acbea3fe1a600ab0095d');
const configurations = {}, queryResults = [], resolverResults = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const reports = {};
    for (const [kind, fixture, runner] of [['queries', 'public-class-queries-fixture.js', 'run-public-class-queries.cjs'],
        ['resolver', 'control-event-resolver-fixture.js', 'run-control-event-resolver.cjs']]) {
        const value = read(kind + '-' + profile); reports[kind] = value;
        assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const queries = reports.queries, resolver = reports.resolver;
    assert.equal(queries.samples[0].observations.length, native ? 43 : 40); assert.equal(queries.records.length, native ? 86 : 40);
    assert.deepEqual(queries.samples[0].policy, native ? ['', 'stable-id', ''] : []);
    assert.equal(resolver.samples[0].observations.length, 23); assert.equal(resolver.records.length, native ? 46 : 23);
    const queryResiduals = queries.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    const resolverResiduals = resolver.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
    assert.equal(queryResiduals.length, native ? 0 : 40); assert.equal(resolverResiduals.length, native ? 2 : 23);
    if (native) {
        for (const record of queries.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
        assert.deepEqual(resolverResiduals.map(record => record.operation), ['static-live-list', 'static-live-list']);
        for (const record of resolver.records.filter(record => record.operation !== 'static-live-list'))
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
        for (const record of resolverResiduals) {
            const names = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName));
            assert.ok(names.includes('EventHandler')); assert.ok(names.every(name => name === 'EventHandler' || name === ''));
        }
    }
    queryResults.push(queries.samples[0].results); resolverResults.push(resolver.samples[0].results);
    configurations[profile] = { player, api, director, queries: hash(path.join(directory, 'queries-' + profile + '.json')),
        resolver: hash(path.join(directory, 'resolver-' + profile + '.json')), queryIntervals: queries.records.length,
        queryEngineIntervals: queryResiduals.length, resolverEngineIntervals: resolverResiduals.length };
}
for (const values of [queryResults, resolverResults]) { assert.deepEqual(values[0], values[1]); assert.deepEqual(values[0], values[2]); }
const regression = {};
for (const [kind, fixture, runner, count] of [['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs', 122],
    ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs', 40], ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs', 38]]) {
    const value = read(kind + '-ON'); assert.equal(value.player, configurations.ON.player); assert.equal(value.engineJS, sdk);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner))); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.records.length, count); assert.equal(value.samples.length, 2);
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
    regression[kind] = hash(path.join(directory, kind + '-ON.json'));
}
const old = read('calibration-old-ON');
assert.equal(old.player, hash(path.join(directory, '../control-event-resolver/signed-ON/native-2d-m6-gpu.exe')));
assert.equal(old.engineJS, sdk); assert.equal(old.log, hash(old.logFile));
const oldResiduals = old.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
assert.equal(oldResiduals.length, 10);
assert.deepEqual(oldResiduals.map(record => record.operation), [...Array(2)].flatMap(() => ['validity-override', 'registry-override', 'registry-before-id', 'name-getter', 'static-live-list']));
const oldSDK = read('old-SDK-bindings'); assert.equal(oldSDK.player, configurations.ON.player);
assert.equal(oldSDK.engineJS, '2fe4b2a4c3de74d05a6719649c64d3f19122e4f231c6c2fba151a02f5de72f18');
assert.equal(oldSDK.records.length, 40); assert.equal(oldSDK.log, hash(oldSDK.logFile));
for (const record of oldSDK.records) assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation);
const allowed = new Set(['cocos/core/utils/index.jsb.ts', 'cocos/core/internal-index.jsb.ts', 'cocos/core/data/object-validity.jsb.ts']);
for (const file of git('diff', base, '--name-only', '--', 'cocos').split(/\r?\n/).filter(Boolean)) assert.ok(allowed.has(file), file);
assert.equal(git('diff', base, '--name-only', '--', 'cocos/core/data/object.ts', 'cocos/core/utils/js.ts', 'cocos/core/utils/js-typed.ts', 'cocos/core/internal-index.ts', 'exports', 'pal', 'editor'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const override = config.moduleOverrides.find(entry => entry.overrides['cocos/core/internal-index.ts']);
assert.equal(override.test, 'context.buildTimeConstants.NATIVE'); assert.equal(override.overrides['cocos/core/internal-index.ts'], 'cocos/core/internal-index.jsb.ts');
const cpp = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const added = git('diff', base, '--unified=0', '--', cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(added, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+38 passed, 38 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8'); assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /PUBLIC_QUERIES_FORMAT_OK files=1/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const parent = 'docs/acceptance/native-2d-20261129/native-control-event-resolver-checkpoint.json';
const sources = [cpp, 'cc.config.json', ...allowed, 'tests/core/math/native-math-exports.test.ts',
    'native/tests/2d-poc/public-class-queries-fixture.js', 'native/tests/2d-poc/run-public-class-queries.cjs', __filename];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native public class query and validity checkpoint; EventHandler constructor remains an explicit engine-script residual',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; Native two VMs; public function properties/construct behavior compared with actual TS fallback',
    gates: { publicClassQueriesNative: true, publicValidityNative: true, strictValidity: true, classQueryGetterOrder: true,
        callableProxy: true, constructorChain: true, regexFallback: true, rawExceptionIdentity: true, functionDescriptors: true,
        functionSignature: true, functionConstructibility: true, publicLegacyIdentity: true, syntheticTempIdPolicy: true,
        priorSDKBaseline: true, publicExportParity: true, webUnchanged: true, nativeFormat: true, noNewPublicTypes: true, noNewSmartPointers: true,
        eventHandlerConstructorNative: false, allResolverIntervalsNative: false, completeRegistryAPI: false, actualDebugSDK: false,
        ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    configurations, engineJS: sdk, web,
    observations: { nativeQueryIntervals: 86, nativeQueryZeroEngine: 86, nativeResolverIntervals: 46, nativeResolverZeroEngine: 44,
        explicitConstructorResiduals: 2, priorResolverResiduals: 10, regressionZeroEngine: 200, zeroEngineTotal: 330,
        fallbackQueryEngineIntervalsEach: 40, fallbackResolverEngineIntervalsEach: 23, syntheticPolicyCasesPerVM: 3 },
    calibration: { oldPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')), engineIntervals: 10 },
    regression: { ...regression, oldSDK: hash(path.join(directory, 'old-SDK-bindings.json')),
        ...Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Native EventHandler public construction inside list callbacks', 'Remaining registry writers/aliases and internal lexical function references',
        'Actual DEBUG/Editor configurations and other Color/math/control APIs', 'OS/control pixels, ordinary Release rollback and current-source full Windows cohort',
        'Remaining UI/Root services, internal export hiding, other platforms/backends and whole-frame gates'],
    limitations: 'C++ apply/construct proxies preserve the original function objects\' descriptors and public prototypes while replacing execution. Shared utility/object implementations remain for fallback and direct internal lexical references. The temporary-id filter is verified with a binding-private forced policy, not an actual DEBUG SDK. The remaining two EventHandler constructor intervals are not waived.' }, null, 2) + '\n');
console.log('PUBLIC_QUERIES_CHECKPOINT_VERIFIED configurations=3 queryZero=86 resolverZero=44 constructorResiduals=2');
