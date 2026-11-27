'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '427838887c', predecessorFile = 'docs/acceptance/native-2d-20261128/native-node-runtime.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-views-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'node-views-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'node-views-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'node-runtime-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'node-runtime-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}
const source = fs.readFileSync(path.join(directory, 'node-views-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const bodies = record => engineFunctions(record).map(fn => ({ name: fn.functionName, body: source.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset).replace(/\s/g, ''), count: fn.ranges[0].count }));
const direct = {}, residualCalibration = {}, remainingDependencies = {};
const residualOperations = ['uiDuplicate', 'sceneApplyOverride', 'nativeFirstComponent'];
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), override = name === 'getter';
    const value = checked(name, 'node-views', name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
        assert.deepEqual(sample.signatures, Array(4).fill(native)); assert.deepEqual(sample.uiSignatures, Array(4).fill(native));
        assert.equal(sample.collected, true); assert.equal(sample.getterNotProbed, true);
        assert.equal(sample.observations.length, portable ? 43 : 45);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (portable ? 43 : 45));
}
for (const name of ['ON', 'getter']) {
    remainingDependencies[name] = {};
    for (const record of direct[name].records) {
        if (residualOperations.includes(record.operation)) {
            const functions = bodies(record); assert.ok(functions.length > 0, name + ':' + record.operation);
            if (remainingDependencies[name][record.operation]) assert.deepEqual(functions, remainingDependencies[name][record.operation]);
            remainingDependencies[name][record.operation] = functions;
        } else assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
    }
    assert.deepEqual(Object.keys(remainingDependencies[name]).sort(), [...residualOperations].sort());
}
for (const operation of ['componentClass', 'childAll', 'uiTransform', 'uiTransformBase', 'localOpacitySet', 'opacity', 'newScene', 'renderFirst', 'globals']) {
    const record = direct.before.records.find(record => record.operation === operation);
    residualCalibration[operation] = bodies(record); assert.ok(residualCalibration[operation].length > 0, operation);
}
assert.deepEqual(direct.ON.samples[0].cases.transformOrder, ['callee', 'call']);
assert.deepEqual(direct.ON.samples[0].cases.childOrder, ['callee', 'children', 'call']);
assert.deepEqual(direct.ON.samples[0].cases.instanceOrder, ['components', 'symbol', 'large']);
assert.deepEqual(direct.ON.samples[0].cases.opacityOrder, ['callee', 'call', 'set', 'get']);
assert.deepEqual(direct.ON.samples[0].cases.sceneApply, ['apply:get', 'apply']);
assert.deepEqual(remainingDependencies.ON, remainingDependencies.getter);
assert.deepEqual(remainingDependencies.ON.uiDuplicate.map(fn => [fn.name, fn.count]), [['warn', 1], ['', 1], ['warnID', 1]]);
assert.deepEqual(remainingDependencies.ON.sceneApplyOverride.map(fn => [fn.name, fn.count]), [['', 1]]);
assert.deepEqual(remainingDependencies.ON.nativeFirstComponent.map(fn => [fn.name, fn.count]), [['ValueType', 2], ['Vec2', 1], ['Size', 1], ['installBoundState', 1], ['', 1], ['', 1]]);
for (const operation of residualOperations) {
    const previousBodies = bodies(direct.before.records.find(record => record.operation === operation));
    for (const fn of remainingDependencies.ON[operation]) assert.ok(previousBodies.some(previous => previous.name === fn.name && previous.body === fn.body && previous.count === fn.count), operation + ':' + fn.name);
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'node-views-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=4'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'node-views-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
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
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; component queries, UI properties and Scene default construction move to private native bindings', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'cc.config.json', 'pal', 'cocos/scene-graph/node-event-processor.ts', 'cocos/scene-graph/node-event-processor.jsb.ts', 'cocos/scene-graph/node-ui-properties.ts', 'cocos/scene-graph/node-local-transform.jsb.ts', 'cocos/scene-graph/node-runtime.legacy.ts'), '');
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(['cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/scene.jsb.ts'].includes(file), file);
const normalize = text => text.replace(/\r\n/g, '\n').trimEnd();
let expectedThin = normalize(git('show', parent + ':cocos/scene-graph/node.jsb.ts'))
    .replace('errorID, getError }', 'errorID, getError, warnID }')
    .replace('getClassByName, isChildClassOf }', 'getClassByName, isChildClassOf, _nameToClass }')
    .replace('const nativeNodeRuntime = runtimeSetup?.length === 3;', 'const nativeNodeRuntime = runtimeSetup?.length === 3 || runtimeSetup?.length === 4;')
    .replace('let serializingNode: Node | undefined;', 'const serializationState: { node: Node | undefined } = { node: undefined };')
    .replace(/\bserializingNode\b/g, 'serializationState.node')
    .replace("        children: Object.getOwnPropertyDescriptor(nodeProto, '_children'),", [
        "        children: Object.getOwnPropertyDescriptor(nodeProto, '_children'),",
        '        nodeViews: { type: Node, descriptors: Object.getOwnPropertyDescriptors(nodeProto),',
        '            staticDescriptors: Object.getOwnPropertyDescriptors(NodeCls), classRegistry: _nameToClass, serialization: serializationState },',
        '        ui: { prototype: NodeUIProperties.prototype, descriptors: Object.getOwnPropertyDescriptors(NodeUIProperties.prototype), warnID },',
    ].join('\n'));
assert.equal(normalize(fs.readFileSync('cocos/scene-graph/node.jsb.ts', 'utf8')), expectedThin);
const expectedScene = normalize(git('show', parent + ':cocos/scene-graph/scene.jsb.ts')) + '\n\n' + [
    'if (jsb.Node._installNativeShell?.length === 4) {',
    '    jsb.Node._installNativeShell(undefined, { scene: {',
    '        prototype: sceneProto, descriptors: Object.getOwnPropertyDescriptors(sceneProto), node: Node,',
    '    } });',
    '}',
].join('\n');
assert.equal(normalize(fs.readFileSync('cocos/scene-graph/scene.jsb.ts', 'utf8')), expectedScene);
const cppFiles = ['NativeNodeRuntime.cpp', 'NativeNodeRuntime.h', 'jsb_node_shell.cpp', 'jsb_scene_manual.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) {
    const content = fs.readFileSync(file, 'utf8'); assert.deepEqual(registrations(content), registrations(git('show', parent + ':' + file)));
    if (file.includes('NativeNodeRuntime.')) assert.doesNotMatch(content, /se::Class::create|unique_ptr|shared_ptr|evalString|compileScript/);
}
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.ok(web.includes('class NodeEventProcessor')); assert.ok(!web.includes('createLegacyNodeRuntime'));
const testFiles = ['node-views-fixture.js', 'run-node-views.cjs', 'verify-node-views.cjs', 'run-node-views-regressions.cjs', 'node-events-api-fixture.js', 'run-component-release-rollback.cjs'];
const sourceFiles = [...cppFiles, 'native/.clang-format', probeFile, 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/scene.jsb.ts', ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Default Node component queries/shared accessors, UI properties and Scene construction execute in existing private C++ service; three measured engine dependencies remain',
    nativeNodeQueryBodiesGate: true, mixedNativeScriptQueryIdentityGate: true, defaultComponentSnapshotReadGate: true,
    nodeSharedViewAccessorsGate: true, nativeUIPropertyDefaultBodiesGate: true, sceneDefaultConstructorBodyGate: true, sceneGlobalRenderAccessorsGate: true,
    selectedScopesEngineJSZeroGate: true, allNodeViewsScopesEngineJSZeroGate: false, actualCalleeAndRawValueGate: true, detachedViewCycleGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    nativeUITransformFirstWrapperGate: false, nativeDiagnosticOutputGate: false, sceneConstructorGate: false, nativeUIPropertiesMethodsGate: false,
    publicNodeEventAPIsGate: false, publicNodeAccessorsGate: false, nativeMathMethodsGate: false, remainingNodeProcessorMethodsGate: false,
    pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false, callbackModuleBootstrapGate: false,
    selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing _installNativeShell length-4 protocol accepts Node query/UI/Scene descriptor metadata; length-3/2/one-argument setup remains compatible',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualCalibration, remainingDependencies, nodeRuntimeProfiles, nodeAPIProfiles, nodeProcessorProfiles, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['ON/getter/before/old compare 45 scopes; ON/getter/old run two VMs. OFF/components-only compare 43 scopes, excluding native-created widget component exposure',
        'Each ON/getter VM executes no engine JS in 42 scopes; uiDuplicate, sceneApplyOverride and nativeFirstComponent explicitly retain measured engine functions',
        'Duplicate UI assignment preserves warnID/warn/formatter (one each); diagnostic output remains a dependency and is not signed as native',
        'Observable Node _ctor/apply overrides use original Scene wrapper to preserve real strict Arguments identity; complete Scene constructor gate remains false',
        'Native-created UITransform is queried without a warmed component wrapper; first exposure still runs installBoundState, generic UI ctor, initializer, Size, Vec2 and ValueType. First-wrapper gate remains false',
        'Pending component restore, cloning and serialization return through original JSB/TS boundary; C++ does not serialize or deserialize',
        'Native V8 intrinsics remain in queries/construction; no zero-API-entry, CPU/allocation/GC or startup-performance claim',
        'All six detached Node/UI cycles collect; fixed method identities/metadata only are globally rooted, with existing native component ownership retained',
        'Node signal entries remain subscribed 5/once 4; layout once remains 2; empty/removed/completed/invalid and sampled empty steady-state frame/gap remain zero',
        'Remaining Node/processor/math wrappers, native component first wrapping, bootstrap/View/window/DOM/settings/clock, source/Input ownership and remaining devices/controls are unfinished',
        'No-VM core logs are inherited and not rerun; prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance, physical touch, other platform/backend or complete internal hiding claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_NODE_VIEWS_VERIFIED', output);
