'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '058c4126a7', predecessorFile = 'docs/acceptance/native-2d-20261128/native-director-api.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'scene-runtime-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'scene-runtime-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'director-api-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'scene-runtime-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'director-api-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS);
assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) {
        if (field === 'probe') assert.equal(value[field], probe, name);
        else assert.ok(Object.values(testSources).includes(value[field]), name + ':' + field);
    }
    return value;
}
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, testSources['native/tests/2d-poc/scene-runtime-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-scene-runtime.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, behavior: true }); assert.equal(sample.collected, true);
        assert.equal(sample.observations.length, portable ? 24 : 27);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    if (native) assert.equal(value.samples[0].observations.length, 27);
    if (name === 'before' || name === 'old') {
        calibration[name] = Object.fromEntries(value.records.map(record => { const execution = scripts(record); assert.ok(execution.length > 0, name + ':' + record.operation); return [record.operation, execution]; }));
    }
}
const engineSource = fs.readFileSync(path.join(directory, 'scene-runtime-data/src/cocos-js/cc.js'), 'utf8');
const residualOperations = new Set(['sceneDeserializeHandoff', 'sceneFirstPreparation', 'sceneLoadErrorCallback', 'sceneLoadMissing', 'sceneLoadBusy', 'scenePreloadMissing', 'sceneRealTransition', 'sceneRealRelease', 'sceneQueuedRegister', 'sceneQueuedDelivery', 'sceneQueuedCancel']);
const sourceCounts = record => {
    const map = new Map(), attribution = [];
    for (const script of record.scripts.filter(value => value.url !== 'main.js')) {
        assert.equal(script.url, 'src/cocos-js/cc.js');
        for (const fn of script.functions) {
            const source = engineSource.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset), sha256 = crypto.createHash('sha256').update(source).digest('hex');
            const count = fn.ranges[0].count; map.set(sha256, (map.get(sha256) || 0) + count);
            attribution.push({ name: fn.functionName, count, sha256, source: source.slice(0, 240) });
        }
    }
    return { map, attribution };
};
const residuals = {}, runtimeZeroOperations = direct.ON.samples[0].observations.filter(name => !residualOperations.has(name)); assert.equal(runtimeZeroOperations.length, 16);
for (const name of ['ON', 'getter']) for (const record of direct[name].records) {
    const observed = sourceCounts(record), before = sourceCounts(direct.before.records.find(value => value.operation === record.operation));
    if (!residualOperations.has(record.operation)) assert.deepEqual(observed.attribution, [], name + ':' + record.operation);
    else {
        assert.ok(observed.attribution.length > 0); (residuals[name] ||= {})[record.operation] = observed.attribution;
        for (const [sha256, count] of observed.map) assert.ok(before.map.has(sha256) && count <= before.map.get(sha256), name + ':' + record.operation + ':' + sha256);
    }
}
const inherited = {}, reducedExecution = {};
function compare(name, value, previous) {
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        const counts = record => {
            const values = new Map();
            for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; values.set(key, (values.get(key) || 0) + fn.count); }
            return values;
        };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name);
            const baseline = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(baseline.has(key) && count <= baseline.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}
