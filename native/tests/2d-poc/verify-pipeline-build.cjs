'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'f6a036f6b1', predecessorFile = 'docs/acceptance/native-2d-20261128/native-pipeline-decode.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pipeline-build-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pipeline-build-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'pipeline-decode-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'pipeline-build-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'pipeline-decode-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'pipeline-build-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'pipeline-decode-data/src/cocos-js/cc.js'), 'utf8');
const diagnosticFunctionAliases = [];
for (const match of engineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)) {
    const canonical = match[2] === 'ccDebug' ? 'debug' : 'log';
    const previous = [...previousEngineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)].find(value => value[2] === match[2]);
    assert.ok(previous); assert.equal(match[0].replace(match[1], canonical), previous[0].replace(previous[1], canonical));
    diagnosticFunctionAliases.push({ actual: match[1], canonical, start: match.index, sha256: crypto.createHash('sha256').update(match[0]).digest('hex') });
}
assert.equal(diagnosticFunctionAliases.length, 2);
const functionName = (script, fn) => {
    const name = fn.functionName ?? fn.name;
    const alias = script.url === 'src/cocos-js/cc.js' && fn.ranges && diagnosticFunctionAliases.find(value => value.start === fn.ranges[0].startOffset && value.actual === name);
    return alias ? alias.canonical : name;
};
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: functionName(script, fn), count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const direct = {}, calibration = {}, directReductions = {}, actualResiduals = {}, adapter = hash(path.join(directory, 'pipeline-build-data/jsb-adapter/web-adapter.js'));
const operations = ['actualDirectorBuild', 'actualRootState', 'directorBuild', 'directorNoRoot', 'directorBuildFailure', 'rootState', 'rootNonCallable', 'rootMissingBuilder', 'editorInitial', 'editorSet', 'editorGet', 'frameworkForce', 'dispatchSkip', 'dispatchNormal', 'dispatchForced', 'dispatchMathOverride', 'dispatchPartialFailure', 'dispatchPendingRecovery', 'dispatchResetFailure', 'dispatchResetRecovery', 'dispatchReentrant', 'defaultWindowResize', 'shadowNameSymbol', ...Array.from({ length: 10 }, (_, index) => 'floatAvailable-' + index), 'floatBigInt', 'floatSymbol', 'floatRawFailure'];
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), old = name === 'old';
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], old ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'pipeline-build-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-pipeline-build.cjs')));
    assert.equal(value.pipelineSource, hash('cocos/rendering/custom/framework.legacy.ts')); assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { directorNative: native || old, rootNative: native, frameworkNative: native, frameworkCapability: native || old, floatSupport: !portable && !old });
        assert.deepEqual(sample.observations, operations); assert.equal(sample.editorRetained, true); assert.equal(sample.collected, true);
        assert.deepEqual(sample.actual, { actualDirectorBuild: { returned: true }, actualRootState: { returned: true } });
        assert.ok(name === 'getter' ? sample.actualReads >= 6 : sample.actualReads === 0);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, 36 * value.samples.length);
    if (native) for (const record of value.records) {
        if (record.operation === 'actualDirectorBuild') assert.ok(scripts(record).length > 0, 'actual bundled builder residual stays visible');
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    }
    calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const name of ['ON', 'getter']) for (const record of direct[name].records) {
    const previous = direct.before.records.find(value => value.operation === record.operation); assert.ok(previous);
    if (record.operation !== 'actualDirectorBuild') directReductions[record.operation] = { before: scripts(previous), after: scripts(record) };
    if (record.operation === 'actualDirectorBuild' && !actualResiduals[name]) {
        actualResiduals[name] = record.scripts.filter(script => script.url !== 'main.js').map(script => {
            const file = path.join(directory, 'pipeline-build-data', script.url); assert.ok(fs.existsSync(file), script.url); const source = fs.readFileSync(file, 'utf8');
            return { url: script.url, sourceSHA256: hash(file), functions: script.functions.map(fn => { const range = fn.ranges[0], body = source.slice(range.startOffset, range.endOffset); assert.ok(body); return { name: fn.functionName, start: range.startOffset, end: range.endOffset, count: range.count, body, sha256: crypto.createHash('sha256').update(body).digest('hex') }; }) };
        });
        assert.deepEqual(actualResiduals[name].map(value => value.url).sort(), ['src/chunks/bundle.js', 'src/cocos-js/cc.js']);
    }
}
for (const operation of ['actualDirectorBuild', 'actualRootState', 'directorBuild', 'directorNoRoot', 'directorBuildFailure', 'rootState', 'rootNonCallable', 'rootMissingBuilder', 'defaultWindowResize', 'floatAvailable-3']) assert.ok(calibration.before[operation].length > 0, 'old player positive calibration:' + operation);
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
for (const name of ['ON', 'getter']) { const value = inherited['decode-' + name] = checked('decode-' + name); compare('decode-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 134);
for (const name of ['component-timers', 'native-systems', 'native-scheduler']) for (const [field, expected] of Object.entries(baseline.inherited[name])) if (!['player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(inherited[name][field], expected, name + ':' + field);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], baseline.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'pipeline-build-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['PIPELINE_BUILD_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'pipeline-build-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'pipeline-build-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^PIPELINE_BUILD_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', shell = 'cocos/rendering/custom/framework.jsb.ts', rootShell = 'cocos/root.jsb.ts', exportShell = 'exports/custom-pipeline.jsb.ts', fallback = 'cocos/rendering/custom/framework.legacy.ts';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt').split(/\r?\n/).filter(Boolean).sort(), [shell, rootShell, exportShell].sort());
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![cppFile, rootShell, exportShell].includes(file)) assert.equal(hash(file), expected, file);
assert.equal(git('diff', parent, '--', fallback, 'cocos/rendering/custom/framework.ts', 'cocos/rendering/define.ts', 'cocos/game/director.legacy.ts', 'cocos/game/director.ts'), '');
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions(cppFile), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.match(fs.readFileSync(shell, 'utf8'), /windowResizeFunction: true, renderFramework:/, 'preserve the previous resize factory handshake');
for (const file of [shell, rootShell, exportShell]) assert.doesNotMatch(additions(file), /=>|\b(?:function|for|while|class|new)\b/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), cppFile, shell, rootShell, exportShell, fallback])];
const report = { date: '2026-11-28', phase: 75, parent, platform: baseline.platform,
    directorPipelineControlNativeGate: true, rootPipelineStateNotificationNativeGate: true,
    frameworkResizeDispatchNativeGate: true, frameworkDefaultResizeNativeGate: true, frameworkEditorStateNativeGate: true,
    nativeFloatFormatSupportGate: true, compiledEnumConstantMetadataGate: true, actualGetterAndOrderGate: true,
    iteratorCloseAndPendingResizeRecoveryGate: true, reentrantResizeQueueGate: true, editorStateLifetimeGate: true,
    actualRootPipelineStateEngineJSZeroGate: true, actualDirectorBuildMeasuredGate: true, actualDirectorBuildEngineJSZeroGate: false,
    bundledBuiltinPipelineBuilderNativeGate: false, allPipelineDataViewsNativeGate: false, fullMathAPINativeGate: false,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    malformedCodecErrorsNativeGate: false, allOverriddenCodecPathsNativeGate: false, fullPipelineNativeGate: false,
    fullRootNativeStateGate: false, fullDirectorNativeStateGate: false, fullPrivateServiceAPINativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, adapter, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, directReductions, actualResiduals, diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, logs,
    inheritedCoreChecks: { rerun: false, reason: 'No no-VM component/event/codec core implementation changed; this batch changes V8 pipeline orchestration', previous: baseline.inheritedCoreChecks },
    inheritedCodecChecks: { rerun: false, evidence: hash(predecessorFile), previous: baseline.inflater },
    limitations: ['Normal/getter each restart twice with 36 scopes per VM: 35 contain no non-main.js script, including actual Root state notification. Actual Director.buildRenderPipeline preserves visible builtin-pipeline bundle callbacks and engine Vec2/data-view/format-support helpers; exact bodies, ranges and source hashes recorded',
        'C++ preserves begin -> builder lookup -> resize dispatch -> builder setup -> end, repeated root/namespace reads, failures without end/finally, original Function.call and callback type/repeated getter semantics. No stages or builder work were skipped',
        'Resize dispatch retains actual iterators, Math.max/floor lookup/evaluation, callback/window rereads, queue push/reset iteration, partial queues after callback/reset failure, IteratorClose and shared reentrant queue behavior. Force is cleared only after successful reset',
        'Private editor value starts null, setter stores raw values before setting force, reader retains state while alive and state/functions collect together. New framework arrays/settings are private VM state owned by native functions, without new global roots',
        'Default resize preserves window/shadow format, repeated shadow-size fields, string-hint conversion and Symbol failures. Packaged enum references are compile-time constants; thin metadata snapshots those values. Public enum mutation was not introduced into the native algorithm. Format availability coercion, wraparound, NaN/Infinity, BigInt/Symbol type errors and raw backend failures covered',
        'OFF/components-only isolated original framework fallback is extracted unchanged into main.js for behavior only. Old native player with new bundle positively calibrates public control/helper residuals. New player/old bundle can natively select Director control while framework/Root retain previous public implementations',
        '134 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest, Native/HTML5 builds and one-file Cocos Native format rerun. Source audit confirms no shared/Web implementation, new player type/binding, JSB algorithm, smart pointer or C++ serialization',
        'The bundled builtin-pipeline module in src/chunks/bundle.js is explicitly unsigned; it is not accepted as an arbitrary player-script exemption. Its actual setup path and referenced engine helpers need continued migration',
        'Full builtin pipeline builder, pipeline data views, math API, error/custom codec fallbacks, Root/Director/private API/state authority, diagnostics modes, optional modules, internal hiding, other platforms/backends and performance remain unsigned. Whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: functionName(script, fn), ...(functionName(script, fn) !== (fn.functionName ?? fn.name) ? { originalName: fn.functionName ?? fn.name } : {}), count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('PIPELINE_BUILD_VERIFIED', output);
