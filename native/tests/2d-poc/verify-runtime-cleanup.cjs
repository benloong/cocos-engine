'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'f7f181ea94', predecessorFile = 'docs/acceptance/native-2d-20261128/native-scene-release.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'runtime-cleanup-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'runtime-cleanup-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'scene-release-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'runtime-cleanup-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'scene-release-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS);
assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
function checked(name, expected, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) {
        if (field === 'probe') assert.equal(value[field], probe, name);
        else assert.ok(Object.values(testSources).includes(value[field]), name + ':' + field);
        if (expected?.[field]) assert.equal(value[field], expected[field], name);
    }
    return value;
}
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const functions = record => scripts(record).flatMap(script => script.functions);
const residualScopes = ['schedulerActualConstructor', 'spriteRealDestroy'];
const direct = {}, residuals = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), old = name === 'old';
    const value = checked(name, null, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], old ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.fixture, testSources['native/tests/2d-poc/runtime-cleanup-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-runtime-cleanup.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, scheduler: true, ...(!portable && !old && { cleanup: true }), ...(!portable && { purge: true }) });
        assert.equal(sample.observations.length, portable ? 9 : old ? 11 : 23); assert.equal(sample.collected, true); assert.equal(sample.getterNotProbed, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    if (native) for (const record of value.records) {
        if (residualScopes.includes(record.operation)) { assert.ok(scripts(record).length > 0, record.operation); (residuals[name] ||= {})[record.operation] = scripts(record); }
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
    }
}
for (const operation of ['schedulerClear', 'schedulerCold', 'schedulerPublicGet', 'rendererPreDestroy', 'spritePreDestroy', 'spriteBodyError', 'spriteRealPreDestroy', 'spriteCommit', 'purgeNative']) {
    const record = direct.before.records.find(record => record.operation === operation); assert.ok(record, operation);
    calibration[operation] = scripts(record); assert.ok(calibration[operation].length > 0, operation);
}
const inherited = {};
function compare(name, value, previous) {
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        for (const [index, record] of value.records.entries()) {
            assert.equal(record.operation, previous.records[index].operation, name);
            assert.deepEqual(scripts(record), scripts(previous.records[index]), name + ':' + record.operation);
        }
    }
}
for (const [name, prior] of Object.entries(predecessor.inherited)) {
    // The previous player/bundle now refer to phase 56, whose URL dispatch
    // already matches the previous ON profile rather than its phase-55 oracle.
    const previous = ['parent-before', 'parent-old'].includes(name) ? predecessor.inherited['parent-ON'] : prior;
    const portable = name === 'parent-OFF' || name === 'parent-components-only';
    const value = checked(name, previous, name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    inherited[name] = value; compare(name, value, previous);
}
const clearedSceneResiduals = {};
for (const name of ['ON', 'getter']) {
    const value = checked('scene-' + name, predecessor.direct[name]); inherited['scene-' + name] = value;
    assert.deepEqual(value.samples, predecessor.direct[name].samples, name);
    for (const [index, record] of value.records.entries()) {
        const prior = predecessor.direct[name].records[index]; assert.equal(record.operation, prior.operation);
        if (['directorPurge', 'sceneReleaseFlush'].includes(record.operation)) {
            assert.deepEqual(scripts(record), [], name + ':' + record.operation);
            (clearedSceneResiduals[name] ||= {})[record.operation] = scripts(prior); assert.ok(scripts(prior).length > 0);
        } else assert.deepEqual(scripts(record), scripts(prior), name + ':' + record.operation);
    }
}
assert.equal(Object.keys(inherited).length, 99);
const execution = inherited['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const sample of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []);
}
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of inherited['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, predecessor.cameras[name], players[name]);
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'runtime-cleanup-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=2'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['RUNTIME_CLEANUP_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'runtime-cleanup-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_scheduler.cpp'];
const thinFiles = ['cocos/2d/components/sprite.jsb.ts', 'cocos/2d/framework/ui-renderer.jsb.ts', 'cocos/core/scheduler.jsb.ts', 'cocos/game/director.jsb.ts'];
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'cc.config.json', 'pal'), '');
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean), thinFiles);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let shell = normalize(fs.readFileSync(file, 'utf8'));
    const before = normalize(git('show', parent + ':' + file));
    if (file.endsWith('/sprite.jsb.ts')) shell = shell.slice(0, shell.lastIndexOf('\n\nif (jsb.Node._installNativeShell?.length === 5) {')).trimEnd();
    else if (file.endsWith('/ui-renderer.jsb.ts')) shell = shell.replace('            cleanup: { type, parent: Component, detach: detachNativeColor, release: releaseNativeMaterialSlots },\n', '');
    else if (file.endsWith('/scheduler.jsb.ts')) {
        const begin = shell.lastIndexOf('    if (jsb.Node._installNativeShell?.length === 5) {'); assert.ok(begin > 0);
        shell = shell.slice(0, begin) + '}';
    } else {
        const begin = shell.indexOf('    jsb.Node._installNativeShell(undefined, { directorScheduler: {'), end = shell.indexOf('    jsb.Node._installNativeShell(undefined, { assetManagement:', begin);
        assert.ok(begin > 0 && end > begin); shell = shell.slice(0, begin) + shell.slice(end);
    }
    assert.equal(shell, before, file);
}
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && !thinFiles.includes(file)) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; migration stays in private binding services', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [...cppFiles, ...thinFiles, 'native/.clang-format', probeFile, ...['runtime-cleanup-fixture.js', 'run-runtime-cleanup.cjs', 'run-runtime-cleanup-regressions.cjs', 'verify-runtime-cleanup.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 58, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    nativePurgeSchedulerGate: true, currentSchedulerIdentityGate: true, rendererSpritePreDestroyNativeGate: true,
    selectedScopesEngineJSZeroGate: true, finallyRawErrorOrderGate: true, detachedViewsCollectGate: true, releasedObjectsCollectedGate: true,
    fullSchedulerNativeGate: false, schedulerConstructorNativeGate: false, publicNodeDestroyNativeGate: false,
    fullSceneTransitionEngineJSZeroGate: false, fullSceneCleanupGate: false, fullPurgeSchedulerNativeGate: true, nativeReleaseManagerOwnershipGate: false,
    fullURLPipelineNativeGate: false, allInternalBindingsHiddenGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing length-5 setup accepts schedulerRuntime/directorScheduler/spriteCleanup identities and colorOwner.cleanup; direct Scheduler dispatch is binding-private; old bundles keep their property and cleanup adapters',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    testSourceHashes: testSources, direct, residuals, calibration, clearedSceneResiduals, inherited, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['C++ owns current public scheduler identity and its query/set bindings. Canonical ensureNativeScheduler dispatch uses the actual WeakMap and controller constructor; unschedule methods call the existing native scheduler without TS algorithm execution',
        'The private native dispatch registration adds no script export. Replacement releases the old public wrapper; current wrapper remains owned until replacement/VM teardown. Callback/controller maps remain weak and no global per-instance registry is introduced',
        'UIRenderer color detach/base hook/material release and Sprite super/material/finally cleanup run in C++; existing native fill-center kernels are reused. Actual method/getter overrides, raw exceptions, finally replacement errors and detached writable views are covered',
        'Normal/getter each run 23 scopes in two VMs; 21 have no non-main scripts. Scheduler construction and public Node.destroy remain explicit residuals; full Scheduler/Node APIs and other component-specific cleanup remain unsigned',
        'Predecessor SceneRelease purge and mixed Sprite cleanup scopes now contain no non-main scripts. Scene loading/deserialization, window notification and user callback wrapper residuals remain; no full transition claim',
        'OFF/component-only compare nine common scheduler scopes; previous bundle compares eleven, previous player/current metadata compares all 23. Inherited old-player/old-bundle profiles and VM restart remain covered',
        'Release-manager state/bootstrap ownership and URL Task/Pipeline remain unsigned; no new smart pointer, implementation class export, C++ serialization or shared Web change',
        '99 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, type checking, 15 suites/115 Jest tests, identical Web output and two-file Native format checks are included',
        'No-VM logs are inherited, not rerun; previous unexplained 0xC0000008 startup risk remains open. No startup, CPU/allocation/GC performance, non-JIT, Editor, other backend/platform or physical-touch signoff',
        'Whole-frame and default Director promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_RUNTIME_CLEANUP_VERIFIED', output);
