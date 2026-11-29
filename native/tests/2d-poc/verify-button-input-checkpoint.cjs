'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sources = ['native/cocos/2d/framework/Button.cpp', 'native/cocos/core/input/PointerEventDispatcher.h',
    'native/cocos/core/input/PointerEventDispatcher.cpp', 'native/cocos/bindings/manual/jsb_pointer_dispatcher.cpp',
    'native/tests/2d-poc/test-button-input.cpp', 'native/tests/2d-poc/native/CMakeLists.txt', __filename, 'native/.clang-format'];
assert.equal(git('diff', '--name-only', 'fe28461125', '--', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json'), '');
for (const file of sources.filter(file => /\.(cpp|h)$/.test(file))) {
    const additions = git('diff', '--unified=0', 'fe28461125', '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
    assert.doesNotMatch(additions, /unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(|defineFunction\(|se::Class::create/, file);
}
const targets = { cc2d_button_input: 'NATIVE_BUTTON_INPUT_OK noVM=true clicks=9', cc2d_button_core: 'NATIVE_BUTTON_CORE_OK',
    cc2d_pointer_dispatcher: 'NATIVE_POINTER_DISPATCHER_OK', cc2d_node_pointer: 'NATIVE_NODE_POINTER_OK noVM=true', cc2d_runtime_events: 'NATIVE_RUNTIME_EVENTS_OK' };
const logs = {}, executables = {};
for (const [target, marker] of Object.entries(targets)) {
    const file = path.join(directory, target + '.log'); assert.ok(fs.readFileSync(file, 'utf8').includes(marker), target);
    logs[target] = hash(file); executables[target] = hash(path.join(directory, target + '.exe'));
}
const format = path.join(directory, 'format.log'); assert.match(fs.readFileSync(format, 'utf8'), /clang-format version 12\.0\.1/);
assert.match(fs.readFileSync(format, 'utf8'), /NATIVE_BUTTON_INPUT_FORMAT_OK files=5/); logs.format = hash(format);
const build = path.join(directory, 'build-final.log'); assert.doesNotMatch(fs.readFileSync(build, 'utf8'), /FAILED:|error C\d/); logs.build = hash(build);
const cache = path.join(directory, 'CMakeCache.txt'); assert.match(fs.readFileSync(cache, 'utf8'), /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
const parent = 'docs/acceptance/native-2d-20261129/native-button-core-checkpoint.json';
const report = { date: '2026-11-29', batch: 88, status: 'Native Button shared pointer registration checkpoint; full binding remains pending',
    allGatesAccepted: false, goalComplete: false, predecessor: 'fe28461125', parent: { file: parent, sha256: hash(parent) },
    scope: 'Windows MSVC x64 Release; no-VM native node routes, real camera hit testing and synthetic native platform packet queues',
    gates: { nativeNodeRegistration: true, singleNodeRoute: true, nativeFirstAndForeignFirst: true, inDispatchTakeover: true,
        pendingAddRemove: true, sharedTouchClaims: true, cancellation: true, pauseResume: true, hover: true,
        nativePacketQueues: true, nativeLifetimeReferences: true, independentHandlersPreserved: true, customServiceLifecycle: true,
        nativeFormat: true, webChanged: false, newSmartPointers: false, newScriptExports: false,
        actualOSIngress: false, jsbProcessorHandoff: false, publicNativeSelection: false, serializedHandlers: false,
        gpuPixelParity: false, currentWindowsCohort: false, fullFrame: false },
    implementation: ['Native controls retain/release one node fallback route; adapted node processors take over without duplicate node delivery',
        'Touch and hover state stay on NodeEventProcessor across route changes',
        'Independent native handlers retain their existing separate registrations',
        'Button reuses the node input service and releases its registration on disable/detach',
        'ScriptProcessor acceptance includes native node listeners; actual VM handoff remains unverified'],
    coreEvidence: { executables, cache: hash(cache), logs },
    sourceHashes: Object.fromEntries(sources.map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)])),
    pending: ['Public Button direct binding and metadata-only native shell', 'Actual JSB processor registration and late wrapper/state adoption under a VM',
        'Serialized handlers and original-event identity/errors in ScriptComponent callbacks', 'Disable/destroy reentry parity under a VM and actual OS frontend',
        'TS/native API, GPU pixels, full current-source configurations and remaining full-frame/platform gates'],
    limitations: 'The foreign processor is a C++ NodePointerProcessor test adapter. No VM is initialized and no public JSB Button is selected. Native input packet queues are exercised with a real camera, but OS event capture and JSB takeover are not signed off. Prior checkpoint binaries remain pinned to their original source.',
};
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('BUTTON_INPUT_CHECKPOINT_VERIFIED noVM=true jsbHandoff=false');
