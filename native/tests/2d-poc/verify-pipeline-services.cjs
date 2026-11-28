'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '58c4c1ef94', predecessorFile = 'docs/acceptance/native-2d-20261128/native-pipeline-setup.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pipeline-services-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pipeline-services-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'pipeline-setup-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'pipeline-services-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'pipeline-setup-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'pipeline-services-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'pipeline-setup-data/src/cocos-js/cc.js'), 'utf8');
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
const operations = ['queryBeforeInit', 'initPlain', 'initEmpty', 'initShort', 'initFalsy', 'queryPassDefault', 'queryPassRaw', 'querySubpass', 'queryPhaseDefault', 'queryPhaseNumeric', 'completeNumeric', 'completeValues', 'setBuilder', 'getBuilderFallback', 'getBuilderRaw', 'getBuilderDynamic', 'initFailure', 'queryAfterFailure', 'destroy', 'queryAfterDestroy', 'initEmptyOrder', 'initCoercion', 'initCompressed', 'initCompressedCustom'];
const direct = {}, calibration = {}, directReductions = {};
const adapter = hash(path.join(directory, 'pipeline-services-data/jsb-adapter/web-adapter.js'));
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'pipeline-services-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-pipeline-services.cjs')));
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { capability: native || name === 'old', publicNative: native, behavior: true });
        assert.deepEqual(sample.observations, [...(native ? ['actualPipelineInit'] : []), ...operations]);
        assert.equal(sample.moduleRetained, true); assert.equal(sample.collected, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, (operations.length + Number(native)) * value.samples.length);
    if (native) for (const record of value.records) {
        if (['actualPipelineInit', 'initCompressed'].includes(record.operation)) assert.ok(scripts(record).length > 0, record.operation + ': codec residual must remain visible');
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    }
    if (!native) {
        calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
        for (const operation of operations.filter(value => value !== 'initCompressed')) if (name !== 'old') assert.deepEqual(calibration[name][operation], [], 'isolated fallback is extracted into main.js');
    }
}
for (const name of ['ON', 'getter']) for (const record of direct[name].records) directReductions[record.operation] = { after: scripts(record) };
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
for (const name of ['ON', 'getter']) { const value = inherited['setup-' + name] = checked('setup-' + name); compare('setup-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 130);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'pipeline-services-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['PIPELINE_SERVICES_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'pipeline-services-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'pipeline-services-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^PIPELINE_SERVICES_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', pipelineFile = 'cocos/rendering/custom/index.jsb.ts', exportFile = 'exports/custom-pipeline.jsb.ts';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt').split(/\r?\n/).filter(Boolean).sort(), [pipelineFile, exportFile].sort());
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![cppFile, pipelineFile, exportFile].includes(file)) assert.equal(hash(file), expected, file);
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions(cppFile), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.doesNotMatch(additions(exportFile), /=>|function|\b(?:for|while|class|new)\b/);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
let pipeline = normalize(fs.readFileSync(pipelineFile, 'utf8')).split('\nconst nativePipelineServices =')[0];
pipeline = pipeline.replace(/^function (setCustomPipeline|getCustomPipeline|init|destroy|getPassID|getSubpassID|getPhaseID|completePhaseName) /gm, 'export function $1 ');
assert.equal(normalize(pipeline), normalize(git('show', parent + ':' + pipelineFile)), 'fallback algorithms unchanged');
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), cppFile, pipelineFile, exportFile])];
const report = { date: '2026-11-28', phase: 73, parent, platform: baseline.platform,
    pipelineServicesEntryNativeGate: true, modulePrivateLifetimeGate: true, moduleFailurePreservationGate: true,
    builderMapAndFallbackOrderGate: true, numericConversionReceiverGate: true, actualGetterAndOrderGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    actualPipelineInitMeasuredGate: true, actualPipelineInitEngineJSZeroGate: false, compressedLayoutNativeGate: false,
    fullPipelineNativeGate: false, fullRootNativeStateGate: false, fullDirectorNativeStateGate: false,
    fullPrivateServiceAPINativeGate: false, allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, players, previousPlayer, engineJS, oldEngineJS, probe, adapter, webEngineJS: hash(webFile),
    predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, directReductions, diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, logs,
    inheritedCoreChecks: { rerun: false, reason: 'This batch changes V8 binding services only; no no-VM core implementation changed', previous: baseline.inheritedCoreChecks },
    limitations: ['Eight public custom-pipeline services select native implementations. Builder Map lookup/fallback, module init/destroy/pass/subpass/phase, callee-before-argument order, dynamic numeric conversion and raw values/errors are covered',
        'Normal/getter profiles each restart twice. Each VM observes actual startup init plus 24 isolated scopes. 23 isolated scopes contain no non-main.js script; actual startup and default compressed decoding still execute the legacy codec and are explicitly unsigned',
        'Factory callbacks are isolated user code; baseline functions are extracted unchanged from the Native TS fallback and transpiled into main.js. Fallback records in main.js calibrate semantics, not engine-zero execution. Public selection is checked for old player, old bundle, OFF and components-only',
        'Private module state retains the last successful raw Factory.init result through init failure and destroy, and is collected with its service functions. No global strong roots were added',
        '130 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest, Native/HTML5 builds and one-file Cocos Native formatting rerun. Web hash and fallback source normalization unchanged',
        'Default compressed decoder, framework resize dispatch, Director pipeline builder entry, remaining Root/private APIs/state authority, other diagnostics modes, optional modules, internal binding hiding, other platforms/backends and performance remain unsigned. Whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: functionName(script, fn), ...(functionName(script, fn) !== (fn.functionName ?? fn.name) ? { originalName: fn.functionName ?? fn.name } : {}), count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('PIPELINE_SERVICES_VERIFIED', output);
