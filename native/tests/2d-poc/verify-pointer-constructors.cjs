'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'a48bd4a4ad';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pointer-constructors-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pointer-constructors-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'pointer-constructors-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'input-invoke-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'pointer-methods-signed-ON/native-2d-m6-gpu.exe'));
const probe = hash('native/tests/2d-poc/component-perf-probe.h');
function checked(name, fixture, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name); return value;
}
const direct = {};
for (const mode of ['ON', 'OFF', 'components-only', 'before', 'old']) {
    const value = checked(mode, 'pointer-constructors', mode === 'before' ? previousPlayer : players[mode === 'old' ? 'ON' : mode], mode === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.runner, hash('native/tests/2d-poc/run-pointer-constructors.cjs')); direct[mode] = value;
    assert.equal(value.samples.length, ['ON', 'old'].includes(mode) ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, mode); assert.equal(sample.cases.errors, 7);
        assert.equal(sample.cases.prototypeReads, 1); assert.equal(sample.cases.aliases, true);
        assert.deepEqual(sample.cases.super, ['super', 'super', 'proxy-super']);
        if (mode === 'ON') assert.equal(sample.hidden, true);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const record of value.records) {
        if (mode === 'ON') assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.operation);
        else if (record.operation === 'event') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old constructor calibration');
    }
}
const fixtures = {
    'pointer-methods': 'pointer-methods', 'input-forward': 'input-forward', 'pointer-source': 'pointer-source', 'touch-source': 'pointer-source',
    'mouse-role': 'source-role', 'touch-role': 'source-role', 'input-dispatch': 'input-dispatch', 'input-api': 'input-api', 'input-invoke': 'input-invoke', 'input-callback': 'input-callback',
    'pointer-cache': 'pointer-cache', 'pointer-callback': 'pointer-callback', 'pointer-ingress': 'pointer-ingress',
    'input-frame': 'input-frame', 'pointer-input': 'pointer-input', 'touch-manager': 'touch-manager', 'touch-state': 'touch-state', 'node-touch': 'node-touch', 'node-touch-state': 'node-touch-state',
    'frame-maintenance': 'frame-maintenance', 'native-frame-sample': 'native-frame-sample', 'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems',
    'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget',
};
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture)]));
for (const name of ['mouse-role', 'touch-role', 'pointer-methods']) {
    const runner = name === 'pointer-methods' ? name : 'source-role';
    assert.equal(regressions[name].runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'));
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
}
for (const record of regressions['input-dispatch'].records.filter(record => ['empty', 'miss', 'afterOff', 'invalidTarget'].includes(record.operation))) assert.deepEqual(record.scripts, []);
const execution = regressions['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
for (const count of regressions['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of regressions['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, 'component-destruction', players[name]);
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))])
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'pointer-constructors-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ core: ['NATIVE_POINTER_INPUT_OK noVM=true', 'NATIVE_TOUCH_STATE_OK noVM=true', 'NATIVE_TOUCH_CLAIMS_OK noVM=true', 'NATIVE_POINTER_DISPATCHER_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'node-core': ['NATIVE_NODE_POINTER_OK noVM=true'], tsc: ['TSC_OK'], jest: ['54 passed'], web: ['M6_GPU_ENGINE_READY'], engine: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'pointer-constructors-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const eventDirectory = 'cocos/input/types/event/';
const eventNames = ['event', 'event-mouse', 'event-touch'];
const shellFiles = eventNames.map(name => eventDirectory + name + '.jsb.ts');
const legacyFiles = eventNames.map(name => eventDirectory + name + '.legacy.ts');
const configuration = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const nativeRule = configuration.moduleOverrides.find(rule => rule.overrides[eventDirectory + 'event.ts']);
assert.equal(nativeRule.test, 'context.buildTimeConstants.NATIVE');
const nativeOverrides = nativeRule.overrides;
for (const name of eventNames) {
    assert.equal(nativeOverrides[eventDirectory + name + '.ts'], eventDirectory + name + '.jsb.ts');
    delete nativeOverrides[eventDirectory + name + '.ts'];
}
assert.deepEqual(configuration, JSON.parse(execFileSync('git', ['show', parent + ':cc.config.json'], { encoding: 'utf8' })), 'non-Native override changed');
for (const name of eventNames) {
    assert.equal(hash(eventDirectory + name + '.legacy.ts'), hash(eventDirectory + name + '.ts'), 'fallback differs from Web source');
    assert.doesNotMatch(fs.readFileSync(eventDirectory + name + '.jsb.ts', 'utf8'), /\b(?:function|class|new|for|while|extends)\b/, 'new JSB algorithm');
}
const allowed = new Set([...shellFiles, ...legacyFiles, 'cocos/input/types/touch.jsb.ts']);
const changed = execFileSync('git', ['diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports'], { encoding: 'utf8' }).trim();
for (const file of changed.split(/\r?\n/).filter(Boolean)) assert.ok(allowed.has(file), 'unexpected Web/declaration change ' + file);
const originalTouch = execFileSync('git', ['show', parent + ':cocos/input/types/touch.jsb.ts'], { encoding: 'utf8' }).replaceAll('\r\n', '\n');
const currentTouch = fs.readFileSync('cocos/input/types/touch.jsb.ts', 'utf8').replaceAll('\r\n', '\n');
assert.equal(currentTouch.slice(currentTouch.indexOf('    const NativeBase')), originalTouch.slice(originalTouch.indexOf('    const NativeBase')), 'legacy Touch body changed');
const implementation = fs.readFileSync('native/cocos/bindings/manual/NativePointerConstructors.cpp', 'utf8');
assert.doesNotMatch(implementation, /se::Class::create|defineFunction\(|evalString|compileScript|unique_ptr|shared_ptr/);
const registrations = text => text.split(/\r?\n/).filter(line => /defineFunction\(/.test(line));
for (const file of ['jsb_touch.cpp', 'jsb_pointer_source.cpp']) {
    const bindings = 'native/cocos/bindings/manual/' + file;
    assert.deepEqual(registrations(fs.readFileSync(bindings, 'utf8')), registrations(execFileSync('git', ['show', parent + ':' + bindings], { encoding: 'utf8' })), 'new binding entry point');
}
assert.match(fs.readFileSync('native/cocos/bindings/manual/jsb_touch.cpp', 'utf8'), /se::Class::create\("_TouchPoint", pointNamespace\.toObject\(\)/);
const sourceFiles = ['native/CMakeLists.txt', 'cc.config.json', 'cocos/input/types/touch.jsb.ts', ...shellFiles, ...legacyFiles,
    ...['NativePointerConstructors.cpp', 'NativePointerConstructors.h', 'jsb_touch.cpp', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file),
    ...['component-perf-probe.h', 'pointer-constructors-fixture.js', 'run-pointer-constructors.cjs', 'verify-pointer-constructors.cjs'].map(file => 'native/tests/2d-poc/' + file)];
for (const file of sourceFiles.filter(file => /\.(cpp|h)$/.test(file))) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /unique_ptr|shared_ptr/);
assert.match(fs.readFileSync('native/CMakeLists.txt', 'utf8'), /option\(CC_NATIVE_DIRECTOR[^\r\n]* OFF\)/);
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Existing public Event, EventMouse, EventTouch and Touch constructors execute in C++; point constructor stays private',
    nativePublicConstructorGate: true, derivedSuperAndNewTargetGate: true, publicPointerMethodGate: true,
    privateTouchPointConstructorGate: true, newBundlePrivateTouchAliasRemovedGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, nativeOffGate: true,
    noNewUserTypesGate: true, noNewBindingEntryPointsGate: true, noNewJSBAlgorithmGate: true, legacyCopiesMatchWebGate: true, webUnchangedGate: true,
    fullViewServiceGate: false, allInputInstancesGate: false, allInternalBindingsHiddenGate: false,
    nativeCallbackStorageGate: false, sourceEventTargetGate: false, genericEventTargetGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, previousPlayer, engineJS, oldEngineJS,
    publicAPIDelta: [], nativeBindingNamespaceDelta: ['jsb.Event', 'jsb.EventMouse', 'jsb.EventTouch', 'jsb.Touch'],
    removedInternalBindings: ['jsb.Director._TouchPoint', 'jsb.Director._Touch (new bundle only)'],
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), direct, regressions, cameras, rollback, logs,
    limitations: ['Event/Mouse/TouchEvent payloads remain compatible VM data views initialized by C++, not a new VM-independent persistent event object model',
        'private native construct traps preserve derived allocation and actual super behavior; they are not exported handler classes or JS thunks',
        'native-only fallback source copies remain byte-identical to Web originals because the current JS builder redirects overridden self-imports; old player and disabled mode use these legacy implementations',
        'old bundles retain the _Touch compatibility alias and legacy NativeTouch ancestry; new bundles use the direct public C++ Touch constructor',
        'other internal binding entry points, callback storage, source initialization, special conversion, other devices, controls and complete View service remain pending',
        'deprecated wrappers, explicit delegation to saved legacy functions and remaining source/node wrappers may still execute engine TS',
        'unchanged no-VM core binaries were rerun; new constructor semantics are covered in actual V8 players, not a newly independent C++ event data model',
        'physical touch and other platforms/backends are not accepted; no CPU, allocation or GC performance improvement is claimed'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_POINTER_CONSTRUCTORS_VERIFIED', output);
