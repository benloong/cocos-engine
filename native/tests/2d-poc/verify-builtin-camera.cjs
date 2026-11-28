'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '33141cda50', predecessorFile = 'docs/acceptance/native-2d-20261128/native-builtin-control.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'builtin-camera-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'builtin-camera-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'builtin-control-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'builtin-camera-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'builtin-control-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'builtin-camera-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'builtin-control-data/src/cocos-js/cc.js'), 'utf8');
const diagnosticFunctionAliases = [];
for (const match of engineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)) {
    const canonical = match[2] === 'ccDebug' ? 'debug' : 'log';
    const previous = [...previousEngineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)].find(value => value[2] === match[2]);
    assert.ok(previous); assert.equal(match[0].replace(match[1], canonical), previous[0].replace(previous[1], canonical));
    diagnosticFunctionAliases.push({ actual: match[1], canonical, start: match.index, sha256: crypto.createHash('sha256').update(match[0]).digest('hex') });
}
assert.equal(diagnosticFunctionAliases.length, 2);
const recordAliases = new WeakMap();
const functionName = (script, fn, aliases) => {
    const name = fn.functionName ?? fn.name;
    const alias = script.url === 'src/cocos-js/cc.js' && fn.ranges && aliases.find(value => value.start === fn.ranges[0].startOffset && value.actual === name);
    return alias ? alias.canonical : name;
};
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: functionName(script, fn, recordAliases.get(record) || diagnosticFunctionAliases), count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const record of value.records || []) recordAliases.set(record, bundle === oldEngineJS ? baseline.diagnosticFunctionAliases : diagnosticFunctionAliases);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}

const direct = {}, calibration = {};
for (const name of ['ON', 'unknown', 'loader', 'before', 'old', 'OFF', 'components-only']) {
    const restarted = ['ON', 'unknown', 'loader'].includes(name), portable = ['OFF', 'components-only'].includes(name), native = ['ON', 'loader'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'builtin-camera-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-builtin-camera.cjs')));
    assert.equal(value.variant, name === 'unknown' ? 'unknown' : name === 'loader' ? 'loader' : 'normal'); assert.equal(value.samples.length, restarted ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.observations.length, portable ? 59 : 63);
        assert.equal(sample.fullRenderAccepted, false); assert.equal(sample.lookupCalls, 0);
        assert.equal(sample.bloomNative, name === 'ON'); assert.equal(sample.nativeAssert, restarted);
        assert.deepEqual(sample.cases, Object.fromEntries(['_setupPipelinePreview', '_preparePipelinePasses', '_setupBuiltinCameraConfigs', '_setupCameraConfigs', 'windowResize'].map(field => [field, native])));
        assert.deepEqual(sample.actual, { cameraConfig: true, windowIdentity: true, resourceCount: 7, width: 800, height: 600 });
    }
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    for (const [index, record] of value.records.entries()) assert.equal(record.operation, value.samples[0].observations[index % value.samples[0].observations.length]);
    if (restarted) assert.deepEqual(value.samples[0], value.samples[1]);
    if (name === 'ON') for (const record of value.records) {
        if (record.operation === 'assert-default-failure') assert.ok(scripts(record).length > 0, 'false assertion formatting stays visible');
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    }
    calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const operation of ['actual-camera-config', 'actual-window-resize', 'camera-getter-order', 'setup-order', 'resize-true', 'bloom-resize-1-3']) {
    assert.ok(calibration.before[operation].length > 0, 'previous implementation measured:' + operation);
    assert.ok(calibration.unknown[operation].length > 0, 'unknown implementation stays script:' + operation);
}
for (const operation of ['_bloomPass-config-true', 'bloom-resize-1-3']) assert.ok(calibration.loader[operation].length > 0, 'unknown loader keeps Bloom implementation visible');
const inherited = {}, reducedExecution = {};
function compare(name, value, previous) {
    for (const record of previous.records || []) recordAliases.set(record, baseline.diagnosticFunctionAliases);
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        const counts = record => { const map = new Map(); for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; map.set(key, (map.get(key) || 0) + fn.count); } return map; };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name); const before = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(before.has(key) && count <= before.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}

