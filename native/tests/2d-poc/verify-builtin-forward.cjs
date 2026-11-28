'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '643d392708', predecessorFile = 'docs/acceptance/native-2d-20261129/native-builtin-render.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'builtin-forward-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'builtin-forward-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'builtin-render-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'builtin-forward-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'builtin-render-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'builtin-forward-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'builtin-render-data/src/cocos-js/cc.js'), 'utf8');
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
    assert.equal(value.fixture, hash(path.join(__dirname, 'builtin-forward-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-builtin-forward.cjs')));
    assert.equal(value.variant, name === 'unknown' ? 'unknown' : name === 'loader' ? 'loader' : 'normal'); assert.equal(value.samples.length, restarted ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.observations.length, 77); assert.equal(sample.lookupCalls, 0); assert.equal(sample.fullForwardPassesAccepted, false);
        assert.deepEqual(sample.cases, { simple: !portable && name !== 'unknown', forward: !portable && name !== 'unknown', ui: !portable && name !== 'unknown', bridge: !portable });
        assert.deepEqual(sample.forwardCases, { setup: native, radiance: native, main: native, single: native, multiple: native, planar: native, probes: native,
            lighting: ['cullLights', '_addLightQueues', 'addSpotlightShadowPasses', 'addLightQueues', 'addLightPasses', 'isMultipleLightPassesNeeded'].map(method => [method, native]),
            post: ['_toneMappingPass', '_fxaaPass', '_fsrPass'].map(method => [method, native]) });
        assert.deepEqual(sample.rendering, { pixels: 256, after: 256, black: 0, white: 256, draws: true, effectReady: true, materialName: 'pipeline/post-process/tone-mapping', customFixtureBuilder: true, actualDefaultBuiltinSimple: true, forward: 256, forwardBlack: 0, forwardWhite: 256, forwardConfiguration: { hdr: false, single: false, msaa: false }, actualDefaultBuiltinForward: true, fullBuiltinSetupAccepted: false });
    }
    assert.equal(value.records.length, 77 * value.samples.length);
    for (const [index, record] of value.records.entries()) assert.equal(record.operation, value.samples[0].observations[index % 77]);
    if (restarted) assert.deepEqual(value.samples[0], value.samples[1]);
    if (native) for (const record of value.records) {
        if (!['cull-1', 'cull-2'].includes(record.operation)) { assert.deepEqual(scripts(record), [], name + ':' + record.operation); continue; }
        const measured = scripts(record); assert.equal(measured.length, 1); assert.equal(measured[0].url, 'src/cocos-js/cc.js');
        const expected = { dot: 42, transformMat4: 1, transformMat3: 1, length: 36, set: 6, 'get center': 54, 'get radius': 36, 'set radius': 6, aabbPlane: 6, aabbFrustum: 1, spherePlane: 36, sphereFrustum: 6, transform_extent_m4: 1, transform: 1 };
        if (record.operation === 'cull-2') expected.squaredDistance = 2;
        assert.equal(measured[0].functions.length, Object.keys(expected).length);
        assert.deepEqual(Object.fromEntries(measured[0].functions.map(fn => [fn.name, fn.count])), expected);
    }
    calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const operation of ['forward-setup-0', 'forward-radiance-0', 'post-_toneMappingPass-1', 'post-_fxaaPass-2', 'post-_fsrPass-4', 'lighting-addLightPasses-2', 'probes-1', 'actual-forward-black', 'actual-forward-white']) {
    assert.ok(calibration.before[operation].length > 0, 'previous implementation measured:' + operation);
    assert.ok(calibration.unknown[operation].length > 0, 'unknown module remains visible:' + operation);
}
for (const operation of ['scene-light-false', 'scene-light-true']) assert.ok(calibration.before[operation].length > 0, 'previous scene getter measured:' + operation);
const geometryDependencies = {};
for (const operation of ['cull-1', 'cull-2']) {
    const record = direct.ON.records.find(record => record.operation === operation);
    const source = record.scripts.find(script => script.url === 'src/cocos-js/cc.js');
    const previous = new Map(calibration.before[operation].flatMap(script => script.functions.map(fn => [script.url + ':' + fn.name, fn.count])));
    geometryDependencies[operation] = source.functions.map(fn => {
        const range = fn.ranges[0], body = engineSource.slice(range.startOffset, range.endOffset);
        assert.ok(body.length > 0); assert.equal(range.count, previous.get(source.url + ':' + fn.functionName));
        return { name: fn.functionName, startOffset: range.startOffset, endOffset: range.endOffset, count: range.count,
            sha256: crypto.createHash('sha256').update(body).digest('hex'), body };
    });
}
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
for (const name of ['ON', 'loader']) { const value = inherited['render-' + name] = checked('render-' + name); compare('render-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 142);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'builtin-forward-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['BUILTIN_FORWARD_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'builtin-forward-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'builtin-forward-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^BUILTIN_FORWARD_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), ...Object.keys(direct), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp'];
const shells = ['cocos/rendering/index.jsb.ts', 'cocos/render-scene/core/render-scene.jsb.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cpp.slice().sort());
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt', 'editor').split(/\r?\n/).filter(Boolean).sort(), shells.slice().sort());
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
for (const file of cpp) assert.doesNotMatch(additions(file), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString\(|compileScript|setBorrowedNode|isManagedComponent/);
for (const file of shells) assert.doesNotMatch(additions(file), /=>|\b(?:function|for|while|class|new)\b/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), ...cpp, ...shells, 'native/CMakeLists.txt', 'editor/assets/default_renderpipeline/builtin-pipeline.ts'])];
const stack = read('stack'); assert.equal(stack.source, hash(cpp[0])); assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256); assert.ok(stack.frames.camera.bytes < 16384);
assert.equal(stack.compilation.before.commit, 'f064a288c1'); assert.equal(stack.compilation.baseline.commit, '33141cda50'); assert.ok(stack.frames.render.bytes < 16384); assert.ok(stack.frames.forward.bytes < 16384); assert.ok(stack.frames.lighting.bytes < 16384);
for (const key of ['before', 'baseline']) assert.equal(stack.compilation[key].source, crypto.createHash('sha256').update(execFileSync('git', ['show', stack.compilation[key].commit + ':' + cpp[0]])).digest('hex'));
const builtinSourceFile = path.join(directory, 'builtin-forward-data/src/chunks/bundle.js');
assert.equal(hash(builtinSourceFile), hash(path.join(directory, 'builtin-render-data/src/chunks/bundle.js')), 'same actual builtin source');
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![...cpp, ...shells, 'native/CMakeLists.txt'].includes(file)) assert.equal(hash(file), expected, file);
const report = { date: '2026-11-29', phase: 79, parent, platform: baseline.platform,
    forwardSetupAndRadianceNativeGate: true, forwardSingleAndMSAAOrchestrationNativeGate: true, forwardMultipleAndMainLightSubmissionNativeGate: true,
    forwardLightingLoopsAndQueuesNativeGate: true, forwardProbeResourceOrchestrationNativeGate: true, postSetupStateAndCallbackOrderNativeGate: true,
    renderSceneMainLightViewNativeGate: true, actualDefaultBuiltinSimpleRenderingGate: true, actualDefaultBuiltinForwardRenderingGate: true,
    realForwardNoLocalLightsNoHDRFrameNativeGate: true, effectReadySpritePixelsGate: true, originalGetterAndIteratorOrderGate: true,
    unknownBuiltinFallbackGate: true, unknownLoaderPreservedGate: true, vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true,
    webUnchangedGate: true, nativeCPPFormatGate: true, nativeDispatcherStackWithinBaselineGate: true, noJSBAlgorithmAddedGate: true,
    noNewPlayerTypesGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    lightCullingGeometryDependenciesNativeGate: false, cascadedShadowAndReflectionSubmissionNativeGate: false,
    toneMappingFXAAFSRDrawHelpersNativeGate: false, bloomSetupNativeGate: false, fullBuiltinSetupAcceptedGate: false, fullPipelineNativeGate: false,
    enumDefaultAndColorPrototypeOverridesGate: false,
    fullRootNativeStateGate: false, fullDirectorNativeStateGate: false, allInternalBindingsHiddenGate: false,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    builtinModule: { file: 'src/chunks/bundle.js', sha256: hash(builtinSourceFile), moduleBytes: 71991, fnv1a64: '77f5b694dde43128', selection: 'exact bytes, compiled script identity, module range and method bodies' },
    direct, calibration, geometryDependencies, diagnosticFunctionAliases, predecessorDiagnosticFunctionAliases: baseline.diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, stack, logs,
    inheritedCoreChecks: { rerun: false, reason: 'No no-VM component/event/codec implementation changed; V8 runtime additions are exercised in Release players', previous: baseline.inheritedCoreChecks },
    limitations: ['Normal and unknown-loader restart twice with 77 scopes per VM; 75 scopes have no engine script. Two nonempty culling scopes retain exact measured geometry dependency bodies and counts',
        'Actual default Simple and Forward both render ready Sprite assets; modifying Sprite color changes offscreen pixels 256 -> 0 -> 256. Forward camera has DEFAULT|UI_2D visibility, real platform configuration HDR=false, single=false, MSAA=false; no forced initialization or effects',
        'Forward setup, viewport/clear/queue/scene, single/MSAA/multiple orchestration, additive lights, spot shadows and planar-probe resources preserve actual getter/Math/callback/IteratorClose/error order; isolated MSAA/probe/light objects validate calls and do not prove all corresponding GPU paths',
        'ToneMapping/FXAA/FSR setup preserves enable/counter/context/ping-pong/branch and original helper callbacks, including scaling copy. Their enabled draw helpers remain script; Bloom setup, cascaded shadows, reflection submission and culling geometry remain for subsequent migration',
        'Default StoreOp parameter versus body getter ordering and Color.prototype setter effects on internal color construction require additional override comparisons; this batch does not accept all enum/prototype override paths',
        'RenderScene mainLight accessor delegates dynamically in C++; its JSB shell only provides existing prototype/descriptors. Existing private metadata gains forward/warn identities. No new player types or bindings',
        '142 inherited profiles, seven direct configurations, three Camera/Canvas configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest, Native/HTML5 builds, equal Web fingerprint, one-file Native format and dispatcher/camera/render/forward/lighting stack gates rerun. No performance claim',
        'Other module versions/bytecode/backends, remaining private state and exports, entire-frame and default promotion remain unaccepted'],
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('BUILTIN_FORWARD_ACCEPTED ' + output);
