'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'd4ebd9f2c3', predecessorFile = 'docs/acceptance/native-2d-20261127/native-window-notify.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'eventify-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'eventify-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'eventify-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'window-notify-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'window-notify-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}
const source = fs.readFileSync(path.join(directory, 'eventify-data/src/cocos-js/cc.js'), 'utf8');
const observed = text => text.replace('const screenAdapter = new ScreenAdapter();', 'const screenAdapter = new ScreenAdapter();\n globalThis.__eventifyAdapter = screenAdapter;').replace('legacyCC.screen = screen;', 'legacyCC.screen = screen;\n globalThis.__eventifyLegacy = legacyCC;');
const observedSource = observed(source), observedHash = crypto.createHash('sha256').update(observedSource).digest('hex');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const normalize = record => engineFunctions(record).map(fn => ({ name: fn.functionName, body: observedSource.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset).replace(/\s/g, ''), count: fn.ranges[0].count }));
const direct = {};
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old', 'getter']) {
    const native = ['ON', 'getter'].includes(name), override = name === 'getter';
    const value = checked(name, 'eventify', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    const text = name === 'old' ? observed(fs.readFileSync(path.join(directory, 'window-notify-data/src/cocos-js/cc.js'), 'utf8')) : observedSource;
    assert.equal(value.observedEngineJS, crypto.createHash('sha256').update(text).digest('hex'));
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name);
        assert.deepEqual(sample.storage, { fresh: native, setter: false, custom: false, ownField: false, nativeSuper: native });
        assert.deepEqual(sample.signatures, Array.from({ length: 9 }, (_, i) => native && !(override && i === 8)));
        assert.equal(sample.collected, native); assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.getterNotProbed, true);
        if (native) assert.equal(sample.hidden, true);
        assert.equal(sample.observations.length, override ? 46 : 47);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (override ? 46 : 47));
}
const invokerResidual = normalize(direct.before.records.find(record => record.operation === 'invokerConstruct'));
assert.deepEqual(invokerResidual.map(fn => [fn.name, fn.count]), [['createMap', 1], ['CallbacksInvoker', 1]]);
for (const name of ['ON', 'getter']) for (const record of direct[name].records) {
    if (record.operation === 'invokerConstruct') assert.deepEqual(normalize(record), invokerResidual);
    else assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
}
for (const name of ['before', 'OFF', 'components-only', 'old']) {
    assert.deepEqual(engineFunctions(direct[name].records.find(record => record.operation === 'factory')).map(fn => fn.functionName), ['Eventify']);
    assert.deepEqual(engineFunctions(direct[name].records.find(record => record.operation === 'construct')).map(fn => fn.functionName), ['createMap', 'Eventified']);
}
const windowProfiles = {}, policyProfiles = {}, coordination = {}, palProfiles = {}, facadeProfiles = {}, sourceMethodProfiles = {};
for (const name of ['window', 'window-getter']) {
    const value = checked(name, 'window-notify'); windowProfiles[name] = value;
    for (const sample of value.samples) {
        const common = structuredClone(sample.cases), previous = structuredClone(predecessor.direct.ON.samples[0].cases); delete common.collected; delete previous.collected;
        assert.deepEqual(common, previous); assert.equal(sample.cases.collected, true); assert.equal(sample.observations.length, name.endsWith('getter') ? 51 : 52);
    }
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
}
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
assert.deepEqual(regressions['node-events'].signalEntries, { empty: 0, subscribed: 10, removed: 0, once: 16, complete: 0 });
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
for (const sample of cameras.ON.ui) assert.deepEqual(sample.layoutSignals.counters, { empty: 0, once: 8, after: 0, invalid: 0 });
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const launch of rollback.launches) {
    assert.equal(launch.vmRuns, launch.option === 'ON' ? 2 : 1);
    assert.deepEqual(launch.layoutSignals, launch.option === 'ON' ? { direct: true, counters: { empty: 0, once: 8, after: 0, invalid: 0 } } : { direct: false, counters: {} });
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'eventify-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}

const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=5'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'eventify-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; Eventify uses the private V8 callback kernel', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'native/CMakeLists.txt', 'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'cocos/ui/view.ts', 'cocos/ui/view.legacy.ts', 'cocos/ui/widget-manager.ts', 'cocos/game/director.ts', 'cocos/core/event/eventify.ts', 'cocos/core/event/callbacks-invoker.ts'), '');
const versionFiles = ['cocos/core/platform/screen.jsb.ts', 'cocos/input/native/mouse-input.js', 'cocos/input/native/screen-adapter.js', 'cocos/input/native/touch-input.js', 'cocos/input/pointer-source.jsb.ts', 'cocos/ui/view.jsb.ts'];
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok([...versionFiles, 'cocos/core/event/eventify.jsb.ts', 'cocos/core/event/eventify.legacy.ts'].includes(file), file);
for (const file of versionFiles) {
    const value = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), previous = git('show', parent + ':' + file);
    if (file.endsWith('view.jsb.ts')) assert.equal(value.trim(), previous.replace('setup?.length === 7)', '(setup?.length === 7 || setup?.length === 8))'));
    else assert.equal(value.trim(), previous.replace(/(\w+)\?\.length === 7/, (_, name) => name + '?.length === 7 || ' + name + '?.length === 8'));
}
const normalizeText = text => text.replace(/\r\n/g, '\n').trim();
assert.equal(normalizeText(fs.readFileSync('cocos/core/event/eventify.legacy.ts', 'utf8')), normalizeText(git('show', parent + ':cocos/core/event/eventify.ts')));
const thin = fs.readFileSync('cocos/core/event/eventify.jsb.ts', 'utf8');
assert.doesNotMatch(thin, /\bfor\s*\(|\bwhile\s*\(|\bclass\s|Object\.defineProperty|\.apply\(|createMap\(/);
assert.ok(thin.includes("native ? jsb.Eventify : LegacyEventify") && thin.includes("Object.getOwnPropertyDescriptors(CallbacksInvoker.prototype)"));
const config = fs.readFileSync('cc.config.json', 'utf8'), previousConfig = git('show', parent + ':cc.config.json');
assert.equal(config.replace('                "cocos/core/event/eventify.ts": "cocos/core/event/eventify.jsb.ts",\n', '').trim(), previousConfig);
const cppFiles = ['NativeCallbackTarget.cpp', 'NativeCallbackTarget.h', 'NativeCallbackStorage.cpp', 'NativeCallbackStorage.h', 'jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) { const value = fs.readFileSync(file, 'utf8'); assert.doesNotMatch(value, /unique_ptr|shared_ptr|evalString|compileScript/); assert.deepEqual(registrations(value), registrations(git('show', parent + ':' + file))); }
const nativeTarget = fs.readFileSync(cppFiles[0], 'utf8');
assert.ok(nativeTarget.includes('scope->CreateDataProperty(context(), key("Eventify"), factory)'));
assert.ok(fs.readFileSync(cppFiles[4], 'utf8').includes('state.args()[1].toString() == "eventify"'));
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.ok(web.includes('function Eventify') && web.includes('class View ')); assert.ok(!web.includes('typeof jsb.Eventify') && !web.includes('const factory = native ? jsb.Eventify'));
const testFiles = ['eventify-fixture.js', 'run-eventify.cjs', 'verify-eventify.cjs', 'run-event-target.cjs', 'native-node-events-fixture.js', 'component-ui-fixture.js', 'run-component-release-rollback.cjs', 'source-methods-fixture.js', 'source-dispatch-fixture.js', 'source-setup-fixture.js', 'screen-services-fixture.js', 'screen-facade-fixture.js', 'view-adapt-fixture.js', 'view-policy-fixture.js', 'window-notify-fixture.js'];
const sourceFiles = [...cppFiles, ...versionFiles, 'cc.config.json', 'native/.clang-format', 'native/CMakeLists.txt', probeFile, 'cocos/core/event/eventify.jsb.ts', 'cocos/core/event/eventify.legacy.ts', ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-27', parent, platform: 'Windows MSVC x64 / V8 / Release', status: 'Generic Eventify factory, mixin and derived construction execute in C++; default instances own private callback storage',
    eventifyFactoryGate: true, eventifiedConstructorBodyGate: true, eventifyMixinGate: true, freshMethodIdentityGate: true, defaultPrivateCallbackStorageGate: true,
    callbackCycleGate: true, rawDelegationGate: true, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    fullEventifyGate: false, callbacksInvokerConstructorGate: false, selectedBaseConstructorsNativeGate: false, callbackModuleBootstrapGate: false,
    nativeViewGate: false, nativeViewConstructorGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false, fullScreenServicesGate: false,
    sourceConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false, fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: ['jsb.Eventify'],
    bootstrapProtocol: 'Existing _installPointerSources length 8 accepts Eventify prototype/descriptor metadata; no new private initialization entry; legacy fallback for old players and old bundles',
    players, previousPlayer, engineJS, observedEngineJS: observedHash, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, invokerResidual, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['Only the existing public Eventify factory is newly bound; callback storage, constructors and method tags remain VM-private without new exported implementation classes',
        'The actual selected base constructor still executes; public CallbacksInvoker construction and callback module/pool bootstrap remain TS and are not accepted as Native',
        'Default fresh instances and composition over native EventTarget use private callback tables; user setters, Proxy receivers and custom Object.create preserve actual writes and identities',
        'Native active callback owner/class/fresh-method cycles collect; old TS/OFF paths retain the same cycle. Source suggests the original Pool.alloc retained slot; no GC pause or allocation gain is claimed',
        'View/strategy own constructors/state, remaining View APIs, Widget module INIT listener, window.resize/DOM, settings, diagnostics/clock and source/Input ownership remain pending',
        'Window getter regression now invokes a selected user wrapper around native emit; the prior batch intentionally selected the old TS emit',
        'Node signal once-removal still uses its existing JSB wrapper: four calls to now-native globalCallbacksInvoker.emit raise counted API entries from 12 to 16; layout signal once counts similarly change from 6 to 8. Exact callback order is unchanged and no empty/subscription-removal entry is added',
        'Coverage offsets and bodies use the copied bundle with both observation insertions; no-VM core logs are inherited and explicitly not rerun',
        'Prior unexplained 0xC0000008 diagnostic startup failure remains open; no full window/input/whole-frame/default promotion, physical touch, other platforms or performance claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_EVENTIFY_VERIFIED', output);
