'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '349f0992ca', predecessorFile = 'docs/acceptance/native-2d-20261127/native-source-dispatch.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'touch-services-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'touch-services-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'touch-services-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'source-dispatch-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'source-dispatch-signed-ON/native-2d-m6-gpu.exe'));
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
const bundleSource = fs.readFileSync(path.join(directory, 'touch-services-data/src/cocos-js/cc.js'), 'utf8');
const loggingBodies = [
    'functionlog(...data){returnccLog(...data);}',
    '(id,...args)=>{constmsg=`${type}${id},pleasegoto${ERROR_MAP_URL}#${id}toseedetails.`;if(args.length===0){returnmsg;}return`${msg}Arguments:${args.join(\',\')}`;}',
    'functionlogID(id,...optionalParams){log(logFormatter(id,...optionalParams));}',
];
const residualEngineFunctions = {};
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old', 'getter']) {
    const native = ['ON', 'getter'].includes(name), getter = name === 'getter';
    const value = checked(name, 'touch-services', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, getter); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name); assert.equal(sample.cases.collected, true);
        assert.equal(sample.publicRawPreserved, native || ['OFF', 'components-only'].includes(name));
        assert.deepEqual(sample.signatures, Array.from({ length: 8 }, (_, index) => native && !(getter && index === 6)));
        assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.getterNotProbed, true); if (native) assert.equal(sample.hidden, true);
        assert.equal(sample.observations.length, 36);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * 36);
    if (!native) assert.ok(value.records.find(record => record.operation === 'rawSymbolGet').scripts.some(script => script.url === 'src/cocos-js/cc.js' && script.functions.some(fn => fn.functionName === 'getTouch')), name + ':prototype body calibration');
    if (native) for (const record of value.records) {
        const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
        if (record.operation === 'capacityExpiry') {
            assert.equal(functions.length, 3);
            const bodies = functions.map(fn => { const range = fn.ranges[0]; return bundleSource.slice(range.startOffset, range.endOffset).replace(/\s/g, ''); });
            assert.deepEqual(bodies.sort(), [...loggingBodies].sort(), 'only logging service may execute');
        } else if (getter && ['updateSequence', 'updateError', 'nonconstructible'].includes(record.operation)) {
            for (const fn of functions) assert.equal(fn.functionName, '_ccprivate$_updateTouch', 'user-selected saved legacy method');
        } else assert.equal(functions.length, 0, name + ':' + record.operation);
        if (!getter) residualEngineFunctions[record.operation] = [...new Set(functions.map(fn => fn.functionName))];
    }
}
const sourceDispatch = checked('source-dispatch', 'source-dispatch');
const sourceDispatchBefore = checked('source-dispatch-before', 'source-dispatch', previousPlayer);
assert.deepEqual(sourceDispatch.samples.map(sample => sample.cases), sourceDispatchBefore.samples.map(sample => sample.cases));
for (const record of sourceDispatch.records) for (const script of record.scripts.filter(script => script.url === 'src/cocos-js/cc.js')) for (const fn of script.functions) {
    const range = fn.ranges[0], body = bundleSource.slice(range.startOffset, range.endOffset).replace(/\s/g, '');
    assert.equal(fn.functionName, 'get devicePixelRatio'); assert.equal(body, 'getdevicePixelRatio(){returnjsb.device.getDevicePixelRatio()||1;}');
}
for (const record of sourceDispatch.records.filter(record => record.operation === 'touchDefaultManager')) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'TouchManager adapter remained');
for (const record of sourceDispatchBefore.records.filter(record => record.operation === 'touchDefaultManager')) {
    const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
    assert.equal(functions.length, 2); for (const fn of functions) assert.equal(fn.ranges[0].count, 3);
}
const sourceMethodProfiles = {};
for (const name of ['normal', 'override', 'getter']) {
    const value = checked('methods-' + name, 'source-methods'); sourceMethodProfiles[name] = value;
    assert.equal(value.samples.length, 2); for (const sample of value.samples) { assert.equal(sample.getterNotProbed, true); assert.deepEqual(sample.cases, predecessor.sourceMethodProfiles.methods.samples[0].cases); }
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'touch-services-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}

const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['76 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'touch-services-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; new TouchManager paths require V8 and are tested in real players', logs: {} };
for (const name of ['core', 'node-core']) {
    const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file);
}
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'native/CMakeLists.txt'), '');
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), previousConfig = JSON.parse(git('show', parent + ':cc.config.json'));
let overrides = 0;
for (const row of config.moduleOverrides) if (Object.hasOwn(row.overrides, 'pal/input/touch-manager.js')) {
    assert.match(row.test, /NATIVE/); assert.equal(row.overrides['pal/input/touch-manager.js'], 'cocos/input/native/touch-manager.js');
    delete row.overrides['pal/input/touch-manager.js']; ++overrides;
}
assert.equal(overrides, 1); assert.deepEqual(config, previousConfig);
const override = 'cocos/input/native/touch-manager.js', installed = 'node_modules/@cocos/engine-pal/dist/input/touch-manager.js';
const text = fs.readFileSync(override, 'utf8').replace(/\r\n/g, '\n'), baseline = fs.readFileSync(installed, 'utf8').replace(/\r\n/g, '\n');
assert.equal(text.slice(text.indexOf('const tempVec2='), text.indexOf('\nconst nativeTouchManagerMetadata')).trim(), baseline.slice(baseline.indexOf('const tempVec2='), baseline.indexOf('\n\nexport')).trim(), 'fallback class body changed');
assert.equal(hash('pal/input/touch-manager.js'), hash(installed));
const palEvidence = { installed: hash(installed), trackedOverride: hash(override), generatedCopy: hash('pal/input/touch-manager.js'), unchangedClassBody: true };
const allowedScriptChanges = ['cocos/game/director.jsb.ts', 'cocos/game/native-touch-manager.legacy.ts', override];
const changes = git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean);
for (const file of changes) assert.ok(allowedScriptChanges.includes(file), 'Web source changed: ' + file);
const director = fs.readFileSync('cocos/game/director.jsb.ts', 'utf8');
const original = git('show', parent + ':cocos/game/director.jsb.ts');
const oldStart = original.indexOf("    if (typeof jsb.Director._installNativeTouchManager === 'function') {"), oldEnd = original.indexOf("    if (typeof jsb.Director._installInputFrame", oldStart);
const oldBody = original.slice(oldStart, oldEnd).replace(/^    if[^\n]*\n/, '').replace(/    }\r?\n$/, '').replace(/\s/g, '');
const legacy = fs.readFileSync('cocos/game/native-touch-manager.legacy.ts', 'utf8');
assert.equal(legacy.slice(legacy.indexOf('{', legacy.indexOf('export function')) + 1, legacy.lastIndexOf('}')).replace(/\s/g, ''), oldBody, 'legacy adapter changed');
assert.ok(director.includes('setupTouchManager(touchManager, macro)')); assert.ok(!director.includes('jsb.Director._touchManager('));
const cpp = 'native/cocos/bindings/manual/jsb_touch_manager.cpp', cppSource = fs.readFileSync(cpp, 'utf8');
assert.doesNotMatch(cppSource, /unique_ptr|shared_ptr|evalString|compileScript/);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(registrations(cppSource), registrations(git('show', parent + ':' + cpp)), 'new internal binding export');
const sourceFiles = [cpp, 'native/cocos/bindings/manual/jsb_touch_manager.h', 'native/cocos/bindings/manual/NativePointerMethods.h', probeFile,
    'cc.config.json', 'native/CMakeLists.txt', 'native/.clang-format', '.github/workflows/native-clang-format.yml', ...allowedScriptChanges,
    ...['touch-services-fixture.js', 'run-touch-services.cjs', 'verify-touch-services.cjs', 'touch-manager-fixture.js', 'run-touch-manager.cjs', 'source-dispatch-fixture.js', 'run-source-dispatch.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const failedLaunchDirectory = path.join(directory, '..', 'touch-services-mQpo3B'), retryDirectory = path.join(directory, '..', 'touch-services-6xIDiN');
assert.equal(fs.statSync(path.join(failedLaunchDirectory, 'player.log')).size, 0);
assert.equal(hash(path.join(failedLaunchDirectory, 'native-2d-m6-gpu.exe')), players.ON);
assert.equal(hash(path.join(failedLaunchDirectory, 'Resources/src/cocos-js/cc.js')), hash(path.join(retryDirectory, 'Resources/src/cocos-js/cc.js')));
const retainedDiagnosticLaunchFailure = { mode: 'OLD', observedProcessExitCode: 3221225480, hexadecimal: '0xC0000008',
    log: hash(path.join(failedLaunchDirectory, 'player.log')), player: players.ON, copiedBundle: hash(path.join(failedLaunchDirectory, 'Resources/src/cocos-js/cc.js')),
    cause: 'Undetermined; process produced no log', identicalBinaryAndBundleRetry: true, retryVMs: direct.old.samples.length,
    retryEvidence: hash(path.join(directory, 'touch-services-old.json')), startupReliabilitySignedOff: false };
const report = { date: '2026-11-27', parent, functionalParent: '1dc15fe443', formatCommit: '349f0992ca', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'TouchManager prototype algorithms and default method calls execute in private C++; legacy JSB wrappers are skipped and temporary entries removed in the current Native package',
    touchManagerPrototypeBodiesGate: true, touchManagerCallAdaptersGate: true, strictReceiverAndRawMapArgumentsGate: true, liveMapAndArrayMethodsGate: true,
    callbackCycleGate: true, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true,
    noJSBAlgorithmAddedGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    fullTouchManagerServicesGate: false, pixelRatioServiceGate: false, sourceConstructorGate: false, nativeInputOwnershipGate: false, fullSourceServicesGate: false,
    allInternalBindingsHiddenGate: false, eventifyGate: false, allNativeCallbackStorageGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [], removedCurrentBootstrapEntries: ['_touchManager', '_installNativeTouchManager'],
    bootstrapProtocol: 'Existing installer advertises length 2; PAL supplies one-argument prototype/service metadata and Director performs the two-argument singleton/macro handoff; five-argument old-package protocol retained',
    players, previousPlayer, engineJS, oldEngineJS, probe, sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualEngineFunctions, loggingBodies, sourceDispatch, sourceDispatchBefore, sourceMethodProfiles, regressions, cameras, rollback, logs, inheritedCoreChecks, palEvidence, retainedDiagnosticLaunchFailure,
    limitations: ['Capacity diagnostics still invoke the existing logID formatting/log service; performance.now remains the actual selected platform or user clock',
        'Explicit source conversions still invoke the PAL devicePixelRatio getter; this is not full source-service or full input signoff',
        'TouchManager/source/cache construction and initial temporary vectors still use unchanged PAL class bodies; Native Input ownership remains pending',
        'Native Touch public mutation/constructor support remains its existing numeric API; this batch does not claim complete arbitrary-value Touch object semantics',
        'Borrowed method behavior is compared with original TS prototype methods; the previous/old-package five-method JSB adapter still loses raw Symbol arguments on public queries, separately calibrated',
        'Native-only PAL fallback class bodies and old-player JSB adapter algorithm are unchanged; generated PAL and Web sources are unchanged',
        'User replacements/getters are preserved; the getter profile deliberately calls a saved legacy TS update method',
        'Eventify, feature/window services, other devices, controls and existing internal exports remain; EventDispatcher is retained',
        'Touch feature tests do not sign off physical Windows touch hardware or complete platform support',
        'No-VM core evidence is inherited and explicitly not rerun; Native/V8 builds, type checks, 76 Jest tests and HTML5 build were run in this batch',
        'One OLD diagnostic process exited 0xC0000008 with an empty log; identical binary/bundle replay passed two VMs, but the unexplained failure is retained without startup reliability signoff',
        'No CPU, allocation or GC improvement is claimed; Director remains disabled by default'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_TOUCH_SERVICES_VERIFIED', output);