for (const [name, prior] of Object.entries(predecessor.inherited)) {
    const previous = ['parent-before', 'parent-old'].includes(name) ? predecessor.inherited['parent-ON'] : prior;
    const portable = name === 'parent-OFF' || name === 'parent-components-only';
    const value = inherited[name] = checked(name, name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, previous);
}
for (const name of ['ON', 'getter']) {
    const value = inherited['director-' + name] = checked('director-' + name); compare('director-' + name, value, predecessor.direct[name]);
}
assert.equal(Object.keys(inherited).length, 109);
const scheduler = inherited['native-scheduler'];
for (const field of ['native', 'trace', 'priorities', 'perBandSnapshot', 'dynamicUpdate', 'mutation', 'live', 'bulk', 'exception', 'getterException', 'gcCycle', 'repeatForever', 'collisionTrace', 'corpus', 'nativeObject', 'systemOverride']) assert.deepEqual(scheduler[field], predecessor.inherited['native-scheduler'][field], 'native-scheduler:' + field);
assert.deepEqual(scheduler.entries, { initialized: 2, waiting: 2, due: 3, paused: 2, removed: 2 });
const componentTimers = inherited['component-timers'];
assert.deepEqual(componentTimers.counters, { disable: 0, enable: 0, changedKey: 0, userHooks: 10, replacementDisable: 0, replacementEnable: 0, assignedHook: 0, getterHook: 0 });
for (const [field, expected] of Object.entries(predecessor.inherited['component-timers'])) if (!['counters', 'player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(componentTimers[field], expected, 'component-timers:' + field);
const systems = inherited['native-systems'];
assert.deepEqual(systems.entries, { noops: 0, subscribed: 6, removed: 0 });
for (const [field, expected] of Object.entries(predecessor.inherited['native-systems'])) if (!['entries', 'player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(systems[field], expected, 'native-systems:' + field);
const execution = inherited['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const sample of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []);
}
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]);
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], predecessor.cameras[name][field], name + ':' + field);
}
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'scene-runtime-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['SCENE_RUNTIME_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'scene-runtime-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const combined = fs.readFileSync(path.join(directory, 'scene-runtime-regressions.log'), 'utf8');
assert.doesNotMatch(combined, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
const completedProfiles = [...combined.matchAll(/^SCENE_RUNTIME_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]);
assert.deepEqual(completedProfiles.slice().sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const inheritedReleaseAudit = { evidence: hash(predecessorFile), rerun: false, previous: predecessor.bootstrapSchedulerReleaseAudit,
    currentRegressions: ['director-ON', 'director-getter'], reason: 'Historical negative binary unchanged; current inherited Director profiles recheck release in both VMs' };
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp'];
const thinFiles = ['cocos/game/director.jsb.ts', 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/scene.jsb.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cppFiles.slice().sort());
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'cc.config.json', 'exports', 'pal', 'cocos/core/scheduler.ts', 'cocos/core/scheduler.legacy.ts', 'cocos/core/system.ts', 'cocos/game/director.ts', 'cocos/scene-graph/node.ts', 'cocos/scene-graph/scene.ts', 'cocos/core/utils/jsb-utils.ts'), '');
const changedTS = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal').split(/\r?\n/)].filter(Boolean));
assert.deepEqual([...changedTS].sort(), thinFiles.slice().sort());
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let shell = normalize(fs.readFileSync(file, 'utf8'));
    if (file.endsWith('/director.jsb.ts')) shell = shell.replace("import { Director, director, DirectorEvent } from './director';", "import { Director, director } from './director';").replace("import { warnID, assertID, errorID, error } from '../core/platform/debug';", "import { warnID, assertID } from '../core/platform/debug';")
        .replace('        scenes: { asset: SceneAsset, scene: Scene, events: DirectorEvent, manager: assetManager,\n            assert: assertID, warn: warnID, errorID, error },\n', '');
    else if (file.endsWith('/node.jsb.ts')) shell = shell.replace('            batch: { components: nativeComponentAPI, commit: commitComponents, sync: syncNodeValues, active: ACTIVE_ON, trs: TRANSFORMBIT_TRS, events: NodeEventType },\n', '');
    else shell = shell.replace('        loading: { load: oldLoad, expand: expandNestedPrefabInstanceNode, overrides: applyTargetOverrides,\n            children: updateChildrenForDeserialize, editor: EDITOR, test: TEST, assert },\n', '');
    assert.equal(shell, normalize(git('show', parent + ':' + file)), file);
}
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && !thinFiles.includes(file)) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; private Scheduler binding migration only', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [...cppFiles, ...thinFiles, 'native/.clang-format', probeFile, ...['scene-runtime-fixture.js', 'run-scene-runtime.cjs', 'run-scene-runtime-regressions.cjs', 'verify-scene-runtime.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 63, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    directorSceneEntryNativeGate: true, directorSceneCallbackAdapterNativeGate: true, directorSceneLoadControlNativeGate: true,
    nodeBatchControlNativeGate: true, sceneBatchControlNativeGate: true, nodeTransformSyncNativeGate: true, runtimeEntryScopesEngineJSZeroGate: true,
    allObservedScopesEngineJSZeroGate: false, serializationInJSBGate: true, rawPartialWriteErrorGate: true, delayedAndCanceledCallbackCollectionGate: true,
    prototypeGetterGate: true, releasedObjectsCollectedGate: true, scriptComponentActivationAdapterNativeGate: false,
    fullDirectorNativeGate: false, directorConstructorNativeGate: false, bundleLoadPipelineNativeGate: false, fullSchedulerNativeGate: false,
    schedulerDiagnosticNativeGate: false, schedulerNativeStateOwnershipGate: false, fullSystemNativeGate: false, systemConstructorNativeGate: false, fullIDGeneratorNativeGate: false,
    fullSceneTransitionEngineJSZeroGate: false, fullSceneCleanupGate: false, nativeReleaseManagerOwnershipGate: false, fullURLPipelineNativeGate: false,
    allInternalBindingsHiddenGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true,
    noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing directorScheduler adds scene/asset/event/diagnostic identities. Existing scene/nodeViews add load and batch metadata. Serialization helpers remain JSB functions; no new exported type, script entry or JSB algorithm',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    testSourceHashes: testSources, direct, calibration, inherited, reducedExecution, cameras, rollback, logs, inheritedReleaseAudit, residuals, runtimeZeroOperations, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['27 normal/getter scopes in two VMs: 16 isolated entry/control scopes execute no non-main script; 11 serialization/diagnostic/real-transition/actual-listener-registration scopes retain attributed engine scripts. Before/old compare 27; OFF/component-only cover 24',
        'Immediate/deferred/load/preload entry control and Director before/after adapters are native. Direct callback calls preserve arity, raw errors, current methods and ignored return values; Reflect.apply is not introduced at this adapter position',
        'Deferred callbacks retain scenes until delivery/cancel and release afterward. Real transitions compare lifecycle/events/launch order and release old Scene/Node/ScriptComponent wrappers; callbacks are not stored in global strict-method roots',
        'Scene load state and batch traversal are native. Existing Prefab expansion/target overrides, restored-component commits when pending and child-deserialization synchronization remain in JSB; C++ does not implement serialize/deserialize',
        'Default Node batch without pending restoration and transform synchronization execute native code. Scene parent/prefab/sibling-index views, ScriptComponent activation/destruction dispatch, Director event adapters and forceResizeAllWindows remain observed engine scripts',
        'Default Bundle loading/pipeline and diagnostics remain TS. Primitive error-log payload avoids inspector retention of Error stack contexts; thrown Symbol identity is tested separately',
        '109 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, type checking, 15 suites/115 Jest tests, unchanged HTML5 hash and one-file Cocos Native format checks are included',
        'No-VM core and historical bootstrap negative logs are inherited, not rerun. Historical 0xC0000008 startup risk, performance, Editor, non-JIT, other platforms/backends and physical touch remain unsigned',
        'Whole-frame, full scene transition zero-script, full pipeline/state ownership/internal hiding and default Director promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SCENE_RUNTIME_VERIFIED', output);
