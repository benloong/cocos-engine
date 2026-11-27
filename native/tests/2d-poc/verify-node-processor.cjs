'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '84f7a02b36', predecessorFile = 'docs/acceptance/native-2d-20261128/native-pointer-facade.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-processor-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'node-processor-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'node-processor-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'pointer-facade-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'pointer-facade-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}

const source = fs.readFileSync(path.join(directory, 'node-processor-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const direct = {}, residualCalibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), override = name === 'getter';
    const value = checked(name, 'node-processor', name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, portable ? { events: true } : direct.ON.samples[0].cases);
        assert.deepEqual(sample.raw, { symbol: native || portable, large: native || portable });
        assert.deepEqual(sample.signatures, Array.from({ length: 14 }, (_, i) => native && !(override && i === 8)));
        assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.collected, !portable);
        assert.equal(sample.observations.length, portable ? 0 : 43);
        if (!portable) { assert.equal(sample.getterNotProbed, true); assert.deepEqual(sample.adapterSignatures, Array(10).fill(native)); }
        else assert.equal(sample.portable, true);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (portable ? 0 : 43));
}
for (const name of ['ON', 'getter']) for (const record of direct[name].records) assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
for (const operation of ['on', 'has', 'emit', 'off', 'onceEmit', 'dispatch']) {
    const record = direct.before.records.find(record => record.operation === operation);
    residualCalibration[operation] = engineFunctions(record).map(fn => ({ name: fn.functionName, body: source.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset).replace(/\s/g, ''), count: fn.ranges[0].count }));
    assert.ok(residualCalibration[operation].length > 0, operation);
    for (const fn of residualCalibration[operation]) assert.ok(fn.body.length && fn.count > 0);
}
const invokerProfiles = {}, eventifyProfiles = {};
for (const name of ['ON', 'getter']) {
    const invoker = checked('invoker-' + name, 'invoker'); invokerProfiles[name] = invoker;
    for (const sample of invoker.samples) { assert.deepEqual(sample.cases, predecessor.invokerProfiles.ON.samples[0].cases); assert.deepEqual(sample.storage, predecessor.invokerProfiles.ON.samples[0].storage); }
    for (const record of invoker.records) if (record.operation !== 'legacyConstruct') assert.equal(engineFunctions(record).length, 0);
    const eventify = checked('eventify-' + name, 'eventify'); eventifyProfiles[name] = eventify;
    for (const sample of eventify.samples) assert.deepEqual(sample.cases, predecessor.eventifyProfiles.ON.samples[0].cases);
    for (const record of eventify.records) assert.equal(engineFunctions(record).length, 0);
}
const windowProfiles = {}, policyProfiles = {}, coordination = {}, palProfiles = {}, facadeProfiles = {}, sourceMethodProfiles = {};
for (const name of ['window', 'window-getter']) { const value = checked(name, 'window-notify'); windowProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.windowProfiles.window.samples[0].cases); for (const record of value.records) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['policy', 'policy-getter']) { const value = checked(name, 'view-policy'); policyProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.policyProfiles.policy.samples[0].cases); for (const record of value.records) if (['realDesign', 'realAdapt'].includes(record.operation)) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['coordination', 'coordination-getter']) { const value = checked(name, 'view-adapt'); coordination[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.coordination.coordination.samples[0].cases); for (const record of value.records) if (['realDesign', 'realAdapt'].includes(record.operation)) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['pal', 'pal-getter']) { const value = checked(name, 'screen-services'); palProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.palProfiles.pal.samples[0].cases); }
for (const name of ['facade', 'facade-getter']) { const value = checked(name, 'screen-facade'); facadeProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.facadeProfiles.facade.samples[0].cases); }
for (const name of ['normal', 'override', 'getter']) { const value = checked('methods-' + name, 'source-methods'); sourceMethodProfiles[name] = value; for (const record of value.records) assert.equal(engineFunctions(record).length, 0); for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.sourceMethodProfiles.normal.samples[0].cases); }
const sourceDispatch = checked('source-dispatch', 'source-dispatch'); for (const record of sourceDispatch.records) assert.equal(engineFunctions(record).length, 0);
const fixtureNames = ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback', 'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance'];
const fixtures = Object.fromEntries(fixtureNames.map(name => [name, name]));
Object.assign(fixtures, { 'storage-preinit': 'callback-storage', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'event-target': 'event-target', 'target-touch': 'event-target', 'target-alias': 'event-target', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget' });
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture, players.ON, engineJS, ['native-frame-sample', 'native-scheduler', 'native-systems', 'native-node-events', 'native-component-timers', 'native-widget'].includes(fixture) ? 'frame-baseline' : fixture)]));
assert.equal(Object.keys(regressions).length, 35); assert.equal(regressions['storage-preinit'].preinitPush, true);
assert.deepEqual(regressions['node-events'].signalEntries, { empty: 0, subscribed: 5, removed: 0, once: 4, complete: 0 });
assert.deepEqual(regressions['node-events'].signalOrder, predecessor.regressions['node-events'].signalOrder);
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
for (const sample of cameras.ON.ui) assert.deepEqual(sample.layoutSignals.counters, { empty: 0, once: 2, after: 0, invalid: 0 });
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const launch of rollback.launches) {
    assert.equal(launch.vmRuns, launch.option === 'ON' ? 2 : 1);
    assert.deepEqual(launch.layoutSignals, launch.option === 'ON' ? { direct: true, counters: { empty: 0, once: 2, after: 0, invalid: 0 } } : { direct: false, counters: {} });
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'node-processor-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=4'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'node-processor-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}

const pointerFacadeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('pointer-facade-' + name, 'pointer-facade'); pointerFacadeProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM event core unchanged; the listener and callback adapters move from JSB into the existing private V8 binding', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'native/CMakeLists.txt', 'cc.config.json', 'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-event-processor.ts'), '');
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(['cocos/scene-graph/node-event-processor.jsb.ts', 'cocos/scene-graph/node-event-processor.legacy.ts'].includes(file), file);
const thin = fs.readFileSync('cocos/scene-graph/node-event-processor.jsb.ts', 'utf8');
assert.doesNotMatch(thin, /\bfor\s*\(|\bwhile\s*\(|\bclass\s|Object\.defineProperty|callNativeEvent\(|invokeScriptEvent\(/);
assert.ok(thin.includes('setup?.length === 4') && thin.includes('processor: NodeEventProcessor'));
const previousThin = git('show', parent + ':cocos/scene-graph/node-event-processor.jsb.ts'), legacy = fs.readFileSync('cocos/scene-graph/node-event-processor.legacy.ts', 'utf8').replace(/\r\n/g, '\n');
const anchor = "if (typeof jsb.Node._onEvent === 'function')";
assert.equal(legacy.slice(legacy.indexOf(anchor), legacy.lastIndexOf('\n}')).trim(), previousThin.slice(previousThin.indexOf(anchor)).trim());
const cppFiles = ['jsb_node_events.cpp', 'jsb_node_events.h', 'NativeCallbackTarget.cpp', 'NativeCallbackTarget.h'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) { const value = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(value, /unique_ptr|shared_ptr|evalString|compileScript/); assert.deepEqual(registrations(value), registrations(git('show', parent + ':' + file))); }
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.ok(web.includes('class NodeEventProcessor')); assert.ok(!web.includes('installLegacyNativeNodeProcessor'));
assert.deepEqual(predecessor.regressions['node-events'].signalEntries, { empty: 0, subscribed: 10, removed: 0, once: 8, complete: 0 });
for (const sample of predecessor.cameras.ON.ui) assert.deepEqual(sample.layoutSignals.counters, { empty: 0, once: 4, after: 0, invalid: 0 });
const testFiles = ['node-processor-fixture.js', 'run-node-processor.cjs', 'verify-node-processor.cjs', 'run-node-processor-regressions.cjs', 'native-node-events-fixture.js', 'component-ui-fixture.js', 'run-component-release-rollback.cjs'];
const sourceFiles = [...cppFiles, 'native/.clang-format', 'native/CMakeLists.txt', probeFile, 'cocos/scene-graph/node-event-processor.jsb.ts', 'cocos/scene-graph/node-event-processor.legacy.ts', ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, runtimePredecessor: 'e6bb298912', formatCommit: '84f7a02b36', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'NodeEventProcessor listener methods, adapter bodies and dispatch callbacks execute in C++; script emit retains raw Symbol and BigInt arguments',
    nodeProcessorListenerMethodsGate: true, nodeProcessorAdaptersGate: true, nodeCallbackWrapperGate: true, rawNodeEmitGate: true,
    rawReceiverAndExceptionGate: true, actualApplyGate: true, earlyAPIOverrideGate: true, listenerMigrationGate: true, detachedCycleGate: true, nodeProcessorScopesEngineJSZeroGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    publicNodeEventAPIsGate: false, nodeProcessorConstructorGate: false, remainingNodeProcessorMethodsGate: false, pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false,
    callbackModuleBootstrapGate: false, selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing _installEventPrototype length-4 slot accepts processor/descriptors metadata; old one-to-three arguments remain valid; NodeEventProcessor is not exported',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualCalibration, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['Fourteen listener-related prototype entries and ten adapter methods are native; public Node event wrappers, processor constructor and other shared processor methods still require migration',
        'ON/getter/before/old compare 43 scopes; ON/getter/old restart the VM. OFF/components-only run a portable events subset without instrumented operation scopes; they retain the original TS processor',
        'Node signals subscribed entries drop 10 to 5; once drops 8 to 4; layout once drops 4 to 2. Empty/removed/completed/invalid-target remain zero. This is not a CPU/allocation/GC performance claim',
        'Actual callee/apply/getter/property and exception ordering remains observable. Native emit retains raw Symbol/BigInt values; before/old calibrated legacy conversion loses them',
        'Private function data and adapter pairs do not add per-listener global roots; detached node/callback/adapter cycles collect; singleton metadata is released at VM cleanup',
        'Shared pools/bootstrap, View/window/DOM/settings/clock, source constructors, source/Input ownership, remaining devices and controls are unfinished',
        'No-VM core logs are inherited and explicitly not rerun; the prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance, physical Windows touch, other platform/backend or complete internal hiding claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_NODE_PROCESSOR_VERIFIED', output);
