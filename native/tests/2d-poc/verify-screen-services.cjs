'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '1f974886be', predecessorFile = 'docs/acceptance/native-2d-20261127/native-touch-services.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'screen-services-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'screen-services-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'screen-services-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'touch-services-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'touch-services-signed-ON/native-2d-m6-gpu.exe'));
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


const direct = {}, residualEngineFunctions = {};
const bundleSource = fs.readFileSync(path.join(directory, 'screen-services-data/src/cocos-js/cc.js'), 'utf8');
const warningBodies = ['functionwarn(...data){returnccWarn(...data);}', predecessor.loggingBodies[1], 'functionwarnID(id,...optionalParams){warn(warnFormatter(id,...optionalParams));}'];
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old', 'getter']) {
    const native = ['ON', 'getter'].includes(name), getter = name === 'getter';
    const value = checked(name, 'screen-services', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, getter); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name); assert.equal(sample.cases.collected, true);
        assert.deepEqual(sample.signatures, Array.from({ length: 17 }, (_, index) => native && !(getter && index === 2)));
        assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.getterNotProbed, true); if (native) assert.equal(sample.hidden, true);
        assert.equal(sample.observations.length, getter ? 47 : 48);
        if (getter) assert.equal(sample.ingress.read, true);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (getter ? 47 : 48));
    if (!native) assert.ok(value.records.find(record => record.operation === 'pixelRatioOrder').scripts.some(script => script.url === 'src/cocos-js/cc.js' && script.functions.some(fn => fn.functionName === 'get devicePixelRatio')), name + ':getter calibration');
    if (native) for (const record of value.records) {
        const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
        if (['windowWarning', 'orientationWarning'].includes(record.operation)) {
            const expected = record.operation === 'windowWarning' ? [warningBodies[0]] : warningBodies;
            const bodies = functions.map(fn => { const range = fn.ranges[0]; return bundleSource.slice(range.startOffset, range.endOffset).replace(/\s/g, ''); });
            assert.deepEqual(bodies.sort(), [...expected].sort());
        } else if (getter && ['pixelRatioOrder', 'pixelRatioValues'].includes(record.operation)) {
            for (const fn of functions) assert.equal(fn.functionName, 'get devicePixelRatio', 'saved user-selected getter');
        } else assert.equal(functions.length, 0, name + ':' + record.operation);
        if (!getter) residualEngineFunctions[record.operation] = [...new Set(functions.map(fn => fn.functionName))];
    }
}
const sourceDispatch = checked('source-dispatch', 'source-dispatch'), sourceDispatchBefore = checked('source-dispatch-before', 'source-dispatch', previousPlayer);
assert.deepEqual(sourceDispatch.samples.map(sample => sample.cases), sourceDispatchBefore.samples.map(sample => sample.cases));
for (const record of sourceDispatch.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'source conversion executed script');
assert.ok(sourceDispatchBefore.records.find(record => record.operation === 'mouseLocation').scripts.some(script => script.url === 'src/cocos-js/cc.js' && script.functions.some(fn => fn.functionName === 'get devicePixelRatio')), 'previous getter must execute');
const sourceMethodProfiles = {};
for (const name of ['normal', 'override', 'getter']) {
    const value = checked('methods-' + name, 'source-methods'); sourceMethodProfiles[name] = value;
    assert.equal(value.samples.length, 2); for (const sample of value.samples) { assert.equal(sample.getterNotProbed, true); assert.deepEqual(sample.cases, predecessor.sourceMethodProfiles.normal.samples[0].cases); }
    for (const record of value.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'source methods regressed');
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'screen-services-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}


const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=5'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['76 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'screen-services-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const touchProfiles = {};
for (const name of ['touch-methods', 'touch-getter']) {
    const value = checked(name, 'touch-services'); touchProfiles[name] = value;
    assert.equal(value.samples.length, 2); for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases); assert.equal(sample.getterNotProbed, true); }
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; new screen paths require V8 and are tested in real players', logs: {} };
for (const name of ['core', 'node-core']) {
    const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file);
}
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), previousConfig = JSON.parse(git('show', parent + ':cc.config.json'));
let overrides = 0;
for (const row of config.moduleOverrides) if (Object.hasOwn(row.overrides, 'pal/screen-adapter/native/screen-adapter.js')) {
    assert.match(row.test, /NATIVE/); assert.equal(row.overrides['pal/screen-adapter/native/screen-adapter.js'], 'cocos/input/native/screen-adapter.js');
    delete row.overrides['pal/screen-adapter/native/screen-adapter.js']; ++overrides;
}
assert.equal(overrides, 1); assert.deepEqual(config, previousConfig);
const override = 'cocos/input/native/screen-adapter.js', installed = 'node_modules/@cocos/engine-pal/dist/screen-adapter/native/screen-adapter.js';
const text = fs.readFileSync(override, 'utf8').replace(/\r\n/g, '\n'), baseline = fs.readFileSync(installed, 'utf8').replace(/\r\n/g, '\n');
assert.equal(text.slice(text.indexOf('const orientationMap='), text.indexOf('\n\nif (nativeScreenSetup')).trim(), baseline.slice(baseline.indexOf('const orientationMap='), baseline.indexOf('const screenAdapter=')).trim(), 'fallback class body changed');
assert.equal(hash('pal/screen-adapter/native/screen-adapter.js'), hash(installed));
assert.ok(text.includes('descriptors: Object.getOwnPropertyDescriptors(ScreenAdapter.prototype)')); assert.ok(bundleSource.includes('nativeScreenSetup'));
const webBundle = 'native/tests/2d-poc/build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js';
assert.ok(!fs.readFileSync(webBundle, 'utf8').includes('nativeScreenSetup'));
const palEvidence = { installed: hash(installed), trackedOverride: hash(override), generatedCopy: hash('pal/screen-adapter/native/screen-adapter.js'), unchangedClassBody: true, webBundle: hash(webBundle) };
const shell = 'cocos/input/pointer-source.jsb.ts', mouse = 'cocos/input/native/mouse-input.js', touch = 'cocos/input/native/touch-input.js';
assert.equal(fs.readFileSync(shell, 'utf8').replace(' || setup?.length === 5', ''), git('show', parent + ':' + shell) + '\n');
for (const [file, name] of [[mouse, 'Mouse'], [touch, 'Touch']]) {
    const old = git('show', parent + ':' + file), current = fs.readFileSync(file, 'utf8');
    assert.equal(current.replace(' || native' + name + 'SourceSetup?.length === 5', '').trim(), old);
}
const changes = git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean);
for (const file of changes) assert.ok([override, shell, mouse, touch].includes(file), 'Web source changed: ' + file);
const cppFiles = ['NativeScreenAdapter.cpp', 'NativeScreenAdapter.h', 'NativePointerMethods.cpp', 'NativePointerMethods.h', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) {
    const source = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(source, /unique_ptr|shared_ptr|evalString|compileScript/);
    assert.deepEqual(registrations(source), file.endsWith('jsb_pointer_source.cpp') ? registrations(git('show', parent + ':' + file)) : [], 'new internal entry point');
}
const sourceFiles = [...cppFiles, probeFile, 'cc.config.json', 'native/CMakeLists.txt', 'native/.clang-format', '.github/workflows/native-clang-format.yml', override, shell, mouse, touch,
    ...['screen-services-fixture.js', 'run-screen-services.cjs', 'verify-screen-services.cjs', 'source-methods-fixture.js', 'source-dispatch-fixture.js', 'source-setup-fixture.js', 'run-event-target.cjs', 'run-source-dispatch.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const inheritedStartupRisk = { evidence: hash(predecessorFile), ...predecessor.retainedDiagnosticLaunchFailure, startupReliabilitySignedOff: false };
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'PAL ScreenAdapter getter/setter/method and callback bodies execute in private C++; ordinary source conversion scopes no longer execute engine script',
    palScreenPrototypeBodiesGate: true, palPixelRatioGate: true, screenSizeArithmeticGate: true, strictAssignmentGate: true, platformCallbackBodiesGate: true,
    preinstallUserGetterIngressGate: true, callbackCycleGate: true, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    publicScreenFacadeGate: false, nativeWindowIntegrationGate: false, nativeViewGate: false, nativeScreenConstructorGate: false, fullScreenServicesGate: false,
    nativeWarningServiceGate: false, fullTouchManagerServicesGate: false, sourceConstructorGate: false, nativeInputOwnershipGate: false,
    allInternalBindingsHiddenGate: false, eventifyGate: false, allNativeCallbackStorageGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing _installPointerSources length 5; two-argument screen descriptor metadata precedes existing source metadata and three-argument final handoff; current package deletes the entry, old packages keep legacy handoff',
    players, previousPlayer, engineJS, oldEngineJS, probe, sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualEngineFunctions, warningBodies, sourceDispatch, sourceDispatchBefore, sourceMethodProfiles, touchProfiles, regressions, cameras, rollback, logs, inheritedCoreChecks, palEvidence, inheritedStartupRisk,
    limitations: ['Public Screen facade and its initialization callback remain script code; PAL prototype bodies are the signed-off scope',
        'Native platform callbacks still invoke the actual window.resize and live event listeners; View, DOM/native-window integration and internal listener bodies are not fully migrated',
        'Warnings still invoke warn/warnID and their formatting/output service; TouchManager capacity logging and actual platform clock remain pending',
        'ScreenAdapter, source/cache constructors and initial temporary vectors still use unchanged PAL class bodies; Native Input ownership remains pending',
        'The descriptor snapshot in the Native-only module supplies original getter/setter identities before an observer may change them; C++ performs all checks, installation and runtime algorithms',
        'New length-5 metadata is skipped by old players; old packages use the existing legacy source protocol and do not gain the new screen methods',
        'User replacements/getters are preserved; the getter profile deliberately invokes a saved legacy TS getter and verifies real Input delivery reaches it',
        'Eventify, other devices, controls and existing internal exports remain; EventDispatcher is retained',
        'Touch feature tests do not sign off physical Windows touch hardware or complete platform support',
        'No-VM core evidence is inherited and not rerun; Native/V8 builds, type checks, 76 Jest tests and HTML5 build were run in this batch',
        'The prior unexplained OLD diagnostic process exit is inherited as an open startup-reliability risk; passing this batch does not explain that failure',
        'No CPU, allocation or GC improvement is claimed; Director remains disabled by default'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SCREEN_SERVICES_VERIFIED', output);
