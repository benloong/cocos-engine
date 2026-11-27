'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '8c06125f61', predecessorFile = 'docs/acceptance/native-2d-20261128/native-ui-transform-wrapper.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'component-state-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'component-state-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'component-state-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'ui-transform-wrapper-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'ui-transform-wrapper-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}
const source = fs.readFileSync(path.join(directory, 'component-state-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const bodies = record => engineFunctions(record).map(fn => ({ name: fn.functionName, body: source.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset).replace(/\s/g, ''), count: fn.ranges[0].count }));
const allEngineFunctions = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => ({ url: script.url, name: fn.functionName, count: fn.ranges[0].count })));
const direct = {}, residualCalibration = {}, remainingFieldCleanup = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), override = name === 'getter', bound = name !== 'OFF';
    const value = checked(name, 'component-state', name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        assert.equal(sample.bound, bound); assert.equal(sample.helpers, native); assert.equal(sample.collected, true); assert.equal(sample.getterNotProbed, true);
        assert.equal(sample.observations.length, native ? 44 : name === 'before' || name === 'old' ? 42 : bound ? 40 : 2);
        if (bound) assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
        else assert.deepEqual(sample.cases, { state: true });
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (native ? 44 : name === 'before' || name === 'old' ? 42 : bound ? 40 : 2));
}
for (const name of ['ON', 'getter']) {
    remainingFieldCleanup[name] = [];
    for (const record of direct[name].records) {
        const functions = allEngineFunctions(record);
        if (record.operation === 'defaultFieldCleanup') {
            assert.ok(functions.some(fn => fn.name === 'compileDestruct') && functions.some(fn => fn.name === '_destruct'));
            assert.ok(functions.some(fn => fn.url === ''), 'generated destruct function is counted');
            remainingFieldCleanup[name].push(functions);
        } else assert.deepEqual(functions, [], name + ':' + record.operation);
    }
    assert.equal(remainingFieldCleanup[name].length, 2); assert.deepEqual(remainingFieldCleanup[name][0], remainingFieldCleanup[name][1]);
}
assert.deepEqual(remainingFieldCleanup.ON, remainingFieldCleanup.getter);
assert.deepEqual(direct.ON.samples[0].cases.nativeTypes, ['Sprite', 'Label', 'Graphics', 'Mask', 'RichText', 'UIOpacity', 'Camera', 'RenderRoot2D', 'Canvas', 'Widget']);
assert.deepEqual(direct.ON.samples[0].cases.cleanupOrder, ['pre', 'removed', 'fields']);
assert.match(direct.ON.samples[0].cases.defaultCleanupSource, /o\.payload=null/);
for (const operation of ['node:Sprite', 'enabled:Sprite', 'enable', 'customCleanup', 'releaseError', 'defaultFieldCleanup', 'requestDestroy']) {
    residualCalibration[operation] = bodies(direct.before.records.find(record => record.operation === operation));
    assert.ok(residualCalibration[operation].length > 0, operation);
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'component-state-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=5'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'component-state-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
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
    for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.nodeProcessorProfiles.ON.samples[0].cases); assert.deepEqual(sample.raw, { symbol: true, large: true }); }
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeAPIProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-events-api-' + name, 'node-events-api'); nodeAPIProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeAPIProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeRuntimeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-runtime-' + name, 'node-runtime'); nodeRuntimeProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeRuntimeProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeViewsProfiles = {}, remainingDependencies = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-views-' + name, 'node-views'); nodeViewsProfiles[name] = value; remainingDependencies[name] = {};
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeViewsProfiles.ON.samples[0].cases);
    for (const record of value.records) {
        if (['uiDuplicate', 'sceneApplyOverride'].includes(record.operation)) {
            const functions = bodies(record); assert.deepEqual(functions, predecessor.remainingDependencies.ON[record.operation]);
            remainingDependencies[name][record.operation] = functions;
        } else assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
    }
    assert.deepEqual(Object.keys(remainingDependencies[name]).sort(), ['sceneApplyOverride', 'uiDuplicate']);
    assert.equal(value.records.filter(record => record.operation === 'nativeFirstComponent').length, 2);
}

const uiWrapperProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('ui-transform-wrapper-' + name, 'ui-transform-wrapper'); uiWrapperProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; shared Component state and destruction-stage dispatch move to private native bindings', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'cc.config.json', 'pal', 'cocos/core/data/object.ts', 'cocos/scene-graph/component.ts', 'cocos/scene-graph/node-event-processor.ts', 'cocos/scene-graph/node-ui-properties.ts', 'cocos/scene-graph/node-runtime.legacy.ts'), '');
const thinFiles = ['cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/component.jsb.ts'];
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(thinFiles.includes(file), file);
const normalize = text => text.replace(/\r\n/g, '\n').trimEnd();
const prior = file => normalize(git('show', parent + ':' + file));
const current = file => normalize(fs.readFileSync(file, 'utf8'));
const uiMetadata = '        ui: { prototype: NodeUIProperties.prototype, descriptors: Object.getOwnPropertyDescriptors(NodeUIProperties.prototype), warnID },';
assert.equal(current(thinFiles[0]), prior(thinFiles[0]).replace(uiMetadata, uiMetadata + '\n        componentCleanup: { prototype: Component.prototype, descriptors: Object.getOwnPropertyDescriptors(Component.prototype) },'));
const oldState = [
    'if (jsb.Node._installNativeShell?.length === 5) {',
    '    jsb.Node._installNativeShell(undefined, { componentState: {',
    '        nativeNamespace: n2d, restoredNodes, activationState, nativeActivation, nativeFlagAccessors,',
    '    } });',
    '}',
].join('\n');
const newState = [
    'const nativeComponentState = jsb.Node._installNativeShell?.length === 5',
    '    ? jsb.Node._installNativeShell(undefined, { componentState: {',
    '        nativeNamespace: n2d, restoredNodes, activationState, nativeActivation, nativeFlagAccessors,',
    '        requestInstallers: true,',
    '    } }) : undefined;',
].join('\n');
const selected = [
    "if (typeof nativeComponentState?.installBoundState === 'function') {",
    '    installBoundState = nativeComponentState.installBoundState;',
    '    clearRestoredNode = nativeComponentState.clearRestoredNode;',
    '}',
    '',
].join('\n');
const exportLine = "export { assertScriptComponentBase } from '../core/utils/component-class.jsb';";
assert.equal(current(thinFiles[1]), prior(thinFiles[1]).replace(oldState, newState).replace(exportLine, selected + '\n' + exportLine));
const cppFiles = ['NativeNodeRuntime.cpp', 'NativeNodeRuntime.h', 'jsb_node_shell.cpp', 'jsb_scene_manual.cpp', 'jsb_module_register.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) assert.deepEqual(registrations(fs.readFileSync(file, 'utf8')), registrations(git('show', parent + ':' + file)));
const moduleRegistration = fs.readFileSync(cppFiles[4], 'utf8');
assert.ok(moduleRegistration.indexOf('se->addRegisterCallback(register_all_native2d);') < moduleRegistration.indexOf('return register_native_component_state_methods();'));
assert.ok(moduleRegistration.indexOf('return register_native_component_state_methods();') < moduleRegistration.indexOf('return register_native_batcher();'));
assert.doesNotMatch(fs.readFileSync(cppFiles[0], 'utf8'), /se::Class::create|unique_ptr|shared_ptr|evalString|compileScript/);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.ok(web.includes('class NodeEventProcessor')); assert.ok(!web.includes('requestInstallers'));
const testFiles = ['component-state-fixture.js', 'run-component-state.cjs', 'verify-component-state.cjs', 'run-component-state-regressions.cjs', 'run-component-release-rollback.cjs'];
const cmakeFile = 'native/CMakeLists.txt';
const cppPrefix = '$' + '{CWD}';
assert.equal(current(cmakeFile), prior(cmakeFile).replace('                        ' + cppPrefix + '/cocos/bindings/manual/NativeNodeRuntime.cpp', '                        ' + cppPrefix + '/cocos/bindings/manual/NativeNodeRuntime.cpp\n                        ' + cppPrefix + '/cocos/bindings/manual/jsb_module_register.cpp'));
const sourceFiles = [...cppFiles, cmakeFile, 'native/.clang-format', probeFile, ...thinFiles, ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, runtimePredecessor: 'e60e829089', formatCommit: '8c06125f61', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Shared Component bound-state install/restore helpers, destruction entry wrappers and preDestroy/release dispatch execute in C++; default field compiler/cleanup still executes engine scripts',
    allComponentBoundStateInstallersNativeGate: true, nativeRestoredNodeClearGate: true, componentDestructionEntryBodiesGate: true, componentDestructionStageDispatchGate: true,
    selectedScopesEngineJSZeroGate: true, allComponentStateScopesEngineJSZeroGate: false, nativeDefaultFieldCleanupGate: false, fullComponentWrapperCleanupGate: false,
    ownerSignalAndFinallyOrderGate: true, rawErrorAndFinallyPrecedenceGate: true, detachedComponentCycleGate: true,
    nativeUITransformFirstWrapperGate: true, nativeUITransformViewAccessorsGate: true, nativeUITransformSnapshotBodyGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    nativeDiagnosticOutputGate: false, sceneConstructorGate: false, nativeUIPropertiesMethodsGate: false, nativeUITransformPublicAPIGate: false,
    publicNodeEventAPIsGate: false, publicNodeAccessorsGate: false, nativeMathMethodsGate: false, remainingNodeProcessorMethodsGate: false,
    pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false, callbackModuleBootstrapGate: false,
    selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing length-5 _installNativeShell optionally returns private installer/clear functions when requestInstallers is true; old callers and old players retain their prior path',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualCalibration, remainingFieldCleanup, uiWrapperProfiles, nodeViewsProfiles, remainingDependencies, nodeRuntimeProfiles, nodeAPIProfiles, nodeProcessorProfiles, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['ON/getter compare 44 scopes per VM; before/old compare 42 without private installer-return scopes; components-only compares 40 without metadata-context probes; OFF compares two mounted-component enabled scopes',
        'ON/getter/old run two VMs. All six detached standalone components collect. OFF retains the original requirement to attach a TS component before writing enabled',
        'Each ON/getter VM has 43 scopes executing only main.js fixture/user functions; defaultFieldCleanup explicitly executes CCObject._destruct/compileDestruct, class metadata helpers and generated scripts with empty URL',
        'First default cleanup is not warmed: the actual Probe.__destruct__ source is retained in each sample and generated-script execution is counted. Default field cleanup remains a false gate',
        'Custom cleanup scopes exercise real player overrides; they do not substitute for the separately measured default path or prove complete built-in cleanup',
        'Original quiet component timer enable/disable zero-API baseline is preserved; other state/cleanup operations still use native V8 intrinsics, with no general zero-API-entry or CPU/allocation/GC claim',
        'ScriptInstance construction/ID setup, ScriptComponent callback adapter and other native component initializers/public wrappers still require migration',
        'UITransform 39 scopes and prior NodeViews first-component exposure remain zero engine JS; UI diagnostic warn functions and observable Scene apply remain measured dependencies',
        'Restore/cloning/serialization stays in JSB/TS with C++ owning mounted arrays; C++ does not serialize or deserialize',
        'Node signal entries remain subscribed 5/once 4; layout once remains 2; empty/removed/completed/invalid and sampled empty steady-state frame/gap remain zero',
        'No-VM core logs are inherited and not rerun; prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance, physical touch, other platform/backend or complete internal hiding claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_COMPONENT_STATE_VERIFIED', output);
