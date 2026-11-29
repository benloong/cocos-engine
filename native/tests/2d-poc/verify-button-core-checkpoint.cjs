'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const cpp = ['native/cocos/2d/framework/Button.h', 'native/cocos/2d/framework/Button.cpp',
    'native/cocos/2d/framework/UIComponentType.h', 'native/cocos/2d/framework/UIRenderer.h',
    'native/cocos/2d/components/Sprite.h', 'native/cocos/2d/components/Label.h', 'native/cocos/2d/components/Graphics.h',
    'native/cocos/core/event/RuntimeEventTarget.h', 'native/cocos/core/event/RuntimeEventTarget.cpp',
    'native/cocos/bindings/manual/jsb_node_events.cpp', 'native/tests/2d-poc/test-button-core.cpp'];
const files = [...cpp, 'native/CMakeLists.txt', 'native/tests/2d-poc/native/CMakeLists.txt', __filename, 'native/.clang-format'];
assert.equal(git('diff', '--name-only', '0055951f31', '--', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json'), '');
for (const file of cpp) {
    const source = fs.readFileSync(file, 'utf8');
    if (file.includes('Button.') || file.endsWith('test-button-core.cpp')) {
        assert.doesNotMatch(source, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/, file);
    }
}
const logs = {}, executables = {};
const cache = path.join(directory, 'CMakeCache.txt');
assert.match(fs.readFileSync(cache, 'utf8'), /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
for (const [target, marker] of [['cc2d_button_core', 'NATIVE_BUTTON_CORE_OK'], ['cc2d_runtime_events', 'NATIVE_RUNTIME_EVENTS_OK'],
    ['cc2d_widget_core', 'WIDGET_CORE_OK'], ['cc2d_root_object_pools', 'NATIVE_ROOT_OBJECT_POOLS_OK']]) {
    const log = path.join(directory, target + '.log'); assert.ok(fs.readFileSync(log, 'utf8').includes(marker), target);
    logs[target] = hash(log); executables[target] = hash(path.join(directory, target + '.exe'));
}
const format = path.join(directory, 'format.log');
assert.match(fs.readFileSync(format, 'utf8'), /clang-format version 12\.0\.1/);
assert.match(fs.readFileSync(format, 'utf8'), /NATIVE_BUTTON_FORMAT_OK files=11/); logs.format = hash(format);
const build = path.join(directory, 'build-formatted.log');
assert.doesNotMatch(fs.readFileSync(build, 'utf8'), /FAILED:|error C\d/); logs.build = hash(build);
const parent = 'docs/acceptance/native-2d-20261129/native-pool-runtime-matrix-checkpoint.json';
const report = { date: '2026-11-29', batch: 88, status: 'Native Button core foundation; public native selection remains pending',
    allGatesAccepted: false, goalComplete: false, predecessor: '0055951f31', parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 Release; C++ Component object, native lifecycle/update, node event response, transitions and raw-reference cleanup without an initialized VM',
    gates: { nativeButtonObject: true, noVMCore: true, componentScheduler: true, colorSpriteScale: true,
        clampedColorRounding: true, enableDisable: true, nativeClickOrder: true, targetAndFrameCleanup: true,
        cppExceptionCleanup: true, nativeFormat: true, webChanged: false, newSmartPointers: false,
        nativeSerialization: false, publicNativeSelection: false, platformPointerRegistration: false,
        jsbShell: false, scriptClickArguments: false, serializedHandlers: false, gpuPixelParity: false,
        currentWindowsCohort: false, xrRuntimeVerified: false, fullFrame: false },
    implementation: ['Button directly inherits Component; Node ownership and native activation/update scheduling are reused',
        'Native state, target links, four retained frames and transition interpolation',
        'UIRenderer color mutation dispatches virtually to renderer implementations',
        'Native click handler registry precedes node click listeners; original events remain borrowed for synchronous delivery',
        'NodeEvent can be carried as a native argument; JS adaptation is deferred until a listener is selected',
        'RuntimeEventTarget releases listener references and restores nesting depth when C++ callbacks throw'],
    coreEvidence: { executables, cache: hash(cache), logs },
    sourceHashes: Object.fromEntries(files.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Shared platform pointer registration and script/native processor coexistence',
        'Public Button direct binding, thin metadata shell and native-only export selection',
        'Serialized clickEvents to actual ScriptComponent callbacks; native event argument identity/errors under a VM',
        'Full TS/native API and rendering parity, target type-query behavior and transform/event edge cases',
        'Remaining nondeprecated UI components, Root services/pipeline authority, internal hiding and platform/full-frame gates'],
    limitations: 'No shipping JSB export selects Button yet. Core tests dispatch node events directly and validate native Sprite targets; platform hit testing, GPU output, VM callbacks, XR and full public API compatibility are not signed off. Earlier 177/50 configuration evidence belongs to its pinned earlier Native source and is not reused as proof for this changed source.',
};
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('BUTTON_CORE_CHECKPOINT_VERIFIED noVM=true fullFrame=false');
