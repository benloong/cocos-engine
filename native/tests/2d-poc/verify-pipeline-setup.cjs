'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '39878bd472', predecessorFile = 'docs/acceptance/native-2d-20261128/native-director-startup.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pipeline-setup-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pipeline-setup-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'director-startup-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'pipeline-setup-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'director-startup-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'pipeline-setup-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'director-startup-data/src/cocos-js/cc.js'), 'utf8');
const diagnosticFunctionAliases = [];
for (const match of engineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)) {
    const canonical = match[2] === 'ccDebug' ? 'debug' : 'log';
    const original = [...previousEngineSource.matchAll(/function (debug|log)\(\.\.\.data\) \{\s*return (ccDebug|ccLog)\(\.\.\.data\);\s*\}/g)].find(value => value[1] === canonical); assert.ok(original);
    const restored = match[0].replace(match[1], canonical).replace('(0, diagnosticState.' + match[2] + ')', match[2]);
    assert.equal(restored.replace(/\s+/g, ' '), original[0].replace(/\s+/g, ' '));
    diagnosticFunctionAliases.push({ actual: match[1], canonical, start: match.index, end: match.index + match[0].length,
        sha256: crypto.createHash('sha256').update(match[0]).digest('hex'), previousSHA256: crypto.createHash('sha256').update(original[0]).digest('hex') });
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
const operations = ['setCustomPipeline', 'pipelineNameSymbol', 'setLegacyPipeline', 'setMissingPipeline', 'pipelineFactoryFailure', 'nativeBatcher', 'existingBatcher', 'fallbackBatcher', 'batcherAdd', 'batcherSort', 'batcherStrictReceiver', 'batcherInitializeFalse', 'privatePipelineFactory', 'diagnosticDebug', 'diagnosticLog', 'diagnosticSpread', 'diagnosticSpreadFailure', 'diagnosticGetterFailure'];
const direct = {}, calibration = {};
const adapter = hash(path.join(directory, 'pipeline-setup-data/jsb-adapter/web-adapter.js'));
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), observed = !portable;
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'pipeline-setup-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-pipeline-setup.cjs')));
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { rootNative: native, batcherNative: native, factoryNative: native, debugNative: native, logNative: native, factoryCapability: native || name === 'old', behavior: true });
        assert.deepEqual(sample.observations, [...(observed ? ['actualDirectorInit', 'actualSetRenderPipeline'] : []), ...operations]);
        assert.equal(sample.factoryValueRetained, true); assert.equal(sample.collected, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, (operations.length + 2 * Number(observed)) * value.samples.length);
    if (native) for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    if (!native) {
        calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
        for (const operation of operations.slice(0, 12).concat(observed ? ['actualSetRenderPipeline'] : [])) assert.ok(calibration[name][operation].length > 0, name + ':' + operation);
    }
}
const directReductions = {};
const functionCounts = record => { const map = new Map(); for (const script of scripts(record)) for (const fn of script.functions) { const name = script.url + ':' + fn.name; map.set(name, (map.get(name) || 0) + fn.count); } return map; };
for (const name of ['ON', 'getter']) for (const record of direct[name].records) {
    const previous = direct.before.records.find(prior => prior.operation === record.operation); assert.ok(previous);
    const counts = functionCounts(previous);
    for (const [fn, count] of functionCounts(record)) assert.ok(counts.has(fn) && count <= counts.get(fn), name + ':' + record.operation + ':' + fn);
    directReductions[record.operation] = { before: scripts(previous), after: scripts(record) };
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
for (const name of ['ON', 'getter', 'unknown']) { const value = inherited['startup-' + name] = checked('startup-' + name); compare('startup-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 128);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'pipeline-setup-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['PIPELINE_SETUP_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'pipeline-setup-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'pipeline-setup-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^PIPELINE_SETUP_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', shellFile = 'cocos/root.jsb.ts';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
const debugFile = 'cocos/core/platform/debug.legacy.ts', debugShell = 'cocos/core/platform/debug.jsb.ts', pipelineFile = 'cocos/rendering/custom/index.jsb.ts', exportFile = 'exports/custom-pipeline.jsb.ts';
const changed = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'exports', 'pal').split(/\r?\n/)].filter(Boolean));
assert.deepEqual([...changed].sort(), [shellFile, debugFile, debugShell, pipelineFile, exportFile, 'cc.config.json'].sort());
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions(cppFile), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.doesNotMatch(additions(shellFile), /=>|function|\b(?:if|for|while|class|new)\b/);
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![cppFile, shellFile, exportFile, 'cc.config.json'].includes(file)) assert.equal(hash(file), expected, file);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
let diagnostic = normalize(fs.readFileSync(debugFile, 'utf8')).split('\n// Native-only diagnostic identities;')[0];
diagnostic = diagnostic.replace(/declare const jsb: any;\nconst nativeDiagnostics = [\s\S]*?const diagnosticState: any = nativeDiagnostics\?\.state \|\| \{\};\n/, '')
    .replace('nativeDiagnostics ? nativeDiagnostics.empty : ((): void => {})', '(): void => {}')
    .replace(/^diagnosticState\.(ccLog|ccWarn|ccError|ccAssert|ccDebug) =/gm, 'let $1 =')
    .replace(/\(0, diagnosticState\.(ccLog|ccWarn|ccError|ccAssert|ccDebug)\)/g, '$1')
    .replace(/\bdiagnosticState\.(ccLog|ccWarn|ccError|ccAssert|ccDebug)\b/g, '$1');
