'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, cacheArg, outputArg] = process.argv.slice(2);
assert.ok(directoryArg && cacheArg && outputArg, 'expected evidence directory, build cache, checkpoint report');
const directory = path.resolve(directoryArg), cacheDirectory = path.resolve(cacheArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const base = 'ea1fb59fd7';
assert.equal(git('diff', '--name-only', base, '--', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json'), '');
const cpp = ['native/cocos/2d/framework/Button.h', 'native/cocos/2d/framework/Button.cpp',
    'native/cocos/2d/framework/Toggle.h', 'native/cocos/2d/framework/Toggle.cpp',
    'native/cocos/2d/framework/ToggleContainer.h', 'native/cocos/2d/framework/ToggleContainer.cpp',
    'native/cocos/2d/framework/UIComponentType.h', 'native/tests/2d-poc/test-button-core.cpp', 'native/tests/2d-poc/test-toggle-core.cpp'];
for (const file of cpp) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(|defineFunction\(|se::Class::create/, file);
}
const logHashes = {}, executables = {};
for (const [target, marker] of Object.entries({ cc2d_toggle_core: 'NATIVE_TOGGLE_CORE_OK noVM=true',
    cc2d_button_core: 'NATIVE_BUTTON_CORE_OK', cc2d_button_input: 'NATIVE_BUTTON_INPUT_OK noVM=true clicks=9' })) {
    const log = path.join(directory, target + '.log'); assert.ok(fs.readFileSync(log, 'utf8').includes(marker), target);
    logHashes[target] = hash(log); executables[target] = hash(path.join(cacheDirectory, target + '.exe'));
}
const parityFile = path.join(directory, 'parity.json'), parity = JSON.parse(fs.readFileSync(parityFile, 'utf8'));
assert.equal(parity.cases, 5);
assert.equal(parity.nativeLog, logHashes.cc2d_toggle_core);
assert.equal(parity.comparator, hash(path.join(__dirname, 'compare-toggle-core.cjs')));
for (const [file, digest] of Object.entries(parity.sources)) assert.equal(hash(file), digest);
assert.deepEqual(parity.actual.map(item => item.name), ['initial', 'switch', 'required', 'silent', 'allow-off']);
const formatFile = path.join(directory, 'format.log'), format = fs.readFileSync(formatFile, 'utf8');
assert.match(format, /clang-format version 12\.0\.1/); assert.match(format, /NATIVE_TOGGLE_FORMAT_OK files=9/);
logHashes.format = hash(formatFile);
const build = path.join(directory, 'build-final.log'); assert.doesNotMatch(fs.readFileSync(build, 'utf8'), /FAILED:|error C\d/);
logHashes.build = hash(build);
const cache = path.join(cacheDirectory, 'CMakeCache.txt'); assert.match(fs.readFileSync(cache, 'utf8'), /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
const sources = [...cpp, 'native/CMakeLists.txt', 'native/tests/2d-poc/native/CMakeLists.txt',
    'native/tests/2d-poc/compare-toggle-core.cjs', 'native/.clang-format', __filename];
const parent = 'docs/acceptance/native-2d-20261129/native-button-input-checkpoint.json';
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-29', batch: 88,
    status: 'Native Toggle dependency and Button live color storage checkpoint; public bindings remain pending',
    allGatesAccepted: false, goalComplete: false, predecessor: base, parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 Release, no-VM native component core and host-stubbed execution of actual TS Toggle algorithms',
    gates: { nativeToggleLifecycle: true, requiredChoice: true, silentChoice: true, markActivation: true,
        groupEnableDisable: true, directChildQueries: true, nativeChildChanges: true, nativeButtonClick: true,
        tsStateAndEventOrder: true, retainedLiveColorStorage: true, buttonCoreRegression: true, buttonInputRegression: true,
        nativeFormat: true, webChanged: false, newSmartPointers: false, newScriptExports: false,
        publicNativeSelection: false, serializedHandlers: false, mixedScriptChildListenerOrder: false,
        actualOSIngress: false, gpuPixelParity: false, currentWindowsCohort: false, fullFrame: false },
    implementation: ['Toggle inherits Native Button; ToggleContainer inherits Component; no NativeComponent type',
        'Native group constraints, check-mark state and event ordering; direct enabled children are queried afresh during callback iteration',
        'Paired raw reference counts protect callback receivers and queried snapshots',
        'Button colors use separately retained backing storage; active tween reads its live target color'],
    parity, evidence: { executables, cache: hash(cache), logs: logHashes, parity: hash(parityFile) },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Direct bindings and metadata-only shells for Button, Toggle and ToggleContainer together',
        'Native dispatch of actual serialized user callbacks and error/reentry parity under a VM',
        'Mixed child-added/removed listener order and late wrapper/input handoff',
        'Current-source ON/OFF Windows configurations, public API parity, OS input, GPU pixels and remaining full-frame gates'],
    limitations: 'No public Native component is selected yet. The TS comparison uses actual component algorithms with host stubs and five state/event samples. C++ child-change callbacks are tested without a VM; their relative order with script node listeners is not signed off. No historical player result is attributed to these new sources.' }, null, 2) + '\n');
console.log('TOGGLE_CORE_CHECKPOINT_VERIFIED cases=5 noVM=true publicBinding=false');
