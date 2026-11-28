'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'ba415af8ba', predecessorFile = 'docs/acceptance/native-2d-20261129/native-builtin-forward.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'builtin-geometry-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'builtin-geometry-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'builtin-forward-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'builtin-geometry-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'builtin-forward-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'builtin-geometry-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'builtin-forward-data/src/cocos-js/cc.js'), 'utf8');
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
for (const name of ['ON', 'unknown', 'loader', 'sdk', 'intrinsics', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const restarted = ['ON', 'unknown', 'loader', 'sdk', 'intrinsics', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), native = ['ON', 'loader'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'builtin-geometry-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-builtin-geometry.cjs')));
    assert.equal(value.variant, ['unknown', 'loader', 'sdk', 'intrinsics', 'getter'].includes(name) ? name : 'normal'); assert.equal(value.samples.length, restarted ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.observations.length, 90); assert.equal(sample.lookupCalls, 0); assert.equal(sample.fullForwardPassesAccepted, false);
        assert.deepEqual(sample.cases, { simple: !portable && name !== 'unknown', forward: !portable && name !== 'unknown', ui: !portable && name !== 'unknown', bridge: !portable });
        assert.deepEqual(sample.forwardCases, { setup: (!portable && name !== 'unknown'), radiance: (!portable && name !== 'unknown'), main: (!portable && name !== 'unknown'), single: (!portable && name !== 'unknown'), multiple: (!portable && name !== 'unknown'), planar: (!portable && name !== 'unknown'), probes: (!portable && name !== 'unknown'),
            lighting: ['cullLights', '_addLightQueues', 'addSpotlightShadowPasses', 'addLightQueues', 'addLightPasses', 'isMultipleLightPassesNeeded'].map(method => [method, (!portable && name !== 'unknown')]),
            post: ['_toneMappingPass', '_fxaaPass', '_fsrPass'].map(method => [method, (!portable && name !== 'unknown')]) });
        assert.deepEqual(sample.geometryValidation, { vectorCases: 107, matrixOrderCases: 4, shapeCases: 96, boxCases: 96 });
        const keys = ['sphere.set.value', 'spherePrototype.center.get', 'spherePrototype.center.set', 'spherePrototype.radius.get', 'spherePrototype.radius.set', 'vector.dot.value', 'vector.squaredDistance.value', 'vector.transformMat4.value', 'vector.transformMat3.value', 'vectorPrototype.length.value', 'box.transform.value', 'boxPrototype.transform.value', 'intersect.aabbPlane.value', 'intersect.spherePlane.value', 'intersect.aabbFrustum.value', 'intersect.sphereFrustum.value'];
        assert.deepEqual(sample.geometryCases, Object.fromEntries(keys.map(key => [key, native])));
        assert.deepEqual(sample.boundaries, { colorParity: name !== 'before', queueHooked: false, defaultParity: true, defaultBefore: ['discard', 'clearColor', 'pass', 'clearColor'], defaultAfter: ['discard', 'clearColor', 'pass', 'clearColor'] });
        assert.equal(sample.intrinsicOverride, name === 'intrinsics'); assert.equal(sample.intrinsicObserved, name === 'intrinsics');
        assert.equal(sample.intrinsicGetter, name === 'getter'); assert.equal(sample.getterObserved, name === 'getter');
        assert.equal(sample.sqrtProbeCalls, 0); assert.equal(sample.sourceProbeCalls, 0);
        assert.deepEqual(sample.rendering, { pixels: 256, after: 256, black: 0, white: 256, draws: true, effectReady: true, materialName: 'pipeline/post-process/tone-mapping', customFixtureBuilder: true, actualDefaultBuiltinSimple: true, forward: 256, forwardBlack: 0, forwardWhite: 256, forwardConfiguration: { hdr: false, single: false, msaa: false }, actualDefaultBuiltinForward: true, fullBuiltinSetupAccepted: false });
    }
    assert.equal(value.records.length, 90 * value.samples.length);
    for (const [index, record] of value.records.entries()) assert.equal(record.operation, value.samples[0].observations[index % 90]);
    if (restarted) assert.deepEqual(value.samples[0], value.samples[1]);
    if (native) for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const operation of ['cull-1', 'cull-2', 'geometry-vector-sweep', 'geometry-matrix-4-false', 'geometry-shape-sweep', 'geometry-box-sweep']) {
    for (const name of ['before', 'old', 'unknown', 'sdk', 'intrinsics', 'getter']) assert.ok(calibration[name][operation].length > 0, name + ': geometry fallback measured:' + operation);
}
assert.equal(direct.before.samples[0].boundaries.colorParity, false, 'old constructor setter bug calibrated');
assert.equal(direct.ON.samples[0].boundaries.colorParity, true);
for (const name of Object.keys(direct)) {
    const expected = name === 'sdk' ? crypto.createHash('sha256').update(engineSource + '\n// geometry SDK identity calibration\n').digest('hex') : name === 'old' ? oldEngineJS : engineJS;
    assert.equal(direct[name].observedEngineJS, expected, name + ': actual compiled SDK');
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
for (const name of ['ON', 'loader']) { const value = inherited['forward-' + name] = checked('forward-' + name); compare('forward-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 144);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'builtin-geometry-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['BUILTIN_GEOMETRY_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'builtin-geometry-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'builtin-geometry-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^BUILTIN_GEOMETRY_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), ...Object.keys(direct), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp'];
const shells = ['cocos/rendering/index.jsb.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cpp.slice().sort());
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt', 'editor').split(/\r?\n/).filter(Boolean).sort(), shells.slice().sort());
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
for (const file of cpp) assert.doesNotMatch(additions(file), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString\(|compileScript|setBorrowedNode|isManagedComponent/);
for (const file of shells) assert.doesNotMatch(additions(file), /=>|\b(?:function|for|while|class|new)\b/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), ...cpp, ...shells, 'native/CMakeLists.txt', 'editor/assets/default_renderpipeline/builtin-pipeline.ts'])];
const stack = read('stack'); assert.equal(stack.source, hash(cpp[0])); assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256); assert.ok(stack.frames.camera.bytes < 16384);
assert.equal(stack.compilation.before.commit, 'f064a288c1'); assert.equal(stack.compilation.baseline.commit, '33141cda50'); assert.ok(stack.frames.render.bytes < 16384); assert.ok(stack.frames.forward.bytes < 16384); assert.ok(stack.frames.lighting.bytes < 16384); assert.ok(stack.frames.geometry.bytes < 16384);
for (const key of ['before', 'baseline']) assert.equal(stack.compilation[key].source, crypto.createHash('sha256').update(execFileSync('git', ['show', stack.compilation[key].commit + ':' + cpp[0]])).digest('hex'));
const builtinSourceFile = path.join(directory, 'builtin-geometry-data/src/chunks/bundle.js');
assert.equal(hash(builtinSourceFile), hash(path.join(directory, 'builtin-forward-data/src/chunks/bundle.js')), 'same actual builtin source');
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![...cpp, ...shells, 'native/CMakeLists.txt'].includes(file)) assert.equal(hash(file), expected, file);
const sdkBytes = fs.readFileSync(engineFile); let sdkFNV = 14695981039346656037n;
for (const byte of sdkBytes) sdkFNV = BigInt.asUintN(64, (sdkFNV ^ BigInt(byte)) * 1099511628211n);
assert.equal(sdkBytes.length, 2542977); assert.equal(sdkFNV.toString(16), '6d9f9024845785a0');
const cppSource = fs.readFileSync(cpp[0], 'utf8'); assert.ok(cppSource.includes('length == 2542977')); assert.ok(cppSource.includes('0x6d9f9024845785a0')); assert.ok(cppSource.includes('FunctionProtoToString'));
const report = { date: '2026-11-29', phase: 80, parent, platform: baseline.platform,
    measuredLightCullingGeometryDependenciesNativeGate: true, vectorArithmeticAndTransformsNativeGate: true, sphereAndAABBAssignmentNativeGate: true,
    sphereAABBPlaneAndFrustumNativeGate: true, exactNumbersNonfiniteAndBigIntGate: true, measuredGetterCoercionAndPartialWriteOrderGate: true,
    lexicalPlaneAliasAndPrivateScratchGate: true, shadowColorPrototypeSetterFixGate: true, defaultStoreParameterOrderGate: true,
    geometrySelectionNoUserGetterOrToStringGate: true, exactSDKAndFunctionIdentityGate: true, unknownSDKAndIntrinsicFallbackGate: true,
    actualDefaultBuiltinSimpleRenderingGate: true, actualDefaultBuiltinForwardRenderingGate: true,
    unknownBuiltinFallbackGate: true, unknownLoaderPreservedGate: true, vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true,
    webUnchangedGate: true, nativeCPPFormatGate: true, nativeDispatcherStackWithinBaselineGate: true, noJSBAlgorithmAddedGate: true,
    noNewPlayerTypesGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    allGeometryAPIsNativeGate: false, realLocalLightAndShadowGPUPathsAcceptedGate: false, cascadedShadowAndReflectionSubmissionNativeGate: false,
    toneMappingFXAAFSRDrawHelpersNativeGate: false, bloomSetupNativeGate: false, fullBuiltinSetupAcceptedGate: false, fullPipelineNativeGate: false,
    fullRootNativeStateGate: false, fullDirectorNativeStateGate: false, allInternalBindingsHiddenGate: false,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    builtinModule: { file: 'src/chunks/bundle.js', sha256: hash(builtinSourceFile), moduleBytes: 71991, fnv1a64: '77f5b694dde43128', selection: 'exact bytes, compiled script identity, module range and method bodies' },
    direct, calibration, previousGeometryDependencies: baseline.geometryDependencies, diagnosticFunctionAliases, predecessorDiagnosticFunctionAliases: baseline.diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, stack, logs,
    inheritedCoreChecks: { rerun: false, reason: 'No no-VM component/event/codec implementation changed; V8 runtime additions are exercised in Release players', previous: baseline.inheritedCoreChecks },
    geometrySDK: { bytes: sdkBytes.length, fnv1a64: sdkFNV.toString(16), sha256: engineJS, selection: 'whole compiled SDK bytes and script identity plus exact method/accessor bodies, ordinary descriptors and intrinsic math' },
    limitations: ['Normal and unknown-loader restart twice with 90 scopes per VM, all without engine script. Original nonempty culling and sorting now exercise native Sphere/AABB/intersect/vector dependencies; original 14/15-function residual bodies are retained in predecessor evidence',
        '107 vector cases include negative zero, nonfinite and extreme numbers, strings/null/undefined/BigInt; four matrix getter/coercion/partial-write cases, 96 plane/frustum and 96 static/member AABB transform cases compare actual original methods. Sphere assignment, lexical plane alias and frustum early return are verified',
        'Old player reproduces the Color.prototype setter mismatch; new native assignment respects original setter order. Default StoreOp versus observable camera getters agrees; QueueHint namespace property is nonconfigurable in this SDK',
        'Unknown SDK and intrinsic overrides/getters leave geometry in script. Selection uses passive property reads and V8 FunctionProtoToString; user lookup/getter/toString probe counts are zero. SDK hash is a migration support gate, not a security boundary or final binding architecture',
        '144 inherited profiles, ten direct configurations, three Camera/Canvas configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest, Native/HTML5 builds, equal Web fingerprint and native format/stack gates rerun. No performance claim',
        'Real default Forward still renders ready Sprite pixels 256 -> 0 -> 256 without local lights or HDR/MSAA. Local-light/shadow/reflection GPU configurations, other geometry APIs, post draw helpers, Bloom, remaining private state/exports, other SDKs/bytecode/backends and entire-frame/default promotion are not accepted'],
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('BUILTIN_GEOMETRY_ACCEPTED ' + output);
