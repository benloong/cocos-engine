'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '6e4911b1e7', predecessorFile = 'docs/acceptance/native-2d-20261128/native-scheduler-api.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'system-runtime-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'system-runtime-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'scheduler-api-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'system-runtime-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'scheduler-api-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS);
assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) {
        if (field === 'probe') assert.equal(value[field], probe, name);
        else assert.ok(Object.values(testSources).includes(value[field]), name + ':' + field);
    }
    return value;
}
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name);
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, testSources['native/tests/2d-poc/system-runtime-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-system-runtime.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, ...(!portable && { rawGetter: native }), behavior: true }); assert.equal(sample.collected, true);
        assert.equal(sample.observations.length, portable ? 21 : name === 'old' ? 25 : 27);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    if (native) for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    if (name === 'before' || name === 'old') {
        calibration[name] = Object.fromEntries(value.records.map(record => { const execution = scripts(record); assert.ok(execution.length > 0, name + ':' + record.operation); return [record.operation, execution]; }));
    }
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
        const counts = record => {
            const values = new Map();
            for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; values.set(key, (values.get(key) || 0) + fn.count); }
            return values;
        };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name);
            const baseline = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(baseline.has(key) && count <= baseline.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}
for (const [name, prior] of Object.entries(predecessor.inherited)) {
    const previous = ['parent-before', 'parent-old'].includes(name) ? predecessor.inherited['parent-ON'] : prior;
    const portable = name === 'parent-OFF' || name === 'parent-components-only';
    const value = inherited[name] = checked(name, name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, previous);
}
for (const name of ['ON', 'getter']) {
    const value = inherited['scheduler-' + name] = checked('scheduler-' + name); compare('scheduler-' + name, value, predecessor.direct[name]);
}
assert.equal(Object.keys(inherited).length, 105);
const scheduler = inherited['native-scheduler'];
for (const field of ['native', 'trace', 'priorities', 'perBandSnapshot', 'dynamicUpdate', 'mutation', 'live', 'bulk', 'exception', 'getterException', 'gcCycle', 'repeatForever', 'collisionTrace', 'corpus', 'nativeObject', 'systemOverride']) assert.deepEqual(scheduler[field], predecessor.inherited['native-scheduler'][field], 'native-scheduler:' + field);
assert.deepEqual(scheduler.entries, { initialized: 2, waiting: 2, due: 3, paused: 2, removed: 2 });
const componentTimers = inherited['component-timers'];
assert.deepEqual(componentTimers.counters, { disable: 0, enable: 0, changedKey: 0, userHooks: 10, replacementDisable: 0, replacementEnable: 0, assignedHook: 0, getterHook: 0 });
for (const [field, expected] of Object.entries(predecessor.inherited['component-timers'])) if (!['counters', 'player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(componentTimers[field], expected, 'component-timers:' + field);
const systems = inherited['native-systems'];
assert.deepEqual(systems.entries, { noops: 0, subscribed: 6, removed: 0 });
for (const [field, expected] of Object.entries(predecessor.inherited['native-systems'])) if (!['entries', 'player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(systems[field], expected, 'native-systems:' + field);
const execution = inherited['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const sample of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []);
}
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]);
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], predecessor.cameras[name][field], name + ':' + field);
}
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'system-runtime-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['SYSTEM_RUNTIME_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'system-runtime-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const combined = fs.readFileSync(path.join(directory, 'system-runtime-regressions.log'), 'utf8');
assert.doesNotMatch(combined, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
const completedProfiles = [...combined.matchAll(/^SYSTEM_RUNTIME_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]);
assert.deepEqual(completedProfiles.slice().sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_systems.cpp', 'native/cocos/bindings/manual/jsb_systems.h'];
const thinFiles = ['cocos/core/scheduler.jsb.ts', 'cocos/game/director.jsb.ts', 'cocos/core/scheduler.legacy.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cppFiles.slice().sort());
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'cc.config.json', 'exports', 'pal', 'cocos/core/scheduler.ts', 'cocos/core/system.ts'), '');
const changedTS = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal').split(/\r?\n/)].filter(Boolean));
assert.deepEqual([...changedTS].sort(), thinFiles.slice().sort());
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let shell = normalize(fs.readFileSync(file, 'utf8'));
    if (file.endsWith('/scheduler.jsb.ts')) shell = shell.replace('            system: { type: System, prototype: System.prototype, descriptors: Object.getOwnPropertyDescriptors(System.prototype),\n                statics: Object.getOwnPropertyDescriptors(System) },\n', '');
    else if (file.endsWith('/director.jsb.ts')) shell = shell.replace('let nativeTickFallback: typeof Director.prototype.tick | undefined;\n', '').replace('    nativeTickFallback = tick;\n', '').replace('        tick: nativeTickFallback,\n', '');
    else {
        const marker = '\n\n// Native-only fallback module: hand over the existing lexical generator.';
        assert.ok(shell.includes(marker)); shell = shell.slice(0, shell.indexOf(marker)).replace("import { EDITOR } from 'internal:constants';\n", '');
        assert.equal(shell, normalize(fs.readFileSync('cocos/core/scheduler.ts', 'utf8')), 'unchanged legacy algorithm');
    }
    assert.equal(shell, normalize(git('show', parent + ':' + file)), file);
}
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && !thinFiles.includes(file)) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; private Scheduler binding migration only', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [...cppFiles, ...thinFiles, 'native/.clang-format', probeFile, ...['system-runtime-fixture.js', 'run-system-runtime.cjs', 'run-system-runtime-regressions.cjs', 'verify-system-runtime.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 61, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    schedulerTargetIdentityNativeGate: true, idGeneratorMethodNativeGate: true, systemDefaultMethodsNativeGate: true, systemSortNativeGate: true,
    systemCallbackDispatchNativeGate: true, directorExplicitTickNativeGate: true, selectedScopesEngineJSZeroGate: true,
    actualGlobalsAndMethodOverridesGate: true, rawCallbackErrorGate: true, rawSystemGetterErrorGate: true, prototypeGetterGate: true, releasedObjectsCollectedGate: true,
    fullSchedulerNativeGate: false, schedulerDiagnosticNativeGate: false, schedulerNativeStateOwnershipGate: false,
    fullSystemNativeGate: false, systemConstructorNativeGate: false, fullIDGeneratorNativeGate: false,
    fullSceneTransitionEngineJSZeroGate: false, fullSceneCleanupGate: false, nativeReleaseManagerOwnershipGate: false, fullURLPipelineNativeGate: false,
    allInternalBindingsHiddenGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true,
    noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Native-only legacy Scheduler hands the existing lexical generator and method descriptors to the existing shell initializer, without adding exports. schedulerRuntime adds System descriptors; directorScheduler adds captured tick identity. No new script entry',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    testSourceHashes: testSources, direct, calibration, inherited, reducedExecution, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['27 normal/getter scopes in two VMs execute no non-main script. Previous player/current bundle calibrates 27 scopes; current player/previous bundle calibrates 25; OFF/component-only cover 21',
        'Scheduler.enableForTarget uses the original lexical IDGenerator. No replacement counter, seed change, eager ID read or public generator export. Removing only the Native metadata footer and EDITOR import yields the unchanged shared Scheduler source',
        'Existing IDGenerator.getNewId preserves arbitrary BigInt increment, numeric coercion, prefix/addition order, actual toString, partial state and raw setter errors. Editor routes to the original method and remains unsigned',
        'System id/priority accessors, empty methods and sort are native. Sort preserves separate _priority and public priority reads, repeated coercion, string/BigInt ordering and unordered values. Public System/IDGenerator constructors are still TS',
        'System callbacks use the existing native event scope, current method/Reflect.apply and raw error values. Previous native getter bridge loses the thrown Symbol; new normal/getter scopes preserve it, with old-player/old-bundle calibration',
        'Explicit singleton Director.tick is native and owns its error scope. Borrowed receivers use the captured original method and its actual .call, including raw results. Other Director APIs and System registration wrappers remain unsigned',
        '105 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, type checking, 15 suites/115 Jest tests, unchanged HTML5 hash and three-file Cocos Native format checks are included',
        'No-VM core logs are inherited, not rerun. Historical 0xC0000008 startup risk, CPU/allocation/GC performance, Editor, non-JIT, other platforms/backends and physical touch remain unsigned',
        'Scheduler diagnostics/state ownership, full scene/component cleanup, asset authority, URL pipeline, internal binding hiding, whole-frame signoff and default Director promotion remain unsigned'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SYSTEM_RUNTIME_VERIFIED', output);
