'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'e51dd41942', predecessorFile = 'docs/acceptance/native-2d-20261128/native-release-runtime.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'scene-release-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'scene-release-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'release-runtime-signed-ON/native-2d-m6-gpu.exe'));
const engineJS = hash(path.join(directory, 'scene-release-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'release-runtime-data/src/cocos-js/cc.js'));
const legacyEngineJS = hash(path.join(directory, 'object-commit-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.equal(legacyEngineJS, predecessor.oldEngineJS);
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
const residualScopes = ['directorTransition', 'directorOwnershipError', 'directorPurge', 'sceneReleaseFlush'];
const direct = {}, residuals = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'legacy', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), legacy = name === 'legacy';
    const value = checked(name, null, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], legacy ? legacyEngineJS : engineJS); direct[name] = value;
    assert.equal(value.fixture, testSources['native/tests/2d-poc/scene-release-fixture.js']); assert.equal(value.runner, testSources['native/tests/2d-poc/run-scene-release.cjs']);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, { native, traversal: true, transfer: true, ...(!portable && !legacy && { director: true }) });
        assert.equal(sample.observations.length, portable || legacy ? 14 : 20); assert.equal(sample.collected, true); assert.equal(sample.getterNotProbed, true);
    }
    if (native) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    if (native) for (const record of value.records) {
        if (residualScopes.includes(record.operation)) { assert.ok(scripts(record).length > 0, record.operation); (residuals[name] ||= {})[record.operation] = scripts(record); }
        else assert.deepEqual(scripts(record), [], name + ':' + record.operation);
        if (record.operation === 'directorTransition') assert.ok(functions(record).every(fn => !['_autoRelease', 'visitNode', 'visitComponent', 'visitAsset', '_addPersistNodeRef', '_removePersistNodeRef'].includes(fn.name)));
    }
}
for (const operation of ['persistCollect', 'persistRemove', 'sceneAutoRelease', 'sceneSameUUID', 'sceneDefaultSettings', 'directorPersistAdd', 'directorPersistRemove', 'managerReleaseAll']) {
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
for (const name of ['ON', 'getter']) {
    const value = checked('release-' + name, predecessor.direct[name]); inherited['release-' + name] = value; compare('release-' + name, value, predecessor.direct[name]);
}
assert.equal(Object.keys(inherited).length, 97);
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'scene-release-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['SCENE_RELEASE_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'scene-release-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const cppFiles = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h', 'native/cocos/bindings/manual/jsb_scene_manual.cpp'];
const thinFile = 'cocos/game/director.jsb.ts';
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'cc.config.json', 'pal'), '');
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean), [thinFile]);
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();
let shell = normalize(fs.readFileSync(thinFile, 'utf8'));
for (const added of ["import { loader } from '../asset/asset-manager/deprecated';\n", '        instanceDescriptors: Object.getOwnPropertyDescriptors(releaseManager),\n', '        loader,\n']) { assert.ok(shell.includes(added)); shell = shell.replace(added, ''); }
assert.equal(shell, normalize(git('show', parent + ':' + thinFile)));
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (!cppFiles.includes(file) && file !== thinFile) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', ...cppFiles).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'Core unchanged; migration stays in private binding services', logs: predecessor.inheritedCoreChecks.logs };
for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles = [...cppFiles, thinFile, 'native/.clang-format', probeFile, ...['scene-release-fixture.js', 'run-scene-release.cjs', 'run-scene-release-regressions.cjs', 'verify-scene-release.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', phase: 57, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    persistTraversalNativeGate: true, sceneReferenceTransferNativeGate: true, defaultReleaseSettingsNativeGate: true, releaseAllNativeGate: true,
    nativeDirectorAssetAdapterGate: true, selectedScopesEngineJSZeroGate: true, rawOwnershipErrorGate: true, releasedObjectsCollectedGate: true,
    fullSceneTransitionEngineJSZeroGate: false, fullSceneCleanupGate: false, fullPurgeSchedulerNativeGate: false, nativeReleaseManagerOwnershipGate: false,
    fullURLPipelineNativeGate: false, allInternalBindingsHiddenGate: false, vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing assetManagement packet adds instance descriptors and the existing loader identity; native Director asset operations bypass the TS adapter when metadata is present; bundles without metadata retain their adapter and older instance packets retain their compatibility wrapper',
    players, previousPlayer, engineJS, oldEngineJS, legacyEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    testSourceHashes: testSources, direct, residuals, calibration, inherited, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['Default persist-node field traversal, duplicate reference counting, scene dependency transfer and default loader release-setting wrapper run in C++; live getters, methods, container iteration and errors retain their original order',
        'Native Director asset operations 1/2/3 and release side of 4 run privately in C++. Scene loading/deserialization, purge scheduler side and user callback wrappers remain separate measured residuals',
        'Normal/getter each run 20 selected scopes in two VMs; 16 scopes have no non-main scripts. Transition, ownership-error wrapper, purge scheduler and mixed cleanup retain explicit residuals; no full transition or cleanup claim',
        'OFF/component-only and pre-assetManagement bundle compare the common traversal/transfer/release subset. Previous player runs the current metadata and retains its TS adapter. Current player with previous bundle is also in the inherited regression',
        'Canonical imported base release identity is tagged privately, allowing the default compatibility wrapper to invoke C++ while honoring actual .call overrides. Custom runtime overrides still execute',
        'Node snapshots retain raw native pointers with paired addRef/release and keep wrappers locally across UUID/iterator callbacks; no smart pointers, new exported implementation class, C++ serialization or shared Web change',
        'Release-manager state and bootstrap ownership remain the existing compatibility objects. URL Task/Pipeline, further Scene/Node APIs and component-specific cleanup remain unsigned',
        '97 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, type checking, 15 suites/115 Jest tests, identical Web output and three-file Native format checks are included',
        'No-VM logs are inherited, not rerun; previous unexplained 0xC0000008 startup risk remains open. No startup, CPU/allocation/GC performance, non-JIT, Editor, other backend/platform or physical-touch signoff',
        'Whole-frame and default Director promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_SCENE_RELEASE_VERIFIED', output);