for (const [name, prior] of Object.entries(baseline.inherited)) {
    const portable = ['parent-OFF', 'parent-components-only'].includes(name), value = inherited[name] = checked(name,
        name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, ['parent-before', 'parent-old'].includes(name) ? baseline.inherited['parent-ON'] : prior);
}
for (const name of ['ON', 'unknown']) { const value = inherited['control-' + name] = checked('control-' + name); compare('control-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 138);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
for (const name of ['ON', 'getter']) for (const record of inherited['build-' + name].records) assert.deepEqual(scripts(record), [], 'actual build and all prior control scopes:' + name + ':' + record.operation);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], baseline.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'builtin-camera-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['BUILTIN_CAMERA_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'builtin-camera-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'builtin-camera-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^BUILTIN_CAMERA_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), ...Object.keys(direct), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp'];
const shells = ['cocos/rendering/index.jsb.ts', 'cocos/core/platform/debug.jsb.ts', 'cocos/core/platform/debug.legacy.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cpp.slice().sort());
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt', 'editor').split(/\r?\n/).filter(Boolean).sort(), shells.slice().sort());
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
for (const file of cpp) assert.doesNotMatch(additions(file), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString\(|compileScript|setBorrowedNode|isManagedComponent/);
for (const file of shells.slice(0, 2)) assert.doesNotMatch(additions(file), /=>|\b(?:function|for|while|class|new)\b/);
assert.equal(fs.readFileSync(shells[2], 'utf8').replace('{ state: diagnosticState, debug, log, assert }', '{ state: diagnosticState, debug, log }').trim(), git('show', parent + ':' + shells[2]));
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), ...cpp, ...shells, 'native/CMakeLists.txt', 'editor/assets/default_renderpipeline/builtin-pipeline.ts'])];
const stack = read('stack'); assert.equal(stack.source, hash(cpp[0])); assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256); assert.ok(stack.frames.camera.bytes < 16384);
assert.equal(stack.compilation.before.commit, 'f064a288c1'); assert.equal(stack.compilation.baseline.commit, parent);
for (const key of ['before', 'baseline']) assert.equal(stack.compilation[key].source, crypto.createHash('sha256').update(execFileSync('git', ['show', stack.compilation[key].commit + ':' + cpp[0]])).digest('hex'));
const builtinSourceFile = path.join(directory, 'builtin-camera-data/src/chunks/bundle.js');
assert.equal(hash(builtinSourceFile), hash(path.join(directory, 'builtin-control-data/src/chunks/bundle.js')), 'same actual builtin source');
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![...cpp, ...shells, 'native/CMakeLists.txt'].includes(file)) assert.equal(hash(file), expected, file);
const report = { date: '2026-11-29', phase: 77, parent, platform: baseline.platform,
    builtinCameraSettingsNativeGate: true, builtinPassSelectionAndSortingNativeGate: true, builtinCameraConfigurationNativeGate: true,
    builtinPassCameraConfigurationNativeGate: true, builtinWindowResourcesNativeGate: true, builtinPassWindowResourcesNativeGate: true,
    bloomModuleIdentityNativeGate: true, unknownLoaderFallbackGate: true, unknownBuiltinFallbackGate: true,
    actualCameraConfigurationEngineJSZeroGate: true, actualWindowResourceRegistrationEngineJSZeroGate: true,
    knownTrueAssertionBackendNativeGate: true, assertionBackendAndSpreadSemanticsGate: true, allAssertionErrorsNativeGate: false,
    nativeDispatcherStackWithinBaselineGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    builtinPassSetupNativeGate: false, allBuiltinPipelineVersionsNativeGate: false, bytecodeBuiltinNativeGate: false,
    fullPipelineNativeGate: false, fullMathAPINativeGate: false, fullRootNativeStateGate: false, fullDirectorNativeStateGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    builtinModule: { file: 'src/chunks/bundle.js', sha256: hash(builtinSourceFile), moduleBytes: 71991, fnv1a64: '77f5b694dde43128', selection: 'exact bytes, compiled script identity, module range and method bodies' },
    direct, calibration, diagnosticFunctionAliases, predecessorDiagnosticFunctionAliases: baseline.diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, stack, logs,
    inheritedCoreChecks: { rerun: false, reason: 'No no-VM component/event/codec implementation changed; V8 runtime additions are exercised in Release players', previous: baseline.inheritedCoreChecks },
    limitations: ['Normal configuration: 63 scopes in each of two VMs; 62 have no engine script, including actual native Camera/RenderWindow configuration and registration of seven resources in the actual native pipeline. The explicit false assertion error-formatting scope remains visible',
        'Known complete builtin module, script identities, method bodies/positions and actual constructor references guard method replacement. Bloom additionally uses the actual already-loaded enum namespace from the recognized loader. Unknown module/loader retain original implementations and have positive coverage calibration',
        'Camera setup retains preview/default settings identity, stable sorting, original sort/push/comparator/iterators, raw values, repeated properties and custom pass callbacks. Window resize preserves actual target names/formats/sizes, MSAA/shadow/Bloom resources and descriptor arrays',
        'Assertion dispatch preserves omitted condition/message formals, actual rest-array iteration, backend getter/callback receiver, return and raw errors. Only the identified true-condition backend and native empty backend bypass script; false error formatting and other diagnostic modes remain unsigned',
        '138 inherited profiles, seven direct configurations, three Camera/Canvas configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest, Native/HTML5 builds, equal Web fingerprint and one-file original Native clang-format check rerun. No performance claim',
        'Actual resource registration is not full rendering acceptance: simple/forward pass setup and their draw/queue/scene submission still need native implementation, effect-ready pixels and per-frame evidence. Whole-frame, internal hiding, default promotion, other platforms/backends and unknown generated/bytecode modules stay unsigned'],
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('BUILTIN_CAMERA_ACCEPTED ' + output);
