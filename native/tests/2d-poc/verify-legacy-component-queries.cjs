'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = '6e5363fb46', sdk = hash(path.join(directory, 'engine/cc.js'));
assert.equal(sdk, 'e33d9a340aa80b9672062b483d473850db3ba613876fe52f52b53f1419e7ec97');
const configurations = {}, states = [], destruction = [], childResults = [];
for (const [profile, snapshot, api, director, native] of [
    ['ON', 'signed-ON', 'ON', 'ON', true], ['OFF', 'signed-OFF', 'OFF', 'OFF', false], ['components-only', 'components-only', 'ON', 'OFF', false],
]) {
    const executable = path.join(directory, snapshot, 'native-2d-m6-gpu.exe'), player = hash(executable);
    const cache = fs.readFileSync(path.join(directory, snapshot, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', api], ['CC_NATIVE_DIRECTOR', director], ['CMAKE_BUILD_TYPE', 'Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
    const reports = {};
    for (const [kind, fixture, runner] of [['pointer', 'button-pointer-fixture.js', 'run-button-pointer.cjs'],
        ['children', 'toggle-child-events-fixture.js', 'run-toggle-child-events.cjs'], ['bindings', 'button-bindings-fixture.js', 'run-button-bindings.cjs']]) {
        const name = kind + '-' + profile, value = read(name); reports[kind] = value;
        assert.equal(value.player, player); assert.equal(value.engineJS, sdk); assert.equal(value.log, hash(value.logFile));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
        assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.samples[0].native, native);
        if (native) assert.deepEqual({ ...value.samples[0], restarted: true }, value.samples[1]);
    }
    const pointer = reports.pointer, child = reports.children, binding = reports.bindings, sample = pointer.samples[0];
    assert.deepEqual(sample.teardown, { threw: false }); assert.equal(sample.operations.length, 19);
    assert.deepEqual(sample.destruction, [true, false].map(spriteFirst => ({ spriteFirst, callbacks: ['disable', 'destroy'] })));
    assert.deepEqual(sample.queries, native ? [] : profile === 'OFF' ? ['first', 'all', 'sealed', 'raw-push', 'raw-flags'] : ['first', 'all', 'raw-push', 'raw-flags']);
    assert.equal(pointer.records.length, native ? 38 : 0); assert.equal(child.records.length, native ? 14 : 7);
    assert.equal(binding.records.length, native ? 40 : 20);
    if (native) {
        for (const record of [...pointer.records, ...child.records])
            assert.ok(record.scripts.every(script => script.url === 'main.js'), record.operation + ' ran engine code');
        for (const [index, operation] of sample.operations.entries())
            if (!['mixed-end', 'disabled-end', 'reenabled-end', 'static-override-end'].includes(operation)) assert.equal(sample.counts[index], 0, operation);
        const residuals = binding.records.filter(record => record.scripts.some(script => script.url === 'src/cocos-js/cc.js'));
        assert.equal(residuals.length, 2);
        for (const record of residuals) assert.equal(record.operation, 'color-write');
    }
    states.push(sample.states); destruction.push(sample.destruction); childResults.push(child.samples[0].results);
    configurations[profile] = { player, api, director, reports: Object.fromEntries(['pointer', 'children', 'bindings'].map(kind => [kind, hash(path.join(directory, kind + '-' + profile + '.json'))])) };
}
for (const values of [states, destruction, childResults]) { assert.deepEqual(values[0], values[1]); assert.deepEqual(values[0], values[2]); }
const calibration = fs.readFileSync(path.join(directory, 'calibration-old-OFF.log'), 'utf8');
assert.match(calibration, /BUTTON_POINTER_FAILED Error: Sprite-first node teardown failed/);
assert.doesNotMatch(calibration, /ETIMEDOUT/);
const web = hash(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'));
assert.equal(web, '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(git('diff', base, '--name-only', '--', 'cocos'), 'cocos/scene-graph/node.jsb.ts');
const files = ['native/CMakeLists.txt', 'native/cocos/bindings/manual/NativeLegacyNodeQueries.cpp', 'native/cocos/bindings/manual/NativeLegacyNodeQueries.h',
    'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'cocos/scene-graph/node.jsb.ts',
    'native/tests/2d-poc/button-pointer-fixture.js', 'native/tests/2d-poc/run-button-pointer.cjs', __filename];
for (const file of files.filter(file => /\.(cpp|h)$/.test(file))) {
    const added = git('diff', base, '--unified=0', '--', file).split(/\r?\n/).filter(line => /^\+[^+]/.test(line)).join('\n');
    const text = file.includes('NativeLegacyNodeQueries') ? fs.readFileSync(file, 'utf8') : added;
    assert.doesNotMatch(text, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/, file);
}
assert.equal(fs.readFileSync(path.join(directory, 'tsc.log'), 'utf8'), '');
assert.match(fs.readFileSync(path.join(directory, 'jest.log'), 'utf8'), /Tests:\s+10 passed, 10 total/);
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /clang-format version 12\.0\.1/);
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /LEGACY_COMPONENT_QUERY_FORMAT_OK files=4/);
const widgets = read('widgets'), camera = read('camera-canvas');
assert.equal(widgets.player, configurations.ON.player); assert.equal(widgets.engineJS, sdk);
assert.equal(widgets.vmRuns, 2); assert.equal(widgets.numericCases, 1152);
assert.equal(camera.player, configurations.ON.player); assert.equal(camera.engineJS, sdk); assert.equal(camera.cameraCanvas.length, 2); assert.equal(camera.composite.length, 2);
const parent = 'docs/acceptance/native-2d-20261129/native-toggle-child-pointer-checkpoint.json';
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native-only fallback query and ordered component destruction checkpoint; complete frame gates remain open',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 instrumented Release ON/OFF/components-only, ON two VM runs; synthetic packets through actual native pointer dispatcher',
    gates: { fallbackSpriteFirstTeardown: true, bothComponentOrders: true, liveQueryDuringDestruction: true, callbackOrder: true,
        liveQueryOrder: true, sealedQuery: true, rawQueryException: true, noNewPublicTypes: true, noNewSmartPointers: true,
        nativeFormat: true, webUnchanged: true, nativeChildPointerZeroEngine: true,
        fullPublicAPI: false, colorConstructorNative: false, actualOSIngress: false, ordinaryReleaseRollback: false, fullWindowsCohort: false, fullFrame: false },
    configurations, engineJS: sdk, web, pointerStates: states[0], destruction: destruction[0],
    observations: { nativeChildIntervals: 14, nativePointerIntervals: 38, publicBindingIntervals: 80, nativeBindingColorConstructorResiduals: 2 },
    calibration: { oldOFFPlayer: hash(path.join(directory, '../toggle-child-events/signed-OFF/native-2d-m6-gpu.exe')),
        oldOFFRunnerLog: hash(path.join(directory, 'calibration-old-OFF.log')), result: 'Prior OFF executable fails Sprite-first teardown with this SDK and fixture' },
    regression: Object.fromEntries(['widgets.json', 'camera-canvas.json', 'tsc.log', 'jest.log', 'format.log', 'web-build.log'].map(file => [file, hash(path.join(directory, file))])),
    sourceHashes: Object.fromEntries(files.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Complete serialized resolver/getter overrides, public control APIs and native Color construction',
        'Real OS input and control GPU pixels; ordinary Release rollback and current-source full Windows cohort',
        'Remaining UI, Root services, internal export hiding, other platforms/backends and whole-frame gates'],
    limitations: 'Only the native fallback first/all component query kernels are replaced; metadata stays in node.jsb.ts. C++ skips DESTROYED matches without reordering lifecycle callbacks. OFF input still executes its reference TS route. Destruction assertions and user hooks are behavioral checks, not proof of zero engine execution for complete destruction.' }, null, 2) + '\n');
console.log('LEGACY_COMPONENT_QUERY_CHECKPOINT_VERIFIED configurations=3 nativeZero=52 fallbackTeardown=true');
