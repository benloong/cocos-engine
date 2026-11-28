'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'c3cd54b608', predecessorFile = 'docs/acceptance/native-2d-20261128/native-scheduler-constructor.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'scheduler-api-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'scheduler-api-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'scheduler-constructor-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'scheduler-api-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'scheduler-constructor-data/src/cocos-js/cc.js'));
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
    assert.equal(value.fixture, testSources['native/tests/2d-poc/scheduler-api-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-scheduler-api.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, behavior: true }); assert.equal(sample.collected, true);
        assert.equal(sample.observations.length, portable ? 26 : 30);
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
    const value = inherited['constructors-' + name] = checked('constructors-' + name); compare('constructors-' + name, value, predecessor.direct[name]);
}
assert.equal(Object.keys(inherited).length, 103);
const scheduler = inherited['native-scheduler'];
for (const field of ['native', 'trace', 'priorities', 'perBandSnapshot', 'dynamicUpdate', 'mutation', 'live', 'bulk', 'exception', 'getterException', 'gcCycle', 'repeatForever', 'collisionTrace', 'corpus', 'nativeObject', 'systemOverride']) assert.deepEqual(scheduler[field], predecessor.inherited['native-scheduler'][field], 'native-scheduler:' + field);
assert.deepEqual(scheduler.entries, { initialized: 2, waiting: 2, due: 3, paused: 2, removed: 2 });
const componentTimers = inherited['component-timers'];
assert.deepEqual(componentTimers.counters, { disable: 0, enable: 0, changedKey: 0, userHooks: 10, replacementDisable: 0, replacementEnable: 0, assignedHook: 0, getterHook: 0 });
for (const [field, expected] of Object.entries(predecessor.inherited['component-timers'])) if (!['counters', 'player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(componentTimers[field], expected, 'component-timers:' + field);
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'scheduler-api-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['SCHEDULER_API_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'scheduler-api-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const attemptLog = path.join(directory, 'scheduler-api-regressions-attempt.log'), tailLog = path.join(directory, 'scheduler-api-regressions-tail.log');
const attempt = fs.readFileSync(attemptLog, 'utf8'), tail = fs.readFileSync(tailLog, 'utf8'), combined = fs.readFileSync(path.join(directory, 'scheduler-api-regressions.log'), 'utf8');
const resumeMarker = 'SCHEDULER_API_REGRESSION component-timers'; assert.ok(attempt.indexOf(resumeMarker) > 0);
assert.match(attempt, /AssertionError \[ERR_ASSERTION\]: component-timers/); assert.ok(tail.startsWith(resumeMarker));
const failedPlayerLog = [...attempt.matchAll(/^Raw trace: ([^\r\n]+)/gm)].at(-1)[1];
const failure = /NATIVE_COMPONENT_TIMERS_FAILED[^\r\n]*/.exec(fs.readFileSync(failedPlayerLog, 'utf8'))?.[0];
assert.ok(failure?.includes('extra lifecycle bridge entries')); assert.ok(failure.includes('"userHooks":10'));
assert.equal(combined, attempt.slice(0, attempt.indexOf(resumeMarker)) + tail); assert.doesNotMatch(combined, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
const completedProfiles = [...combined.matchAll(/^SCHEDULER_API_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]);
assert.deepEqual(completedProfiles.slice().sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const regressionResume = { from: 'component-timers', attempt: hash(attemptLog), tail: hash(tailLog), combined: logs.regressions,
    failedPlayerLog: { path: path.relative(process.cwd(), failedPlayerLog).replaceAll('\\', '/'), sha256: hash(failedPlayerLog), failure },
    reason: 'Only the stale API-counter assertion changed: two lifecycle hooks call public native query/ensure/controller methods. All 101 successful prefix profiles reused; affected timers, widgets, cameras and Release rollback rerun serially' };
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_scheduler.cpp', 'native/cocos/bindings/manual/jsb_scheduler.h'];
const thinFiles = ['cocos/core/scheduler.jsb.ts', 'cocos/scene-graph/component.jsb.ts'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cppFiles.slice().sort());
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'cc.config.json', 'exports', 'pal', 'cocos/core/scheduler.ts', 'cocos/core/scheduler.legacy.ts', 'cocos/core/system.ts'), '');
const changedTS = new Set([...git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal').split(/\r?\n/)].filter(Boolean));
assert.deepEqual([...changedTS].sort(), thinFiles.slice().sort());
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let shell = normalize(fs.readFileSync(file, 'utf8'));
    if (file.endsWith('/scheduler.jsb.ts')) shell = shell.replace('            api: { assert: assertID, error: errorID, warn: warnID, log: logID, legacy: legacyCC },\n            nativeCallbacks: true,\n', '');
    else shell = shell.replace('    if (jsb.Node._installNativeShell?.length === 5) {\n        jsb.Node._installNativeShell(undefined, { schedulerTracking: {\n            prototype: Scheduler.prototype, descriptors: Object.getOwnPropertyDescriptors(Scheduler.prototype),\n            schedule, scheduleUpdate, tracked, type: Component, nativeTimers, namespace: jsb.Node,\n        } });\n    }\n', '');
    assert.equal(shell, normalize(git('show', parent + ':' + file)), file);
}
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && !thinFiles.includes(file)) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; private Scheduler binding migration only', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [...cppFiles, ...thinFiles, 'native/.clang-format', probeFile, ...['native-scheduler-fixture.js', 'native-component-timers-fixture.js', 'scheduler-api-fixture.js', 'run-scheduler-api.cjs', 'run-scheduler-api-regressions.cjs', 'verify-scheduler-api.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 60, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    schedulerSelectedPublicAPINativeGate: true, schedulerComponentTimerTrackingNativeGate: true, schedulerCallbackDispatchNativeGate: true,
    selectedScopesEngineJSZeroGate: true, actualGlobalsAndMethodOverridesGate: true, rawCallbackErrorGate: true, prototypeGetterGate: true, releasedObjectsCollectedGate: true,
    fullSchedulerNativeGate: false, schedulerDiagnosticNativeGate: false, schedulerNativeStateOwnershipGate: false,
    fullSceneTransitionEngineJSZeroGate: false, fullSceneCleanupGate: false, nativeReleaseManagerOwnershipGate: false, fullURLPipelineNativeGate: false,
    allInternalBindingsHiddenGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true,
    noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing schedulerRuntime adds API identities and callback selection. Existing shell initialization adds schedulerTracking metadata; no new exported type or script entry',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    testSourceHashes: testSources, direct, calibration, inherited, reducedExecution, cameras, rollback, logs, regressionResume, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['30 normal/getter scopes in two VMs execute no non-main script; previous-player/current-bundle and current-player/previous-bundle calibrate all 30 against actual engine script execution',
        'OFF and component-only compare 26 applicable scopes. Native-runtime-specific String/Boolean/repeat/Reflect.apply contracts are not imposed on the legacy TS Scheduler',
        'C++ preserves scheduler overloads, target keys, actual globals/getters, live resume traversal, priorities, timer behavior, raw callback/getter errors and detached callback-cycle GC',
        'Timer callback dispatch uses the existing native event scope and actual Reflect.apply; inherited legacy callback wrappers remain available to old bundles. Public update republishes its canonical identity for SystemScheduler',
        'Diagnostic formatter/logger calls retain actual TS implementations; static enableForTarget still owns a lexical IDGenerator. Controller/callback VM views and full Scheduler state ownership are not signed',
        'API counters now show 2,2,3,2,2 for the native timer samples because public, ensure and controller calls are counted; these are not actual script execution counts or a performance claim',
        '103 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, type checking, 15 suites/115 Jest tests, unchanged HTML5 hash and three-file Cocos Native format checks are included',
        'No-VM core logs are inherited, not rerun. Historical 0xC0000008 startup risk, CPU/allocation/GC performance, Editor, non-JIT, other platforms/backends and physical touch remain unsigned',
        'Whole-frame and default Director promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SCHEDULER_API_VERIFIED', output);
