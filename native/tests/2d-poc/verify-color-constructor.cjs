'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'e5ea6580e1', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, '0b77552d19e4b0b07f0dcc81559f032388a13de99ee81f3cb22309b850bdf4dd');
const configurations = {}, outcomes = [], bindingResults = [], pointerStates = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const player = hash(path.join(directory, snapshot, 'native-2d-m6-gpu.exe'));
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const reports = {};
    for (const [kind, fixture, runner] of [['color', 'color-constructor-fixture.js', 'run-color-constructor.cjs'],
        ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs'], ['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs']]) {
        const name = kind + '-' + profile, value = read(name); reports[kind] = value;
        assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const color = reports.color, binding = reports.bindings, pointer = reports.pointer;
    assert.equal(color.samples[0].observations.length, 61); assert.equal(color.records.length, native ? 122 : 61);
    assert.equal(binding.records.length, native ? 40 : 20); assert.equal(pointer.samples[0].operations.length, 19);
    assert.equal(pointer.records.length, native ? 38 : 0); assert.deepEqual(pointer.samples[0].teardown, { threw: false });
    if (native) {
        for (const record of [...color.records, ...binding.records, ...pointer.records])
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation + ' ran engine code');
        for (const [index, operation] of pointer.samples[0].operations.entries())
            if (!['mixed-end', 'disabled-end', 'reenabled-end', 'static-override-end'].includes(operation)) assert.equal(pointer.samples[0].counts[index], 0, operation);
    } else assert.equal(color.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js')).length, 60);
    outcomes.push(color.samples[0].results); bindingResults.push(binding.samples[0].colors); pointerStates.push(pointer.samples[0].states);
    configurations[profile] = { player, api, director, reports: Object.fromEntries(['color', 'bindings', 'pointer'].map(kind => [kind, hash(path.join(directory, kind + '-' + profile + '.json'))])) };
}
for (const values of [outcomes, bindingResults, pointerStates]) { assert.deepEqual(values[0], values[1]); assert.deepEqual(values[0], values[2]); }
const old = read('calibration-old-ON');
assert.equal(old.player, hash(path.join(directory, '../legacy-component-queries/signed-ON/native-2d-m6-gpu.exe')));
assert.equal(old.engineJS, sdk); assert.equal(old.log, hash(old.logFile));
const residuals = old.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
assert.equal(residuals.length, 2);
for (const record of residuals) {
    assert.equal(record.operation, 'color-write');
    assert.deepEqual(record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions.map(fn => fn.functionName)), ['ValueType', 'Color']);
}
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(git('diff', base, '--name-only', '--', 'cocos/core/math/color.ts', 'cocos/core/math/index.ts', 'cocos/core/value-types/value-type.ts'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const override = config.moduleOverrides.find(entry => entry.overrides['cocos/core/math/index.ts']);
assert.equal(override.test, 'context.buildTimeConstants.NATIVE'); assert.equal(override.overrides['cocos/core/math/index.ts'], 'cocos/core/math/index.jsb.ts');
const cpp = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const additions = git('diff', base, '--unified=0', '--', cpp).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+36 passed, 36 total/);
assert.match(fs.readFileSync(path.join(directory, 'export-test.log'), 'utf8'), /Tests:\s+1 passed, 1 total/);
const format = fs.readFileSync(path.join(directory, 'format.log'), 'utf8');
assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /COLOR_CONSTRUCTOR_FORMAT_OK files=1/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk); assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const sources = [cpp, 'cc.config.json', 'cocos/core/math/index.jsb.ts', 'cocos/core/math/color.jsb.ts', 'tests/core/math/native-math-exports.test.ts',
    'native/tests/2d-poc/color-constructor-fixture.js', 'native/tests/2d-poc/run-color-constructor.cjs', __filename];
const parent = 'docs/acceptance/native-2d-20261129/native-legacy-component-query-checkpoint.json';
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native public Color constructor, factory and HEX checkpoint; remaining math/control/frame gates are open',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only; ON two VM runs, public math export parity and unchanged actual Web package',
    gates: { publicColorConstructorNative: true, colorFactoryNative: true, colorHEXNative: true, overloadParity: true,
        liveNewTarget: true, temporarySuper: true, strictFieldWrite: true, userOverrides: true, rawExceptionIdentity: true,
        repeatedDataGetter: true, classRegistryIdentity: true, publicExportParity: true, webUnchanged: true, nativeFormat: true,
        noNewPublicImplementationTypes: true, noNewSmartPointers: true, bindingColorConstructorResidualRemoved: true,
        completeMathAPI: false, completeControlAPI: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, actualOSIngress: false, fullFrame: false },
    configurations, engineJS: sdk, web,
    observations: { nativeColorIntervals: 122, nativePublicControlIntervals: 40, nativePointerIntervals: 38, nativeZeroEngineTotal: 200,
        fallbackColorIntervalsEach: 61, fallbackEngineIntervalsEach: 60, oldColorConstructorResiduals: 2, currentColorConstructorResiduals: 0 },
    calibration: { oldPlayer: old.player, sameNewSDK: true, report: hash(path.join(directory, 'calibration-old-ON.json')), residualFunctions: ['ValueType', 'Color'] },
    regression: Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'export-test.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])),
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Other Color/math methods and remaining engine lexical constructors', 'Complete serialized event resolver/getter overrides and control APIs',
        'Real OS input/control pixels, ordinary Release rollback and current-source full Windows cohort',
        'Remaining UI/Root services, internal export hiding, other platforms/backends and final whole-frame gates'],
    limitations: 'Native math barrel selects the public Color proxy and color factory. Shared Color and ValueType source files are unchanged; direct internal imports retain their original lexical constructor. C++ preserves the shared prototype/metadata and handles observed native component value allocation. This checkpoint does not claim complete math migration or whole-frame zero-engine execution.' }, null, 2) + '\n');
console.log('COLOR_CONSTRUCTOR_CHECKPOINT_VERIFIED configurations=3 nativeZero=200 constructorResiduals=0');
