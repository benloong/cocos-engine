'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'a621957152', predecessorFile = 'docs/acceptance/native-2d-20261128/native-base-constructors.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const baselineFile = predecessorFile, baseline = predecessor;
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'director-constructors-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'director-constructors-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'base-constructors-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'director-constructors-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'base-constructors-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'director-constructors-engine/cc.js'))); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'director-constructors-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-director-constructors.cjs')));
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) { assert.deepEqual(sample.cases, { native, behavior: true }); assert.equal(sample.collected, true); assert.equal(sample.observations.length, 17); }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]); assert.equal(value.records.length, 17 * value.samples.length);
    if (native) for (const record of value.records) {
        if (record.operation !== 'directorActualCallHook') assert.deepEqual(scripts(record), [], name + ':' + record.operation);
        else { const observed = scripts(record); assert.equal(observed.length, 1); assert.equal(observed[0].url, 'src/cocos-js/cc.js'); assert.deepEqual(observed[0].functions.map(fn => fn.name).sort(), ['', 'LifeCycleInvoker', 'MutableForwardIterator', 'ReusableInvoker', 'unscheduleAll'].sort()); }
    }
    if (name === 'before' || name === 'old') {
        calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
        for (const operation of ['directorDefault', 'directorDerived', 'directorNewTarget', 'directorForeignParent', 'directorInvokerParent', 'directorActualCallHook', 'directorEventInstance']) assert.ok(calibration[name][operation].length > 0, name + ':' + operation);
    }
}
const engineSource = fs.readFileSync(engineFile, 'utf8'), residuals = {};
const attribution = record => record.scripts.filter(script=>script.url!=='main.js').flatMap(script=>script.functions.map(fn=>{ const source=engineSource.slice(fn.ranges[0].startOffset,fn.ranges[0].endOffset); return {name:fn.functionName,count:fn.ranges[0].count,sha256:crypto.createHash('sha256').update(source).digest('hex'),source:source.slice(0,240)}; }));
const beforeCall = attribution(direct.before.records.find(r=>r.operation==='directorActualCallHook'));
for(const name of ['ON','getter']) {
    residuals[name] = direct[name].records.filter(r=>r.operation==='directorActualCallHook').map(attribution);
    for(const execution of residuals[name]) for(const fn of execution) assert.ok(beforeCall.some(old=>old.sha256===fn.sha256 && old.count>=fn.count), name+':'+fn.name);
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
for (const name of ['ON', 'getter']) {
    const value = inherited['base-' + name] = checked('base-' + name); compare('base-' + name, value, predecessor.direct[name]);
}
assert.equal(Object.keys(inherited).length, 117);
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
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'director-constructors-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['DIRECTOR_CONSTRUCTORS_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'director-constructors-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'director-constructors-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^DIRECTOR_CONSTRUCTORS_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const shells = ['cocos/game/director-export.jsb.ts'], legacy = ['cocos/game/director.legacy.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'pal', 'cocos/game/director.ts', 'cocos/scene-graph/component-scheduler.ts', 'cocos/scene-graph/node-activator.ts', 'cocos/core/utils/array.ts'), '');
const changedTS = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal').split(/\r?\n/)].filter(Boolean)); assert.deepEqual([...changedTS].sort(), [...shells, ...legacy].sort());
assert.equal(hash(legacy[0]), hash('cocos/game/director.ts'), 'exact shared Director snapshot');
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
const config = normalize(fs.readFileSync('cc.config.json', 'utf8')).replace('                "cocos/game/director.ts": "cocos/game/director-export.jsb.ts",\n', ''); assert.equal(config, normalize(git('show', parent + ':cc.config.json')));
const namespace = fs.readFileSync('cocos/game/director.ts','utf8').split('export declare namespace Director {')[1].split('\n}')[0];
assert.deepEqual([...namespace.matchAll(/export type (\w+)/g)].map(m=>m[1]).sort(), [...fs.readFileSync(shells[0],'utf8').matchAll(/type (\w+) = SharedDirector\./g)].map(m=>m[1]).sort(), 'public namespace types');
const expectedSources = { ...baseline.sourceHashes, ...predecessor.sourceHashes };
for (const [file, expected] of Object.entries(expectedSources)) if (file !== cppFile && file !== 'cc.config.json') assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', cppFile).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n'); assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(baselineFile), rerun: false, reason: 'C++ core unchanged; binding constructors only', logs: baseline.inheritedCoreChecks.logs }; for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [cppFile, ...shells, ...legacy, 'cc.config.json', 'native/.clang-format', probeFile, ...['director-constructors-fixture.js', 'run-director-constructors.cjs', 'run-director-constructors-regressions.cjs', 'verify-director-constructors.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const auditFile = path.join(directory, 'director-constructors-negative-audit.json'), audit = JSON.parse(fs.readFileSync(auditFile,'utf8'));
assert.equal(audit.probeRestored, true); assert.ok(audit.paths.some(p=>p.some(x=>x.edge==='internal:initial_map' && x.parent.name==='ReusableInvoker')));
assert.equal(audit.player, hash(path.join(directory,'director-constructors-diagnostic/native-2d-m6-gpu.exe')));
assert.equal(audit.log, hash(path.join(directory,'director-constructors-diagnostic.log')));
assert.equal(audit.snapshot, hash(audit.files.snapshot));
assert.equal(fs.readFileSync(audit.files.player).includes(Buffer.from('dumpNativeCtorHeap')), true);
assert.ok(fs.readFileSync(audit.files.log,'utf8').includes(audit.expectedFailure));
for(const name of ['ON','OFF','components-only']) assert.equal(fs.readFileSync(player(name)).includes(Buffer.from('dumpNativeCtorHeap')), false, 'diagnostic absent:'+name);
const report = { date: '2026-11-28', phase: 67, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    directorRuntimeConstructorNativeGate: true, defaultPrivateInitializationNativeGate: true, noDeferredInitializationGate: true,
    derivedAndNewTargetGate: true, privateResetAndParentOverrideGate: true, rawPartialWriteErrorGate: true, actualGetterGate: true,
    defaultConstructorEngineJSZeroGate: true, allObservedConstructorScopesEngineJSZeroGate: false, wrapperAndDerivedClassCollectionGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, nativeCPPFormatGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noDiagnosticInFinalPlayerGate: true,
    publicPlayerAPIDelta: [], bindingDelta: [],
    directorSingletonBootstrapNativeGate: false, nonSingletonDirectorAPINativeGate: false, fullDirectorNativeStateGate: false,
    fullPrivateServiceAPINativeGate: false, fullIteratorAPINativeGate: false, fullPipelineNativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct, calibration, residuals, inherited, reducedExecution, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: baseline.inheritedStartupRisk,
    negativeAudit: { ...audit, evidence: hash(auditFile), rerun: false, finalCollectionRechecked: true },
    inheritedBootstrapAudit: { evidence: hash(baselineFile), rerun: false, previous: baseline.inheritedBootstrapAudit },
    limitations: ['17 scopes in each normal/getter VM, two VMs per profile: 16 default/override/error/event construction scopes execute no engine script; explicit Function.prototype.call override retains five attributed legacy helpers',
        'C++ initializes Director fields, private component scheduler/invokers/iterators, activator and public Scheduler during construction. Independent instances, actual super/newTarget, reset methods, partial writes and raw errors preserve native-platform behavior',
        'Existing private prototypes/functions are identity metadata for compatibility objects, not new script exports. Native core Director still drives real scene lifecycle; non-singleton runtime APIs and full private service APIs remain unsigned',
        'V8 initial_map retained a temporary foreign ReusableInvoker parent and its Derived fixture context. A native allocation constructor refreshes that map on canonical allocation. Negative heap path/binary evidence is retained; diagnostic probe restored and absent from final players',
        'Exact Native-only Director legacy snapshot preserves singleton/module bootstrap. Original singleton still initializes through legacy code before export selection; bootstrap zero-script and full native state authority remain false',
        '117 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest tests, Native/HTML5 builds and one-file Cocos Native format check are rerun. No-VM core/historical bootstrap evidence inherited, not rerun',
        'OFF/component-only fixture explicitly unregisters its event listener to respect legacy callback-pool retention; native EventTarget self-reference collection is checked without unregistering',
        'CPU/allocation/GC performance, complete loading/render pipeline, Editor/non-JIT/other platforms/backends/physical touch and historical 0xC0000008 startup risk remain unsigned. Whole-frame/default promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_DIRECTOR_CONSTRUCTORS_VERIFIED', output);
