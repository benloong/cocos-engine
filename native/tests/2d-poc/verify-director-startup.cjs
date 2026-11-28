'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '52c6cf2b31', predecessorFile = 'docs/acceptance/native-2d-20261128/native-root-initialization.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'director-startup-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'director-startup-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'root-initialization-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'director-startup-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'root-initialization-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'director-startup-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const operations = ['atlasEnabledGet', 'atlasEnabledSet', 'atlasInit', 'atlasInitSetterFailure', 'atlasInitFlagFailure', 'canvas-width', 'canvas-height', 'canvasUnknownType', 'widgetInitCallback', 'widgetCallbackConstruct', 'widgetInitFailure'];
const direct = {}, calibration = {};
const adapter = hash(path.join(directory, 'director-startup-data/jsb-adapter/web-adapter.js'));
for (const name of ['ON', 'getter', 'unknown', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter', 'unknown'].includes(name), portable = ['OFF', 'components-only'].includes(name), observed = !portable;
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'director-startup-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-director-startup.cjs')));
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    assert.equal(value.unknownCanvas, name === 'unknown'); assert.equal(value.adapter, adapter);
    if (name === 'unknown') assert.notEqual(value.observedAdapter, adapter); else assert.equal(value.observedAdapter, adapter);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, setterNative: native, canvasNative: name === 'ON', callbackNative: native || name === 'old', behavior: true });
        assert.deepEqual(sample.observations, [...(observed ? ['actualDirectorInit', 'actualSetRenderPipeline'] : []), ...operations]);
        assert.equal(sample.startupGetterReads, name === 'getter' ? 2 : 0); assert.equal(sample.toStringReads, 0); assert.equal(sample.collected, true);
        assert.equal(sample.playerCanvasOverridePreserved, name === 'getter'); assert.equal(sample.unknownCanvas, name === 'unknown');
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, (operations.length + 2 * Number(observed)) * value.samples.length);
    if (native) for (const record of value.records) {
        const residual = scripts(record), fallback = name === 'unknown' && ['actualDirectorInit', 'canvas-width', 'canvas-height'].includes(record.operation);
        if (record.operation === 'actualSetRenderPipeline') { assert.ok(residual.length > 0); continue; }
        if (fallback) { assert.ok(residual.length > 0); assert.ok(residual.every(script => script.url === 'jsb-adapter/web-adapter.js')); }
        else assert.deepEqual(residual, [], name + ':' + record.operation);
    }
    if (!native) {
        calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
        for (const operation of ['atlasEnabledGet', 'atlasEnabledSet', 'atlasInit', 'atlasInitSetterFailure', 'atlasInitFlagFailure', 'canvas-width', 'canvas-height', ...(observed ? ['actualDirectorInit', 'actualSetRenderPipeline'] : [])]) assert.ok(calibration[name][operation].length > 0, name + ':' + operation);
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
for (const name of ['ON', 'getter']) { const value = inherited['root-init-' + name] = checked('root-init-' + name); compare('root-init-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 125);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'director-startup-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['DIRECTOR_STARTUP_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'director-startup-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'director-startup-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^DIRECTOR_STARTUP_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', shellFile = 'cocos/root.jsb.ts';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
const widgetFile = 'cocos/ui/widget-manager.runtime.legacy.ts', atlasFile = 'cocos/2d/utils/dynamic-atlas/atlas-manager.legacy.ts', exportFile = 'exports/custom-pipeline.jsb.ts';
const changed = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'exports', 'pal').split(/\r?\n/)].filter(Boolean));
assert.deepEqual([...changed].sort(), [shellFile, widgetFile, atlasFile, exportFile, 'cc.config.json'].sort());
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions(cppFile), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.doesNotMatch(additions(shellFile), /=>|function|\b(?:if|for|while|class|new)\b/);
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![cppFile, shellFile].includes(file)) assert.equal(hash(file), expected, file);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
const widget = normalize(fs.readFileSync(widgetFile, 'utf8')).replace(/declare const jsb: any;\nconst nativeWidgetInit = [\s\S]*?director.on\(DirectorEvent.INIT, nativeWidgetInit\?\.listener \|\| \(\(\) => \{\n    widgetManager.init\(\);\n\}\)\);$/, 'director.on(DirectorEvent.INIT, () => {\n    widgetManager.init();\n});');
assert.equal(widget, normalize(fs.readFileSync('cocos/ui/widget-manager.ts', 'utf8')), 'Widget snapshot normalization');
const atlas = normalize(normalize(fs.readFileSync(atlasFile, 'utf8')).split('// Native-only identity handoff;')[0]);
assert.equal(atlas, normalize(fs.readFileSync('cocos/2d/utils/dynamic-atlas/atlas-manager.ts', 'utf8')), 'atlas snapshot normalization');
let config = normalize(fs.readFileSync('cc.config.json', 'utf8'));
for (const [source, target] of [['exports/custom-pipeline.ts', exportFile], ['cocos/ui/widget-manager.ts', widgetFile], ['cocos/2d/utils/dynamic-atlas/atlas-manager.ts', atlasFile]]) config = config.replace('                "' + source + '": "' + target + '",\n', '');
assert.equal(config, normalize(git('show', parent + ':cc.config.json')));
const exportSource = normalize(fs.readFileSync(exportFile, 'utf8')).replace('/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */\n', '').replace("import { forceResizeAllWindows } from '../cocos/rendering/custom/framework';\n", '').split('\ndeclare const jsb: any;')[0];
const statements = value => normalize(value).split('\n').filter(line => line.trim());
assert.deepEqual(statements(exportSource), statements(fs.readFileSync('exports/custom-pipeline.ts', 'utf8')), 'pipeline export normalization');
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'C++ core unchanged; startup binding callbacks/getters only', logs: baseline.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [cppFile, shellFile, widgetFile, atlasFile, exportFile, 'cc.config.json', 'native/.clang-format', probeFile, ...['director-startup-fixture.js', 'run-director-startup.cjs', 'run-director-startup-regressions.cjs', 'verify-director-startup.cjs'].map(file => 'native/tests/2d-poc/' + file)];
assert.deepEqual(scripts(inherited['director-init-ON'].records[0]), []);
const pipelineRecord = direct.ON.records.find(record => record.operation === 'actualSetRenderPipeline');
const pipelineResidualSources = pipelineRecord.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => {
    const scriptFile = path.join(directory, 'director-startup-data', script.url), scriptSource = fs.readFileSync(scriptFile, 'utf8');
    const range = fn.ranges[0], source = scriptSource.slice(range.startOffset, range.endOffset);
    return { url: script.url, scriptSHA256: hash(scriptFile), name: fn.functionName, start: range.startOffset, end: range.endOffset, count: range.count,
        sha256: crypto.createHash('sha256').update(source).digest('hex'), excerpt: source.slice(0, 200) };
}));
assert.deepEqual(pipelineResidualSources.map(source => source.name), ['debug', 'ccDebug', '', '', 'createCustomPipeline']);
for (const source of pipelineResidualSources) assert.equal(source.count, 1);
const fixtureNegativeAudit = [];
for (const [name, message, cause] of [['Xivj67', /private widget callback retained its manager/, 'Observer retained temporary factory manager/listener in global startup state'], ['41l2yw', /Cannot create proxy with a non-object as target or handler/, 'Observer treated a dummy Root metadata probe as the real Root prototype']]) {
    const archive = 'native/tests/2d-poc/build/director-startup-' + name, logFile = path.join(archive, 'player.log');
    assert.match(fs.readFileSync(logFile, 'utf8'), message);
    fixtureNegativeAudit.push({ directory: archive, log: hash(logFile), entry: hash(path.join(archive, 'Resources/main.js')), player: hash(path.join(archive, 'native-2d-m6-gpu.exe')), cause, productChangedForFixtureFix: false });
}
const report = { date: '2026-11-28', phase: 71, parent, platform: baseline.platform,
    widgetInitCallbackNativeGate: true, dynamicAtlasStartupNativeGate: true, readonlyRenderingExportNativeReadGate: true,
    knownBuiltinCanvasQueriesNativeGate: true, richTextConfigDirectorInitEngineJSZeroGate: true,
    userCanvasOverridePreservedGate: true, unknownCanvasVersionFallbackGate: true, userToStringNotCalledGate: true,
    callbackAndManagerCollectionGate: true, actualGetterAndOrderGate: true, noMetadataGetterProbeGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    actualRenderPipelineSetupMeasuredGate: true, actualRenderPipelineSetupEngineJSZeroGate: false,
    fullCanvasAPINativeGate: false, fullDynamicAtlasAPINativeGate: false, fullRootAPINativeGate: false, fullRootNativeStateGate: false,
    optionalDataPoolManagerNativeGate: false, fullPipelineNativeGate: false, allModuleBootstrapEngineJSZeroGate: false,
    nonSingletonDirectorAPINativeGate: false, fullDirectorNativeStateGate: false, fullPrivateServiceAPINativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, adapter, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, directReductions, pipelineResidualSources, fixtureNegativeAudit, inherited, reducedExecution, cameras, rollback, logs, inheritedCoreChecks,
    inheritedStartupRisk: baseline.inheritedStartupRisk, inheritedNegativeAudit: { evidence: hash(predecessorFile), rerun: false, previous: baseline.inheritedNegativeAudit },
    limitations: ['Complete actual Director.init is synchronously measured with no non-main.js script in normal/getter profiles across two VMs each. This signs the current Windows/V8/richtext configuration and stage only, not entire application bootstrap or all optional modules',
        'Widget INIT listener retains its original insertion point, dynamic manager.init getter/receiver/zero arity and ignored result/errors; no temporary manager/callback is globally rooted. Dynamic atlas startup preserves cleanup flag getter and actual enabled setter; its native default setter remains empty',
        'Rendering namespace readonly getter is privately tagged with its actual selected alias; the module property remains intact. Native callers read it without executing the thin export getter. Direct script reads may still execute the thin export getter',
        'Only builtin-adapter class/getter origins and recognized width/height getter forms are adapted. V8 builtin FunctionProtoToString avoids user hooks; setter identity and raw values remain. Main.js getter overrides, type proxies and instrumented unknown getter bodies retain their actual behavior. Unknown adapter configuration intentionally executes engine getters and is not signed as zero-script startup',
        'Actual Root.setRenderPipeline is also synchronously measured, retaining five engine functions: custom pipeline factory, Root wrapper/batcher adapter and debug/noop backend. Names, source hashes and offsets are recorded; pipeline creation and diagnostic state remain next work',
        'Previous player/new bundle and new player/old bundle positively calibrate startup residuals. A new player with old bundle can still service a separately requested private factory; this capability is distinct from module selection. OFF/component-only lack actual startup instrumentation, with API behavior compared only',
        '125 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest tests, Native/HTML5 builds and one-file Cocos Native formatting rerun. Legacy snapshot normalization and equal Web hash enforce no shared/Web implementation changes. Core/historical negative checks inherited, not rerun',
        'JSB additions are identity metadata, export/callback selection and unchanged legacy snapshots. No new player type/internal binding, smart pointer or serialization implementation. Full pipeline/Root/private API/state authority, optional skeletal modules, internal hiding, other platforms/backends and CPU/allocation/GC performance unsigned; whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('DIRECTOR_STARTUP_VERIFIED', output);
