'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '90a1138b7b', predecessorFile = 'docs/acceptance/native-2d-20261128/native-director-initialization.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'root-initialization-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'root-initialization-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'director-initialization-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'root-initialization-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'director-initialization-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'root-initialization-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const operations = ['rootCtor', 'rootViews', 'rootCtorOrder', 'rootCtorFalsyPool', 'rootCtorPartialFailure', 'rootPipelineSuper', 'rootPipelineResetSuper', 'rootPipelineLexicalSuper', 'pipelineOn', 'pipelineEmit', 'pipelineOff', 'pipelineOnce', 'pipelineEmitOnce', 'pipelineBorrowedOn', 'pipelineBorrowedOnce', 'settingsOverrideUndefined', 'settingsInherited', 'settingsNull', 'settingsReadOrder', 'settingsHasFailure', 'settingsPrimitiveCategory', 'deviceViews', 'swapchainView', 'rootInitialize', 'rootInitializeFallback', 'rootInitializeFreshFallback', 'rootInitializeNullPool', 'rootInitializeFalsyPool', 'rootInitializeFailure'];
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), observed = !portable;
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'root-initialization-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-root-initialization.cjs')));
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, initNative: native, settingsNative: native, behavior: true });
        assert.deepEqual(sample.observations, [...(observed ? ['actualRootCtor', 'actualRootInitialize'] : []), ...operations]);
        assert.equal(sample.actualStartupObserved, observed); assert.equal(sample.getterCalls, name === 'getter' ? 5 : 0); assert.equal(sample.collected, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, (operations.length + 2 * Number(observed)) * value.samples.length);
    if (native) for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    if (!native) {
        calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
        for (const operation of ['rootCtor', 'rootCtorOrder', 'rootCtorPartialFailure', 'pipelineOn', 'pipelineOnce', 'pipelineBorrowedOn', 'pipelineBorrowedOnce', 'settingsInherited', 'deviceViews', 'swapchainView', 'rootInitialize', 'rootInitializeFailure', ...(observed ? ['actualRootCtor', 'actualRootInitialize'] : [])]) assert.ok(calibration[name][operation].length > 0, name + ':' + operation);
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
for (const name of ['ON', 'getter']) { const value = inherited['director-init-' + name] = checked('director-init-' + name); compare('director-init-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 123);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'root-initialization-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['ROOT_INITIALIZATION_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'root-initialization-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'root-initialization-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^ROOT_INITIALIZATION_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', shellFile = 'cocos/root.jsb.ts';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'native/CMakeLists.txt').split(/\r?\n/).filter(Boolean), [shellFile]);
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions(cppFile), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.doesNotMatch(additions(shellFile), /=>|function|\b(?:if|for|while|class|new)\b/);
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (file !== cppFile) assert.equal(hash(file), expected, file);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'C++ core unchanged; Root/settings/device binding implementation only', logs: baseline.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [cppFile, shellFile, 'native/.clang-format', probeFile, ...['root-initialization-fixture.js', 'run-root-initialization.cjs', 'run-root-initialization-regressions.cjs', 'verify-root-initialization.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const startupResidualSources = inherited['director-init-ON'].records[0].scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => {
    const scriptFile = path.join(directory, 'root-initialization-data', script.url), scriptSource = fs.readFileSync(scriptFile, 'utf8');
    const range = fn.ranges[0], source = scriptSource.slice(range.startOffset, range.endOffset);
    return { url: script.url, scriptSHA256: hash(scriptFile), name: fn.functionName, start: range.startOffset, end: range.endOffset, count: range.count,
        sha256: crypto.createHash('sha256').update(source).digest('hex'), excerpt: source.slice(0, 200) };
}));
assert.deepEqual(startupResidualSources.filter(source => source.url === 'src/cocos-js/cc.js').map(source => source.name), ['set enabled', 'init', '', 'get forceResizeAllWindows']);
assert.deepEqual(startupResidualSources.filter(source => source.url === 'jsb-adapter/web-adapter.js').map(source => source.excerpt), ["get['width'](){return this['_width'];}", "get['height'](){return this['_height'];}"]);
const fixtureNegativeDirectory = 'native/tests/2d-poc/build/root-initialization-UL9TRo';
const fixtureNegativeLog = path.join(fixtureNegativeDirectory, 'player.log');
assert.match(fs.readFileSync(fixtureNegativeLog, 'utf8'), /Cannot set property on of \[object Object\] which has only a getter/);
assert.equal(hash(path.join(fixtureNegativeDirectory, 'native-2d-m6-gpu.exe')), hash(path.join(directory, 'root-initialization-before-super-fix-signed-ON/native-2d-m6-gpu.exe')));
const fixtureNegativeAudit = { kind: 'test fixture prototype override escaped intended scope', directory: fixtureNegativeDirectory,
    log: hash(fixtureNegativeLog), entry: hash(path.join(fixtureNegativeDirectory, 'Resources/main.js')), productChangedForFixtureFix: false,
    fix: 'Install and restore event/device/settings getters only around each synchronous Root operation; metadata probe uses a separately scoped DataPoolManager getter', finalFixtureRerun: ['ON', 'getter', 'before', 'old', 'OFF', 'components-only'] };
const superNegativeDirectory = 'native/tests/2d-poc/build/root-initialization-EZVhgl', superNegativeLog = path.join(superNegativeDirectory, 'player.log');
assert.match(fs.readFileSync(superNegativeLog, 'utf8'), /ROOT_INITIALIZATION_FAILED Error: super.once must reread the mutated home prototype/);
const superNegativePlayer = hash(path.join(superNegativeDirectory, 'native-2d-m6-gpu.exe')); assert.notEqual(superNegativePlayer, players.ON);
assert.equal(superNegativePlayer, hash(path.join(directory, 'root-initialization-before-super-fix-signed-ON/native-2d-m6-gpu.exe')));
const superLookupNegativeAudit = { directory: superNegativeDirectory, log: hash(superNegativeLog), entry: hash(path.join(superNegativeDirectory, 'Resources/main.js')),
    player: superNegativePlayer, engineJS, finalFixture: hash(path.join(__dirname, 'root-initialization-fixture.js')),
    fix: 'Resolve the lexical home prototype again after eventTargetOn assignment, before super.once; keep raw receiver and original mutation order', finalRerun: ['ON', 'getter', 'before', 'old', 'OFF', 'components-only'] };
const report = { date: '2026-11-28', phase: 70, parent, platform: baseline.platform,
    rootCtorNativeGate: true, rootInitializeNativeGate: true, settingsQueryNativeGate: true, deviceQueriesNativeGate: true,
    pipelineEventAdapterNativeGate: true, richTextConfigRootStartupEngineJSZeroGate: true, directScopesEngineJSZeroGate: true,
    pipelineCycleAndTemporarySuperCollectionGate: true, lexicalSuperMutationGate: true, actualGetterAndOrderGate: true, noMetadataGetterProbeGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    actualDirectorStartupEngineJSZeroGate: false, fullRootAPINativeGate: false, fullRootNativeStateGate: false,
    optionalDataPoolManagerNativeGate: false, fullPipelineNativeGate: false, allModuleBootstrapEngineJSZeroGate: false,
    nonSingletonDirectorAPINativeGate: false, fullDirectorNativeStateGate: false, fullPrivateServiceAPINativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, directReductions, startupResidualSources, fixtureNegativeAudit, superLookupNegativeAudit, inherited, reducedExecution, cameras, rollback, logs, inheritedCoreChecks,
    inheritedStartupRisk: baseline.inheritedStartupRisk, inheritedNegativeAudit: { evidence: hash(predecessorFile), rerun: false, previous: baseline.inheritedNegativeAudit },
    limitations: ['Two real Root startup scopes and 29 API/behavior/error scopes execute no non-main.js script in normal/getter profiles across two VMs. Work is synchronous and actual Root construction is unchanged; API probes borrow the shell methods on plain objects without creating extra native Root instances',
        'Root constructor preserves raw/falsy and repeatedly read DataPoolManager, actual Map constructors, eager independent fields, pipeline lexical super method access/receiver and dynamic parent/newTarget/replacement object, listener getter and partial failures. Optional real DataPoolManager/skeletal modules are not signed',
        'Root initialize preserves actual _initialize/swapchain/querySettings/Category/texture-pool accesses, ignored inputs/results, fresh falsy-layout arrays, nullish-only optional chain and raw exceptions. Settings query preserves override precedence, undefined/null/inheritance, in/get repeats, proxy/coercion and error behavior; settings loading/state authority is unchanged',
        'Pipeline event on/once forward fixed arity and return values. Native default events and self-reference cycles plus temporary super constructor collection are checked. A setter changing the lexical home prototype has a reproduced negative and native fix. A separately recorded overly broad fixture getter failed module startup; that fixture correction required no product change',
        'Previous player/new bundle and new player/old bundle positively calibrate old Root/settings/device methods. OFF/component-only compare API behavior without unavailable real-startup observation, explicitly removing the legacy cycle listener before collection',
        '123 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest tests, Native/HTML5 builds and one-file Cocos Native formatting rerun. No-VM core/historical negative evidence inherited, not rerun',
        'JSB adds identity metadata only; no PipelineEventProcessor or device/settings internal type export added. Root model/light/pool APIs, full state authority, pipeline creation, dynamic atlas/Widget startup listeners and module export getters still need migration. Other platforms/backends, Editor/non-JIT/physical touch and CPU/allocation/GC performance unsigned; whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('ROOT_INITIALIZATION_VERIFIED', output);
