'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '5c391c6070', predecessorFile = 'docs/acceptance/native-2d-20261128/native-node-events-api.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-runtime-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'node-runtime-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'node-runtime-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'node-events-api-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'node-events-api-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}



const source = fs.readFileSync(path.join(directory, 'node-runtime-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const direct = {}, residualCalibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), override = name === 'getter';
    const value = checked(name, 'node-runtime', name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        if (portable) { assert.equal(sample.cases.views, true); assert.equal(sample.cases.constructor, true); assert.deepEqual(sample.cases.fields, direct.ON.samples[0].cases.fields); }
        else assert.deepEqual(sample.cases, direct.ON.samples[0].cases);
        assert.deepEqual(sample.shapes, Array(4).fill(native)); assert.equal(sample.constructorNative, native);
        assert.equal(sample.collected, true); assert.equal(sample.lazy, !portable); assert.equal(sample.portable, portable);
        assert.equal(sample.observations.length, portable ? 19 : 36);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (portable ? 19 : 36));
}
for (const name of ['ON', 'getter']) for (const record of direct[name].records) assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
for (const operation of ['newNode', 'firstProcessor', 'position', 'constructProcessor', 'enable', 'destroyProcessor', 'mathSuper']) {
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'node-runtime-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=8'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'node-runtime-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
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
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; processor construction and Node view initialization move to a binding-private service', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'cc.config.json', 'cocos/scene-graph/node-event-processor.ts', 'cocos/scene-graph/node-event-processor.jsb.ts', 'cocos/scene-graph/node-ui-properties.ts', 'cocos/scene-graph/node-local-transform.jsb.ts'), '');
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(['cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-runtime.legacy.ts'].includes(file), file);
const normalize = text => text.replace(/\r\n/g, '\n').replace(/^[\t ]+$/gm, '').trimEnd();
const previousThin = git('show', parent + ':cocos/scene-graph/node.jsb.ts'), thin = fs.readFileSync('cocos/scene-graph/node.jsb.ts', 'utf8'), legacy = fs.readFileSync('cocos/scene-graph/node-runtime.legacy.ts', 'utf8');
const ts = require('typescript'), parse = text => ts.createSourceFile('node.ts', text, ts.ScriptTarget.Latest, true);
function find(text, predicate) { const tree = parse(text); let result; const visit = node => { if (!result && predicate(node, tree)) result = node.getText(tree); node.forEachChild(visit); }; tree.forEachChild(visit); assert.ok(result); return normalize(result); }
for (const name of ['initializeNodeRuntimeViews', 'initializeNodeMathViews']) { const predicate = node => ts.isFunctionDeclaration(node) && node.name?.text === name; assert.equal(find(legacy, predicate), find(previousThin, predicate)); }
const classPredicate = node => ts.isClassDeclaration(node) && node.name?.text === 'NodeEventProcessor'; assert.equal(find(legacy, classPredicate), find(previousThin, classPredicate));
const ctorPredicate = (node, tree) => ts.isBinaryExpression(node) && node.left.getText(tree) === 'nodeProto._ctor' && ts.isFunctionExpression(node.right); assert.equal(find(legacy, ctorPredicate), find(previousThin, ctorPredicate));
const gettersPredicate = (node, tree) => ts.isForOfStatement(node) && node.expression.getText(tree) === 'runtimeFields'; assert.equal(find(legacy, gettersPredicate), find(previousThin, gettersPredicate));
const controlPredicate = (node, tree) => ts.isIfStatement(node) && node.expression.getText(tree) === "typeof jsb.Node._inputEnabled === 'function'"; assert.equal(find(legacy, controlPredicate), find(previousThin, controlPredicate));
assert.ok(thin.includes('nativeNodeRuntime = runtimeSetup?.length === 3') && thin.includes('nodeProto._ctor = nodeRuntime.ctor;') && thin.includes('Object.assign(getters, nodeRuntime.getters)'));
assert.ok(!thin.includes('class NodeEventProcessor extends') && !thin.includes('function initializeNodeRuntimeViews') && !thin.includes('function initializeNodeMathViews') && !thin.includes('for (const field of runtimeFields)'));
const cmakeFile = 'native/CMakeLists.txt', oldCMake = normalize(git('show', parent + ':' + cmakeFile));
const expectedCMake = oldCMake.replace('    cocos/bindings/manual/jsb_node_shell.cpp', '    cocos/bindings/manual/jsb_node_shell.cpp\n    cocos/bindings/manual/NativeNodeRuntime.h\n    cocos/bindings/manual/NativeNodeRuntime.cpp')
    .replace('                        ${CWD}/cocos/bindings/manual/jsb_node_shell.cpp', '                        ${CWD}/cocos/bindings/manual/jsb_node_shell.cpp\n                        ${CWD}/cocos/bindings/manual/NativeNodeRuntime.cpp');
assert.equal(normalize(fs.readFileSync(cmakeFile, 'utf8')), expectedCMake);
const cppFiles = ['NativeNodeRuntime.cpp', 'NativeNodeRuntime.h', 'jsb_node_shell.cpp', 'jsb_node_events.cpp', 'jsb_scene_manual.cpp', 'jsb_pointer_dispatcher.cpp', 'jsb_pointer_touch_state.cpp', 'NativeCallbackTarget.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) { const content = fs.readFileSync(file, 'utf8'); if (file.includes('NativeNodeRuntime.')) { assert.deepEqual(registrations(content), []); assert.doesNotMatch(content, /se::Class::create|unique_ptr|shared_ptr|evalString|compileScript/); } else assert.deepEqual(registrations(content), registrations(git('show', parent + ':' + file))); }
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n'); assert.doesNotMatch(additions, /unique_ptr|shared_ptr|evalString|compileScript/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8'); assert.ok(web.includes('class NodeEventProcessor')); assert.ok(!web.includes('createLegacyNodeRuntime'));
const testFiles = ['node-runtime-fixture.js', 'run-node-runtime.cjs', 'verify-node-runtime.cjs', 'run-node-runtime-regressions.cjs', 'node-events-api-fixture.js', 'run-component-release-rollback.cjs'];
const sourceFiles = [...cppFiles, 'native/.clang-format', cmakeFile, probeFile, 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/node-runtime.legacy.ts', 'tests/scene-graph/native-node-constructor.test.ts', ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, runtimePredecessor: 'd4595320d7', formatCommit: '5c391c6070', platform: 'Windows MSVC x64 / V8 / Release',
    status: 'Processor construction, Node _ctor, lazy UI/math/shared views and processor state adapters execute in a binding-private C++ service',
    nodeProcessorConstructorGate: true, nodeShellLazyViewsGate: true, nodeConstructorBodyGate: true, nativeMathViewConstructionGate: true, nodeChildrenViewAccessorsGate: true, nativeProcessorStateAdaptersGate: true,
    nativeRuntimeScopesEngineJSZeroGate: true, dynamicSuperAndNewTargetGate: true, actualDescriptorAndIteratorGate: true, rawExceptionAndPartialInitializationGate: true, detachedRuntimeCycleGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    publicNodeEventAPIsGate: false, publicNodeAccessorsGate: false, sceneConstructorGate: false, nativeUIPropertiesMethodsGate: false, nativeMathMethodsGate: false,
    remainingNodeProcessorMethodsGate: false, pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false,
    callbackModuleBootstrapGate: false, selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing _installNativeShell length-3 slot accepts runtime metadata and returns only processor/ctor/getters; one/two-argument setup and protocol-2 event metadata remain valid',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualCalibration, nodeAPIProfiles, nodeProcessorProfiles, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['ON/getter/before/old compare 36 scopes; ON/getter/old run two VMs. OFF/components-only compare 19 portable scopes with ordinary Vec3 data fields',
        'First access uses native-created wrappers; script new Node eagerly initializes views through the native _ctor, preserving original timing',
        'Default construction and view/state adapters execute no engine JS; native V8 intrinsics remain in initialization. No zero-API-entry, CPU/allocation/GC or startup-performance claim',
        'Public Node wrappers/accessors, UIProperties behavior, general Vec3/Quat methods, Scene ctor and remaining processor behavior still require migration',
        'Cloning/serialization retains the existing JSB/TS component restore boundary; C++ does not serialize. Complete public API/scene gates remain false',
        'Only fixed native methods, metadata and singleton getters are rooted globally; per-node masks/vector/coordinate closures use private V8 data and detached cycles collect',
        'Node signal entries remain subscribed 5/once 4; layout once remains 2; empty/removed/completed/invalid and sampled empty steady-state frame/gap remain zero',
        'Pools/bootstrap, View/window/DOM/settings/clock, source/Input ownership and remaining devices/controls are unfinished; existing internal exports remain transitional',
        'No-VM core logs are inherited and not rerun; prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance, physical touch, other platform/backend or complete internal hiding claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_NODE_RUNTIME_VERIFIED', output);
