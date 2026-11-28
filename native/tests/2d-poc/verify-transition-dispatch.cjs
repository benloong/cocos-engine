'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'a081a1663f', predecessorFile = 'docs/acceptance/native-2d-20261128/native-scene-runtime.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'transition-dispatch-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'transition-dispatch-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'scene-runtime-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'transition-dispatch-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'scene-runtime-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS);
assert.equal(engineJS, hash(path.join(directory, 'transition-dispatch-engine/cc.js'))); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, testSources['native/tests/2d-poc/transition-dispatch-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-transition-dispatch.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) { assert.deepEqual(sample.cases, { native, behavior: true }); assert.equal(sample.collected, true); assert.equal(sample.observations.length, native ? 20 : 13); }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    if (native) for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    if (name === 'before' || name === 'old') calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const name of ['eventRegister', 'eventEmit', 'eventRemove', 'eventReentrant', 'eventActualApply', 'eventError', 'eventInvalidTarget', 'eventTypeConversion', 'nodeRuntimeViews', 'componentActivation', 'componentActivationError', 'componentDestroy']) assert.ok(calibration.before[name].length > 0, 'positive previous-player attribution:' + name);
const inherited = {}, reducedExecution = {}, nativeCallEntryChanges = {};
function compare(name, value, previous) {
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else if (name === 'node-touch') {
            // This probe counts V8 BeforeCallEntered, including native functions.
            // The native active setter now invokes the actual setActive through
            // the V8 API; the old setter body is absent from script execution.
            const normalized = JSON.parse(JSON.stringify(value.samples));
            assert.equal(normalized.length, 2);
            for (const [index, sample] of normalized.entries()) {
                assert.equal(previous.samples[index].counts.disable, 122); assert.equal(sample.counts.disable, 123);
                sample.counts.disable -= 1;
                assert.deepEqual(scripts(value.records.find(record => record.operation === 'disable')), []);
                assert.deepEqual(scripts(previous.records.find(record => record.operation === 'disable')), [{ url: 'src/cocos-js/cc.js', functions: [{ name: 'set', count: 1 }] }]);
            }
            assert.deepEqual(normalized, previous.samples, name);
            nativeCallEntryChanges[name] = { operation: 'disable', before: 122, after: 123, vms: 2,
                metric: 'V8 BeforeCallEntered includes calls to native functions; this is not an executed-JavaScript counter',
                reason: 'C++ active setter calls actual setActive via V8 API. Original TS setter no longer executes; binding-direct canonical call remains a future optimization',
                engineScriptFunctionsBefore: [{ name: 'set', count: 1 }], engineScriptFunctionsAfter: [], performanceClaim: false };
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        const counts = record => { const map = new Map(); for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; map.set(key, (map.get(key) || 0) + fn.count); } return map; };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name); const baseline = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(baseline.has(key) && count <= baseline.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}
for (const [name, prior] of Object.entries(predecessor.inherited)) {
    const portable = name === 'parent-OFF' || name === 'parent-components-only';
    const value = inherited[name] = checked(name, name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, ['parent-before', 'parent-old'].includes(name) ? predecessor.inherited['parent-ON'] : prior);
}
for (const name of ['ON', 'getter']) { const value = inherited['entry-' + name] = checked('entry-' + name); compare('entry-' + name, value, predecessor.direct[name]); }
assert.equal(Object.keys(inherited).length, 111);
const scheduler = inherited['native-scheduler'];
for (const field of ['native', 'trace', 'priorities', 'perBandSnapshot', 'dynamicUpdate', 'mutation', 'live', 'bulk', 'exception', 'getterException', 'gcCycle', 'repeatForever', 'collisionTrace', 'corpus', 'nativeObject', 'systemOverride', 'entries']) assert.deepEqual(scheduler[field], predecessor.inherited['native-scheduler'][field], 'native-scheduler:' + field);
for (const name of ['component-timers', 'native-systems']) for (const [field, expected] of Object.entries(predecessor.inherited[name])) if (!['player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(inherited[name][field], expected, name + ':' + field);
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const engineSource = fs.readFileSync(path.join(directory, 'transition-dispatch-data/src/cocos-js/cc.js'), 'utf8');
const residualOperations = new Set(['sceneDeserializeHandoff', 'sceneFirstPreparation', 'sceneLoadErrorCallback', 'sceneLoadMissing', 'sceneLoadBusy', 'scenePreloadMissing', 'sceneRealTransition', 'sceneRealRelease', 'sceneQueuedDelivery']);
const residuals = {}, runtimeZeroOperations = inherited['entry-ON'].samples[0].observations.filter(name => !residualOperations.has(name)); assert.equal(runtimeZeroOperations.length, 18);
for (const name of ['entry-ON', 'entry-getter']) for (const record of inherited[name].records) {
    if (!residualOperations.has(record.operation)) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    else {
        const allowed = new Set(['updateChildrenForDeserialize', 'applyTargetOverrides', 'expandNestedPrefabInstanceNode', 'error', 'errorID', 'warn', 'warnID', '']);
        const attribution = [];
        for (const script of record.scripts.filter(value => value.url !== 'main.js')) for (const fn of script.functions) {
            assert.equal(script.url, 'src/cocos-js/cc.js'); assert.ok(allowed.has(fn.functionName), record.operation + ':' + fn.functionName);
            const source = engineSource.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset);
            attribution.push({ name: fn.functionName, count: fn.ranges[0].count, sha256: crypto.createHash('sha256').update(source).digest('hex'), source: source.slice(0, 240) });
        }
        assert.ok(attribution.length > 0); (residuals[name] ||= {})[record.operation] = attribution;
    }
}
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], predecessor.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'transition-dispatch-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['TRANSITION_DISPATCH_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'transition-dispatch-' + name + '.log'), content = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const combined = fs.readFileSync(path.join(directory, 'transition-dispatch-regressions.log'), 'utf8'); assert.doesNotMatch(combined, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...combined.matchAll(/^TRANSITION_DISPATCH_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h', 'native/cocos/bindings/manual/jsb_scene_manual.cpp'];
const thinFiles = ['cocos/game/director.jsb.ts', 'cocos/scene-graph/node.jsb.ts', 'cocos/scene-graph/component.jsb.ts'];
const frameworkFiles = ['cocos/rendering/custom/framework.jsb.ts', 'cocos/rendering/custom/framework.legacy.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cppFiles.slice().sort());
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'pal', 'cocos/core/scheduler.ts', 'cocos/core/system.ts', 'cocos/game/director.ts', 'cocos/scene-graph/node.ts', 'cocos/scene-graph/component.ts', 'cocos/rendering/custom/framework.ts'), '');
const changedTS = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal').split(/\r?\n/)].filter(Boolean)); assert.deepEqual([...changedTS].sort(), [...thinFiles, ...frameworkFiles].sort());
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let shell = normalize(fs.readFileSync(file, 'utf8'));
    if (file.endsWith('/director.jsb.ts')) shell = shell.replace(/    if \(jsb.Node._installNativeShell\?\.length === 5\) \{\n        jsb.Node._installNativeShell\(undefined, \{ directorEvents: \{\n            director, native, type: Director, descriptors: Object.getOwnPropertyDescriptors\(director\),\n        \} \}\);\n    \}\n/, '');
    else if (file.endsWith('/node.jsb.ts')) shell = shell.replace('            runtimeViews: true,\n', '');
    else shell = shell.replace('let activationDispatch: unknown;\n', '').replace('    activationDispatch = dispatch;\n', '').replace('        dispatch: activationDispatch, frames: nativeFrames, legacy: legacyCC,\n        prototype: Component.prototype, descriptors: Object.getOwnPropertyDescriptors(Component.prototype),\n', '');
    assert.equal(shell, normalize(git('show', parent + ':' + file)), file);
}
const sharedFramework = normalize(fs.readFileSync('cocos/rendering/custom/framework.ts', 'utf8'));
let legacyFramework = normalize(fs.readFileSync(frameworkFiles[1], 'utf8')).replace(/\n\/\/ Native-only identity handoff;[\s\S]*$/, '').replace('const resizeState = { force: false };', 'let forceResize = false;').replaceAll('resizeState.force', 'forceResize');
assert.equal(normalize(legacyFramework), sharedFramework, 'Native snapshot normalization');
const config = fs.readFileSync('cc.config.json', 'utf8'); assert.equal(normalize(normalize(config).replace('                "cocos/rendering/custom/framework.ts": "cocos/rendering/custom/framework.jsb.ts",\n', '')), normalize(git('show', parent + ':cc.config.json')));
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n'); assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && !thinFiles.includes(file)) assert.equal(hash(file), expected, file);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; binding-private event/lifecycle adapters only', logs: predecessor.inheritedCoreChecks.logs }; for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const inheritedReleaseAudit = { evidence: hash(predecessorFile), rerun: false, previous: predecessor.inheritedReleaseAudit, currentRegressions: ['director-ON', 'director-getter'], reason: 'Historical negative binary unchanged; current regressions recheck wrapper collection' };
const sourceFiles = [...cppFiles, ...thinFiles, ...frameworkFiles, 'cc.config.json', 'native/.clang-format', probeFile, ...['transition-dispatch-fixture.js', 'run-transition-dispatch.cjs', 'run-transition-dispatch-regressions.cjs', 'verify-transition-dispatch.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 64, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    directorEventAdapterNativeGate: true, scriptComponentActivationAdapterNativeGate: true, componentDestroyGetterNativeGate: true, nodeRuntimeViewsNativeGate: true, nodeActiveSetterNativeGate: true, windowForceResizeFlagNativeGate: true,
    runtimeEntryScopesEngineJSZeroGate: true, serializationInJSBGate: true, rawPayloadAndErrorGate: true, prototypeGetterGate: true, releasedObjectsCollectedGate: true,
    allObservedScopesEngineJSZeroGate: false, fullSceneTransitionEngineJSZeroGate: false, fullRenderPipelineNativeGate: false, fullDirectorNativeGate: false, directorConstructorNativeGate: false,
    fullSchedulerNativeGate: false, fullSystemNativeGate: false, fullIDGeneratorNativeGate: false, nativeReleaseManagerOwnershipGate: false, fullURLPipelineNativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    publicPlayerAPIDelta: [], bindingDelta: [], bootstrapProtocol: 'Existing private Node shell metadata selects native Director event functions, tags Component activation dispatch and moves the private resize flag into C++. No new public type, entry or JSB runtime algorithm',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, inherited, reducedExecution, nativeCallEntryChanges, cameras, rollback, logs, residuals, runtimeZeroOperations, inheritedCoreChecks, inheritedReleaseAudit, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['20 direct scopes in each of two VMs execute no non-main engine script; 13 portable/calibration scopes retain old runtime behavior. Raw Symbol/large BigInt payloads and actual callback.apply/Array iterator/native method overrides are covered',
        'Scene profiles retain 27 scopes: 18 execute no engine script; nine only execute attributed serialization/prefab helpers or diagnostics. Full transition zero-script is deliberately false because serialization stays in JSB',
        'Window forceResize flag is C++ authoritative; Native-only framework snapshot preserves the old traversal/builder algorithm. Full dispatchResizeEvents and rendering pipeline remain unsigned',
        'Node-touch disable BeforeCallEntered rises from 122 to 123 in both VMs: native active setter invokes actual setActive through V8 API. The prior TS setter disappears and no engine script executes in this scope. This does not claim fewer native API calls or better performance',
        '111 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest tests, unchanged HTML5 output and three-file Cocos Native format checks are included',
        'No-VM core and bootstrap negative evidence are inherited, not rerun. Historical startup 0xC0000008 risk, CPU/allocation/GC performance, Editor, non-JIT, other platforms/backends and physical touch remain unsigned',
        'Constructors, full asset/runtime state ownership, optional modules, pipeline/native-only internal hiding and whole-frame/default Director promotion remain incomplete'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_TRANSITION_DISPATCH_VERIFIED', output);
