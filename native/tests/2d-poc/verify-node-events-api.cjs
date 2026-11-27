'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '47132f163d', predecessorFile = 'docs/acceptance/native-2d-20261128/native-node-processor.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-events-api-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'node-events-api-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'node-events-api-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'node-processor-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'node-processor-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}


const source = fs.readFileSync(path.join(directory, 'node-events-api-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const direct = {}, residualCalibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), disabled = ['OFF', 'components-only'].includes(name), override = name === 'getter';
    const value = checked(name, 'node-events-api', name === 'before' ? previousPlayer : players[disabled ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
        assert.deepEqual(sample.signatures, Array.from({ length: 9 }, (_, i) => native && !(override && i >= 7)));
        assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.late, native ? 1 : 0); assert.equal(sample.getterNotProbed, true);
        if (!disabled) assert.equal(sample.collected, true);
        assert.equal(sample.observations.length, 35);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * 35);
}
assert.equal(direct.OFF.samples[0].collected, direct['components-only'].samples[0].collected);
for (const name of ['ON', 'getter']) for (const record of direct[name].records) assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
for (const operation of ['on', 'emit', 'off', 'signalOn:0', 'maskTargetOff', 'maskGet']) {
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'node-events-api-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=6'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'node-events-api-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}

const pointerFacadeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('pointer-facade-' + name, 'pointer-facade'); pointerFacadeProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.pointerFacadeProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeProcessorProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-processor-' + name, 'node-processor'); nodeProcessorProfiles[name] = value;
    for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases); assert.deepEqual(sample.raw, { symbol: true, large: true }); }
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; public event API bodies and mask accessors use the existing C++ node state and signal registration functions', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'native/CMakeLists.txt', 'cc.config.json', 'cocos/scene-graph/node-event-processor.ts', 'cocos/scene-graph/node-event-processor.jsb.ts'), '');
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(['cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-events.legacy.ts'].includes(file), file);
const thin = fs.readFileSync('cocos/scene-graph/node.jsb.ts', 'utf8'), previousThin = git('show', parent + ':cocos/scene-graph/node.jsb.ts');
const begin = 'const REGISTERED_EVENT_MASK_TRANSFORM_CHANGED', end = 'nodeProto.pauseSystemEvents';
const legacy = fs.readFileSync('cocos/scene-graph/node-events.legacy.ts', 'utf8').replace(/\r\n/g, '\n');
const normalizeBlankLines = text => text.replace(/^[\t ]+$/gm, '').trim();
assert.equal(normalizeBlankLines(legacy.slice(legacy.indexOf(begin), legacy.lastIndexOf('\n}'))), normalizeBlankLines(previousThin.slice(previousThin.indexOf(begin), previousThin.indexOf(end))));
const newBlock = thin.slice(thin.indexOf('const REGISTERED_EVENT_MASK_LAYER_CHANGED'), thin.indexOf(end));
assert.ok(newBlock.includes('._installNativeShell?.length === 2') && newBlock.includes('{ prototype: nodeProto }'));
assert.doesNotMatch(newBlock, /\bfor\s*\(|\bwhile\s*\(|function|=>/);
const expectedThin = previousThin.replace(previousThin.slice(previousThin.indexOf(begin), previousThin.indexOf(end)), newBlock)
    .replace("import { installNodeTransformViews } from './node-local-transform.jsb';", "import { installNodeTransformViews } from './node-local-transform.jsb';\nimport { installLegacyNativeNodeEvents } from './node-events.legacy';")
    .replace('    jsb.Node._installNativeShell(getters);', "    if (nativeNodeEvents) jsb.Node._installNativeShell(getters, {\n        mask: Object.getOwnPropertyDescriptor(nodeProto, '_eventMask'),\n    });\n    else jsb.Node._installNativeShell(getters);");
assert.equal(thin.replace(/\r\n/g, '\n').trimEnd(), expectedThin.replace(/\r\n/g, '\n').trimEnd());
const cppFiles = ['jsb_node_events.cpp', 'jsb_node_events.h', 'jsb_node_shell.cpp', 'jsb_scene_manual.cpp', 'NativeCallbackTarget.cpp', 'jsb_pointer_dispatcher.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) { const value = fs.readFileSync(file, 'utf8'); assert.deepEqual(registrations(value), registrations(git('show', parent + ':' + file))); }
for (const file of ['jsb_node_events.cpp', 'jsb_node_shell.cpp', 'NativeCallbackTarget.cpp', 'jsb_pointer_dispatcher.cpp']) assert.doesNotMatch(fs.readFileSync('native/cocos/bindings/manual/' + file, 'utf8'), /unique_ptr|shared_ptr|evalString|compileScript/);
const changes = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(changes, /unique_ptr|shared_ptr|evalString|compileScript/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.ok(web.includes('class NodeEventProcessor')); assert.ok(!web.includes('installLegacyNativeNodeEvents'));
assert.deepEqual(predecessor.regressions['node-events'].signalEntries, { empty: 0, subscribed: 5, removed: 0, once: 4, complete: 0 });
for (const sample of predecessor.cameras.ON.ui) assert.deepEqual(sample.layoutSignals.counters, { empty: 0, once: 2, after: 0, invalid: 0 });
const testFiles = ['node-events-api-fixture.js', 'run-node-events-api.cjs', 'verify-node-events-api.cjs', 'run-node-events-api-regressions.cjs', 'native-node-events-fixture.js', 'component-ui-fixture.js', 'run-component-release-rollback.cjs'];
const sourceFiles = [...cppFiles, 'native/.clang-format', 'native/CMakeLists.txt', probeFile, 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-events.legacy.ts', ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, runtimePredecessor: '92a616d303', formatCommit: '47132f163d', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Seven public Node event API bodies and event-mask accessors execute in C++; default signal registration calls the original C++ handlers directly',
    publicNodeEventAPIBodiesGate: true, nodeEventMaskAccessorsGate: true, directSignalRegistrationGate: true,
    rawReceiverAndExceptionGate: true, actualProcessorAndMaskGetterGate: true, signalCompoundAssignmentOrderGate: true, detachedCycleGate: true, nodeAPIScopesEngineJSZeroGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    publicNodeEventAPIsGate: false, nodeShellLazyViewsGate: false, nodeProcessorConstructorGate: false, remainingNodeProcessorMethodsGate: false, pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false,
    callbackModuleBootstrapGate: false, selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing _installNativeShell length-2 slot accepts optional Node prototype/mask-descriptor metadata; original one-argument shell setup remains valid; no event processor class export',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualCalibration, nodeProcessorProfiles, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['Only public Node event API bodies and mask accessors migrate; native-created shells still initialize processor/UI/math views through existing TS lazy getters, so the full public event API gate remains false',
        'Each of six combinations compares 35 scopes; ON/getter/old each restart the VM. Real Node lazy views are established before the measured operations; this does not sign off node or processor construction',
        'Before-player default on/emit/off and signal/mask operations execute old engine functions; new default/getter operations execute no engine JS. No CPU/allocation/GC improvement claim',
        'Existing node signal entries remain subscribed 5/once 4; layout once remains 2; empty/removed/completed/invalid-target remain zero and callback order is retained',
        'Actual processor/property/callee order, fixed forwarding arity/default capture, raw Symbol/BigInt, exception identity and register-then-compound-reread semantics are preserved',
        'Seven public API names are unchanged; native signal callback pointers remain C++ only. Existing private initialization slots remain transitional, not fully hidden',
        'Shared pools/bootstrap, View/window/DOM/settings/clock, source and processor constructors, source/Input ownership, remaining devices and controls are unfinished',
        'No-VM core checks are inherited and explicitly not rerun; the prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance, physical Windows touch, other platform/backend or complete internal hiding claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_NODE_EVENTS_API_VERIFIED', output);
