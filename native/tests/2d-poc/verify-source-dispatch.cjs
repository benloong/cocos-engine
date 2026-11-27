'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '38dfb0af26', predecessorFile = 'docs/acceptance/native-2d-20261127/native-source-methods.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'source-dispatch-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'source-dispatch-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'source-dispatch-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'source-methods-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'source-methods-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}
const direct = {};
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old']) {
    const native = name === 'ON', extra = ['ON', 'before'].includes(name);
    const value = checked(name, 'source-dispatch', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    direct[name] = value; assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    for (const sample of value.samples) {
        const expected = { ...direct.ON.samples[0].cases };
        if (!extra) for (const key of ['harmonyWheel', 'touchSpecial']) delete expected[key];
        assert.deepEqual(sample.cases, expected, name); assert.equal(sample.extra, extra);
        assert.deepEqual(sample.signatures, [Array(5).fill(native), Array(2).fill(native)]);
        assert.equal(sample.observations.length, extra ? 35 : 32);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.reduce((sum, sample) => sum + sample.observations.length, 0));
    if (!native) assert.ok(value.records.find(record => record.operation === 'mouseLocation').scripts.some(script => script.url === 'src/cocos-js/cc.js' && script.functions.some(fn => fn.functionName === '_ccprivate$_getLocation')), name + ':source body calibration');
}
const residualEngineFunctions = {};
const bundleSource = fs.readFileSync(path.join(directory, 'source-dispatch-data/src/cocos-js/cc.js'), 'utf8');
const residualServiceBodies = new Set();
for (const record of direct.ON.records) {
    const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
    residualEngineFunctions[record.operation] = [...new Set(functions.map(fn => fn.functionName))];
    if (record.operation === 'touchDefaultManager') assert.equal(functions.length, 2);
    for (const fn of functions) {
        const range = fn.ranges[0], body = bundleSource.slice(range.startOffset, range.endOffset).replace(/\s/g, ''); residualServiceBodies.add(body);
        if (record.operation === 'touchDefaultManager') {
            assert.equal(fn.functionName, ''); assert.equal(range.count, 3);
            assert.ok(['function(...args){letresult;callNativeEvent(()=>{result=jsb.Director._touchManager(operation,this,...args);});returnresult;}', '()=>{result=jsb.Director._touchManager(operation,this,...args);}'].includes(body), 'unexpected TouchManager script work');
        } else { assert.equal(fn.functionName, 'get devicePixelRatio', record.operation + ':source body ran script'); assert.equal(body, 'getdevicePixelRatio(){returnjsb.device.getDevicePixelRatio()||1;}'); }
    }
}
assert.ok(residualEngineFunctions.mouseLocation.includes('get devicePixelRatio'), 'remaining PAL getter must be measured');
assert.deepEqual(residualEngineFunctions.touchSpecial, []);
const sourceMethodProfiles = {};
for (const [name, override] of [['methods', false], ['methods-override', true], ['methods-getter', true]]) {
    const value = checked(name, 'source-methods'); sourceMethodProfiles[name] = value;
    assert.equal(value.samples.length, 2); assert.equal(value.override, override); assert.equal(value.getterOverride, name === 'methods-getter');
    for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases); assert.equal(sample.getterNotProbed, true); assert.equal(sample.hidden, true); }
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
}
const fixtureNames = ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback', 'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance'];
const fixtures = Object.fromEntries(fixtureNames.map(name => [name, name]));
Object.assign(fixtures, { 'storage-preinit': 'callback-storage', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'event-target': 'event-target', 'target-touch': 'event-target', 'target-alias': 'event-target', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget' });
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture, players.ON, engineJS, ['native-frame-sample', 'native-scheduler', 'native-systems', 'native-node-events', 'native-component-timers', 'native-widget'].includes(fixture) ? 'frame-baseline' : fixture)]));
assert.equal(Object.keys(regressions).length, 35); assert.equal(regressions['storage-preinit'].preinitPush, true);
for (const name of ['callback-storage', 'storage-preinit', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'mouse-role', 'touch-role'])
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
const execution = regressions['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
for (const count of regressions['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of regressions['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, 'component-destruction', players[name], engineJS, 'frame-baseline');
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'source-dispatch-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'source-dispatch-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const inheritedScriptChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Only existing Native-only JS metadata and V8 C++ bodies changed; no TS, Web, config or Jest implementation changed', logs: {} };
for (const name of ['tsc', 'jest', 'web']) {
    const file = path.join(directory, 'source-methods-' + name + '.log'); assert.equal(hash(file), predecessor.logs[name]); inheritedScriptChecks.logs[name] = hash(file);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; new source paths require V8 and are tested in real players', logs: {} };
for (const name of ['core', 'node-core']) {
    const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file);
}
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'cc.config.json', 'native/CMakeLists.txt'), '');
const cppFiles = ['NativePointerSourceMethods.cpp', 'NativePointerMethods.cpp', 'NativePointerMethods.h'].map(file => 'native/cocos/bindings/manual/' + file);
const palEvidence = {};
for (const kind of ['mouse', 'touch']) {
    const file = 'cocos/input/native/' + kind + '-input.js', installed = 'node_modules/@cocos/engine-pal/dist/input/native/' + kind + '-input.js';
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), baseline = fs.readFileSync(installed, 'utf8').replace(/\r\n/g, '\n');
    const className = kind === 'mouse' ? 'MouseEventElement' : 'TouchEventElement';
    assert.equal(text.slice(text.indexOf('class ' + className), text.indexOf('\nconst native' + (kind === 'mouse' ? 'Mouse' : 'Touch') + 'SourceMetadata')).trim(), baseline.slice(baseline.indexOf('class ' + className), baseline.indexOf('\n\nexport')).trim());
    assert.equal(hash('pal/input/native/' + kind + '-input.js'), hash(installed));
    palEvidence[kind] = { installed: hash(installed), trackedOverride: hash(file), generatedCopy: hash('pal/input/native/' + kind + '-input.js'), unchangedClassBody: true };
}
const changes = git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean);
assert.deepEqual(changes.sort(), ['cocos/input/native/mouse-input.js', 'cocos/input/native/touch-input.js']);
for (const file of cppFiles) {
    const text = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(text, /unique_ptr|shared_ptr|evalString|compileScript|defineFunction\(/);
}
const sourceFiles = [...cppFiles, probeFile, 'cc.config.json', 'native/CMakeLists.txt', 'native/.clang-format', '.github/workflows/native-clang-format.yml',
    'cocos/input/native/mouse-input.js', 'cocos/input/native/touch-input.js',
    ...['source-dispatch-fixture.js', 'run-source-dispatch.cjs', 'verify-source-dispatch.cjs', 'source-methods-fixture.js', 'run-source-methods.cjs', 'source-setup-fixture.js', 'run-event-target.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Private mouse/touch source prototype bodies execute in C++; devicePixelRatio and TouchManager compatibility services retain measured script paths',
    fullSourcePrototypeBodiesGate: true, rawSourceArithmeticGate: true, rawSourceExceptionAndOrderGate: true, vectorBodyGate: true,
    oldBundleGate: true, oldPlayerGate: true, vmRestartGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    sourceConstructorGate: false, nativeInputOwnershipGate: false, fullSourceServicesGate: false, allNativeCallbackStorageGate: false, eventifyGate: false,
    allInternalBindingsHiddenGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing length-4 temporary protocol unchanged; additional method identities and existing service objects only; old 8/4 metadata supported',
    players, previousPlayer, engineJS, oldEngineJS, probe, sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualEngineFunctions, residualServiceBodies: [...residualServiceBodies], regressions, sourceMethodProfiles, cameras, rollback, logs, inheritedCoreChecks, inheritedScriptChecks, palEvidence,
    limitations: ['Source/cache constructors and initial Vec2 allocation still execute compatibility class bodies; Native Input ownership is pending',
        'The default PAL devicePixelRatio getter still runs script on explicit source conversions; ordinary input-frame fast paths retain C++ environment reads',
        'Explicit generic delivery using default TouchManager methods still uses its script adapter; TouchManager special storage/arguments remain',
        'Native-only modules preserve unchanged upstream class bodies for disabled/old-player fallback; old 8/4 metadata installs only supported methods',
        'No private Source type, player-facing factory or new binding entry point was exported; user replacements/accessors remain observable',
        'Eventify, CallbacksInvoker, feature/window services, other devices, controls and existing internal exports remain; EventDispatcher is retained',
        'Touch feature tests do not sign off physical Windows touch hardware or complete platform support',
        'No-VM core, type checks, 76 Jest tests and HTML5 evidence are inherited with explicit non-rerun flags; current Native bundle and V8 runtime paths were built and tested',
        'No CPU, allocation or GC improvement is claimed; Director remains disabled by default'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SOURCE_DISPATCH_VERIFIED', output);
