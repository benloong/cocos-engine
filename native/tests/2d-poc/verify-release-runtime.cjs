'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '2f62d8afec', predecessorFile = 'docs/acceptance/native-2d-20261128/native-object-commit.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'release-runtime-' + name + '.json'), 'utf8'));
const playerFile = (name, release = false) => path.join(directory, 'release-runtime-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(playerFile(name))]));
const previousPlayer = hash(path.join(directory, 'object-commit-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'release-runtime-data/src/cocos-js/cc.js'));
const oldEngineJS = hash(path.join(directory, 'object-commit-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS);
assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function instrumentedHash(name) {
    let source = fs.readFileSync(path.join(directory, 'release-runtime-data/src/cocos-js/cc.js'), 'utf8');
    if (name.startsWith('pointer-facade-')) {
        const anchor = 'const pointerEventDispatcher = new PointerEventDispatcher();', callbacks = source.match(/const globalCallbacksInvoker = new [\w$]+\(\);/g);
        assert.equal(source.split(anchor).length, 2); assert.equal(callbacks?.length, 1);
        source = source.replace(anchor, anchor + '\n globalThis.__pointerFacadeSource = pointerEventDispatcher;').replace(callbacks[0], callbacks[0] + '\n globalThis.__pointerFacadeCallbacks = globalCallbacksInvoker;');
    } else {
        const prefix = name.split('-')[0], role = { window: 'window', policy: 'policy', coordination: 'view', invoker: 'invoker', eventify: 'eventify' }[prefix];
        assert.ok(role, name);
        const anchor = 'const screenAdapter = new ScreenAdapter();', legacy = 'legacyCC.screen = screen;';
        assert.equal(source.split(anchor).length, 2); assert.equal(source.split(legacy).length, 2);
        source = source.replace(anchor, anchor + '\n globalThis.__' + role + 'Adapter = screenAdapter;').replace(legacy, legacy + '\n globalThis.__' + role + 'Legacy = legacyCC;');
    }
    return crypto.createHash('sha256').update(source).digest('hex');
}
function checked(name, previous, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    if (value.observedEngineJS) assert.equal(value.observedEngineJS, previous?.observedEngineJS && previous.observedEngineJS !== previous.engineJS ? instrumentedHash(name) : bundle, name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (previous) { assert.equal(value.fixture, previous.fixture, name); assert.equal(value.runner, previous.runner, name); }
    return value;
}
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const urls = new Set(['releaseNamedURL', 'releaseBundleURL', 'releaseBundleVersion', 'releaseURLCustomPipeline']);
const direct = {}, residualURL = {};
for (const name of ['ON', 'getter', 'before', 'OFF', 'components-only']) {
    const portable = ['OFF', 'components-only'].includes(name), native = ['ON', 'getter'].includes(name);
    const value = checked(name, null, name === 'before' ? previousPlayer : players[portable ? name : 'ON']); direct[name] = value;
    assert.equal(value.fixture, hash('native/tests/2d-poc/release-runtime-fixture.js'));
    assert.equal(value.runner, hash('native/tests/2d-poc/run-release-runtime.cjs'));
    assert.equal(value.samples.length, native ? 2 : 1); assert.equal(value.getterOverride, name === 'getter');
    const expected = { native, cache: true, references: true, ...(!portable && { scheduling: true, bundle: true }) };
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, expected); assert.equal(sample.getterNotProbed, true); assert.equal(sample.collected, true);
        assert.equal(sample.observations.length, portable ? 25 : name === 'getter' ? 46 : 45);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * value.samples[0].observations.length);
    if (native) for (const record of value.records) {
        if (urls.has(record.operation)) { assert.ok(scripts(record).length > 0, record.operation); (residualURL[name] ||= {})[record.operation] = scripts(record); }
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    }
}
const calibration = {};
for (const operation of ['cacheAdd', 'cacheClear', 'releaseCircular', 'releaseExternalForce', 'releaseSchedule', 'releaseScheduledCallback', 'releaseActualFrameSchedule', 'bundleInfo']) {
    const previous = direct.before.records.find(record => record.operation === operation); assert.ok(previous, operation);
    calibration[operation] = scripts(previous); assert.ok(calibration[operation].length > 0, operation);
}
const inherited = {};
function compareRecords(name, actual, expected) {
    assert.equal(actual.records.length, expected.records.length, name);
    for (const [index, record] of actual.records.entries()) {
        const previous = expected.records[index]; assert.equal(record.operation, previous.operation, name);
        const execution = scripts(record), prior = scripts(previous);
        if (record.operation === 'assetNamedURL') { assert.ok(execution.length > 0, name); continue; }
        assert.deepEqual(execution, prior, name + ':' + record.operation);
    }
}
function inherit(name, previous) {
    const value = checked(name, previous); inherited[name] = value;
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relativeFrames = samples => samples.map(({ id, ...sample }, index) => {
                assert.equal(id, samples[0].id + index, 'consecutive frame IDs');
                return sample;
            });
            assert.equal(value.samples.length, 60);
            assert.deepEqual(relativeFrames(value.samples), relativeFrames(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) compareRecords(name, value, previous);
    return value;
}
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const portable = ['OFF', 'components-only'].includes(name), prior = predecessor.direct[portable ? name : name === 'getter' ? 'getter' : 'ON'];
    const value = checked('parent-' + name, prior, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    inherited['parent-' + name] = value; assert.deepEqual(value.samples, prior.samples, name); compareRecords(name, value, prior);
}
const groups = { transferProfiles: 'transfer', runtimeProfiles: 'runtime', initializationProfiles: 'init', materialAPIProfiles: 'api', slotProfiles: 'slots',
    spriteProfiles: 'sprite', rendererProfiles: 'renderer', colorProfiles: 'color', valueProfiles: 'values', constructorProfiles: 'component-constructors',
    componentFieldProfiles: 'component-fields', componentStateProfiles: 'component-state', uiWrapperProfiles: 'ui-transform-wrapper', nodeViewsProfiles: 'node-views',
    nodeRuntimeProfiles: 'node-runtime', nodeAPIProfiles: 'node-events-api', nodeProcessorProfiles: 'node-processor', pointerFacadeProfiles: 'pointer-facade',
    invokerProfiles: 'invoker', eventifyProfiles: 'eventify', sourceMethodProfiles: 'methods' };
for (const [group, prefix] of Object.entries(groups)) for (const [name, previous] of Object.entries(predecessor[group])) inherit(prefix + '-' + name, previous);
for (const group of ['windowProfiles', 'policyProfiles', 'coordination', 'palProfiles', 'facadeProfiles', 'regressions'])
    for (const [name, previous] of Object.entries(predecessor[group])) inherit(name, previous);
inherit('source-dispatch', predecessor.sourceDispatch);
const execution = inherited['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of inherited['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, predecessor.cameras[name], players[name]);
    const cache = fs.readFileSync(path.join(path.dirname(playerFile(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], predecessor.cameras[name][field], name + ':' + field);
}
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'release-runtime-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(playerFile(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(playerFile(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['RELEASE_RUNTIME_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'release-runtime-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', thinFile = 'cocos/game/director.jsb.ts';
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'cc.config.json', 'pal'), '');
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean), [thinFile]);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
const shell = normalize(fs.readFileSync(thinFile, 'utf8')), priorShell = normalize(git('show', parent + ':' + thinFile));
const suffix = '\n\nif (jsb.Node._installNativeShell?.length === 5) {'; const at = shell.lastIndexOf(suffix); assert.ok(at >= 0);
const imports = shell.slice(0, at).split('\n').filter(line => !line.startsWith('import ') || priorShell.split('\n').includes(line)).join('\n');
assert.equal(imports, priorShell); assert.doesNotMatch(shell.slice(at), /=>|function |\.defineProperty\(/);
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (file !== cppFile) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', cppFile).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Native core unchanged; this batch only changes the private V8 binding runtime', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [cppFile, thinFile, 'native/.clang-format', probeFile, ...['release-runtime-fixture.js', 'run-release-runtime.cjs', 'run-release-runtime-regressions.cjs', 'verify-release-runtime.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 56, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    releaseRuntimeGate: true, releaseQueueScopesEngineJSZeroGate: true, circularReferenceParityGate: true, nextTickSchedulingGate: true,
    cacheMutationGate: true, bundleConfigLookupGate: true, rawErrorsPartialStateGate: true, releasedObjectsCollectedGate: true,
    fullReleaseManagerNativeGate: false, nativeReleaseManagerOwnershipGate: false, fullURLPipelineNativeGate: false, publicNextTickAPINativeGate: false,
    editorReleaseGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true,
    noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing length-5 metadata receives assetManagement references and prototype descriptors; private C++ dispatch tags canonical imported functions; no new binding entry',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, residualURL, calibration, inherited, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['Default ReleaseManager queue/free/reference checks, Cache mutations, Bundle/Config lookup and canonical next-tick dispatch run in C++; constructors and authority still use the existing compatibility objects',
        'Scene autoRelease and persist-node reference traversal remain TS. Editor _free retains the original implementation. This is not full asset/release ownership migration',
        'Named URL lookup wrapper runs in C++, but actual transform/Task/Pipeline stages and custom pipes still run. Public direct misc.callInNextTick/setTimeoutRAF imports retain their existing JS body; C++ callers dispatch the canonical identities privately',
        'Normal/getter profiles verify 45/46 scopes in two VMs; four URL pipeline scopes retain measured non-main scripts; every other selected scope has none. Actual host frame queue release is also exercised while Director is paused',
        'Native callbacks capture pending owners locally and collect after execution; VM cleanup releases service metadata and shared circular-reference temporary arrays. No per-instance strong global registration or new smart pointers',
        'Full regression includes prior 305-scope profiles, old player/current bundle and current player/old bundle in two VMs, three camera configurations and ordinary Release ON/OFF/ON',
        'No-VM core logs are inherited, not rerun. The previously unexplained 0xC0000008 startup risk remains open. No startup reliability, CPU/allocation/GC performance or complete API claim',
        'Windows/V8 only; sorting-enabled first initialization, non-JIT, Editor, other platforms/backends and physical touch remain unsigned. Whole-frame and default Director promotion remain blocked by their existing gates'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_RELEASE_RUNTIME_VERIFIED', output);