assert.equal(normalize(diagnostic), normalize(fs.readFileSync('cocos/core/platform/debug.ts', 'utf8')), 'diagnostic wiring normalization');
let pipeline = normalize(fs.readFileSync(pipelineFile, 'utf8')).replace('declare const jsb: any;\n', '')
    .replace(/\nconst nativePipelineFactory = [\s\S]*?export \{ publicCreateCustomPipeline as createCustomPipeline \};\n/, '')
    .replace('function createCustomPipeline (): Pipeline {', 'export function createCustomPipeline (): Pipeline {');
assert.equal(pipeline, normalize(git('show', parent + ':' + pipelineFile)), 'pipeline factory normalization');
let config = normalize(fs.readFileSync('cc.config.json', 'utf8'));
config = config.replace('                "cocos/core/platform/debug.ts": "cocos/core/platform/debug.jsb.ts",\n', '');
assert.equal(config, normalize(git('show', parent + ':cc.config.json')));
const exportSource = normalize(fs.readFileSync(exportFile, 'utf8')).replace("        pipelineDescriptor: Object.getOwnPropertyDescriptor(rendering, 'createCustomPipeline'), createPipeline: rendering.createCustomPipeline,\n", '');
assert.equal(exportSource, normalize(git('show', parent + ':' + exportFile)));
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'C++ core unchanged; pipeline/diagnostic binding implementation only', logs: baseline.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [cppFile, shellFile, debugFile, debugShell, pipelineFile, exportFile, 'cc.config.json', 'native/.clang-format', probeFile, ...['pipeline-setup-fixture.js', 'run-pipeline-setup.cjs', 'run-pipeline-setup-regressions.cjs', 'verify-pipeline-setup.cjs'].map(file => 'native/tests/2d-poc/' + file)];
assert.deepEqual(scripts(inherited['director-init-ON'].records[0]), []);
for (const name of ['startup-ON', 'startup-getter']) for (const record of inherited[name].records.filter(record => record.operation === 'actualSetRenderPipeline')) assert.deepEqual(scripts(record), []);
const loggingFile = path.join(directory, 'pipeline-setup-logging.log'); assert.match(fs.readFileSync(loggingFile, 'utf8'), /LOGGING_JEST_OK/); logs.logging = hash(loggingFile);
const report = { date: '2026-11-28', phase: 72, parent, platform: baseline.platform,
    rootPipelineSetupNativeGate: true, batcherAdapterNativeGate: true, pipelineFactoryNativeGate: true,
    diagnosticDebugLogNativeEntryGate: true, nativeEmptyBackendGate: true, restSpreadAndReceiverGate: true,
    factoryLastValueLifetimeGate: true, transientBatcherAdapterCollectionGate: true,
    richTextConfigDirectorInitEngineJSZeroGate: true, richTextConfigSetPipelineEngineJSZeroGate: true,
    actualGetterAndOrderGate: true, noMetadataGetterProbeGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    actualRenderPipelineSetupMeasuredGate: true, actualRenderPipelineSetupEngineJSZeroGate: true,
    allDiagnosticModesNativeGate: false, fullDiagnosticAPINativeGate: false,
    fullCanvasAPINativeGate: false, fullDynamicAtlasAPINativeGate: false, fullRootAPINativeGate: false, fullRootNativeStateGate: false,
    optionalDataPoolManagerNativeGate: false, fullPipelineNativeGate: false, allModuleBootstrapEngineJSZeroGate: false,
    nonSingletonDirectorAPINativeGate: false, fullDirectorNativeStateGate: false, fullPrivateServiceAPINativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, adapter, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, directReductions, diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, logs, inheritedCoreChecks,
    inheritedStartupRisk: baseline.inheritedStartupRisk, inheritedNegativeAudit: { evidence: hash(predecessorFile), rerun: false, previous: baseline.inheritedNegativeAudit },
    limitations: ['Actual Director.init and Root.setRenderPipeline plus 18 API/order/error scopes execute no non-main.js script in normal/getter profiles across two VMs each. This signs the current Windows/V8/richtext/DebugMode.NONE configuration and stages, not entire application bootstrap or all pipeline APIs',
        'Root custom/legacy/missing branches preserve repeated namespace reads, actual Function.call/getters, raw result, ignored factory/init results, string-hint conversion/Symbol errors and batcher order. Native batcher getter is reread; fallback initialize failure clears and destroys the root; add/sort adapters preserve contains/sort/native-root work and strict receivers',
        'Per-module factory private state retains the last raw result until replacement and is collected with the factory. Instance batcher adapters use uncached strict native proxies so captured methods/instances do not become global roots. Lifecycle/weak checks cover these contracts',
        'Native debug/log entries read the selected private backend before rest-array spread, preserve undefined receiver, actual iterator, arbitrary values/results and raw failures. Native reset empty backend is freshly created without engine code; mode selection, verbose/web-page backends, other diagnostic APIs and full diagnostic state authority remain legacy and unsigned',
        'The Native-only diagnostic snapshot changes private variable storage/call wiring and empty-backend selection only; normalization restores the shared source exactly. Native pipeline file keeps the original fallback factory. JSB additions are identity metadata and export selection; no algorithm moved into thin shells',
        'Previous player/new bundle and new player/old bundle positively calibrate pipeline/batcher residuals. New private factories can be available even when an old bundle selects legacy public APIs. OFF/component-only lack actual startup instrumentation, with behavior compared only',
        '128 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest plus existing logging tests, Native/HTML5 builds and one-file Cocos Native formatting rerun. Equal Web hash and strict source normalization enforce no shared/Web implementation changes. Core/historical checks inherited, not rerun',
        'No new player type/internal binding, smart pointer or C++ serialization. Full render pipeline builder/init/destroy APIs, diagnostics modes, Root/private API/state authority, optional skeletal modules, internal hiding, other platforms/backends and CPU/allocation/GC performance unsigned; whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: functionName(script, fn), ...(functionName(script, fn) !== (fn.functionName ?? fn.name) ? { originalName: fn.functionName ?? fn.name } : {}), count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('PIPELINE_SETUP_VERIFIED', output);
