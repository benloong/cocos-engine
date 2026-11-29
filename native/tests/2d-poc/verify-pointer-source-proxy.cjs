'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), stage = path.dirname(directory), failed = path.join(stage, 'frame-runtime-cohort-after-graphics');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sdk = hash(path.join(directory, 'data/src/cocos-js/cc.js'));
const parentFile = 'docs/acceptance/native-2d-20261130/native-graphics-public-api-checkpoint.json', parent = read(parentFile); assert.equal(sdk, parent.sdk);
const players = {}, evidence = {};
for (const [role, component, director] of [['signed-ON', 'ON', 'ON'], ['signed-OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF'],
    ['release-ON', 'ON', 'ON'], ['release-OFF', 'OFF', 'OFF'], ['release-ON-return', 'ON', 'ON']]) {
    const folder = path.join(directory, role), cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, new RegExp('CC_NATIVE_COMPONENT_API:BOOL=' + component)); assert.match(cache, new RegExp('CC_NATIVE_DIRECTOR:BOOL=' + director));
    assert.match(cache, /CMAKE_BUILD_TYPE:STRING=Release/);
    assert.equal(/CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/.test(cache), !role.startsWith('release-'));
    players[role] = { executable: hash(path.join(folder, 'native-2d-m6-gpu.exe')), cache: hash(path.join(folder, 'CMakeCache.txt')), build: hash(path.join(folder, 'build.log')) };
}
function report(name, player, expectedSDK = sdk) {
    const file = path.join(directory, name + '.json'), value = read(file); assert.equal(value.player, player); assert.equal(value.engineJS, expectedSDK);
    if (value.logFile) assert.equal(value.log, hash(value.logFile)); evidence[name] = hash(file); return value;
}
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges[0].count > 0));
const vector = report('vector-ON', players['signed-ON'].executable), fixture = hash(path.join(__dirname, 'pointer-source-vector-fixture.js')), runner = hash(path.join(__dirname, 'run-pointer-source-vector.cjs'));
assert.equal(vector.records.length, 28); assert.ok(vector.records.every(record => engine(record).length === 0));
const shared = sample => ({ ...sample, native: true, metadata: false, observations: sample.observations.filter(name => !name.startsWith('unknown-proxy-')), results: sample.results.filter(row => row.name !== 'unknown-proxy') });
for (const [name, role, count] of [['vector-components-only', 'components-only', 24], ['vector-OFF', 'signed-OFF', 12]]) {
    const value = report(name, players[role].executable); assert.equal(value.fixture, fixture); assert.equal(value.runner, runner);
    assert.equal(value.records.length, count); assert.deepEqual(shared(value.samples[0]), shared(vector.samples[0])); assert.equal(value.samples[0].metadata, false);
}
assert.equal(vector.fixture, fixture); assert.equal(vector.runner, runner);
for (const name of ['parent-0', 'parent-1', 'frozen-0', 'frozen-1', 'parent-error-0', 'parent-error-1', 'inherited-proxy-trap-0', 'inherited-proxy-trap-1', 'unknown-proxy-0', 'unknown-proxy-1']) assert.ok(vector.samples[0].observations.includes(name));
for (const role of ['release-ON', 'release-OFF', 'release-ON-return']) {
    const value = report('vector-' + role, players[role].executable); assert.equal(value.fixture, fixture); assert.equal(value.runner, runner);
    assert.equal(value.coverageObserved, false); assert.deepEqual(value.records, []);
    assert.deepEqual(value.samples, role === 'release-OFF' ? report('vector-OFF', players['signed-OFF'].executable).samples : vector.samples);
}
const baseline = path.join(stage, 'frame-runtime-cohort-after-renderer'), oldSDK = hash(path.join(baseline, 'builtin-post-draw-data/src/cocos-js/cc.js'));
function shape(records) { return records.map(row => ({ operation: row.operation, scripts: row.scripts.map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName, counts: fn.ranges.map(range => range.count) })) })) })); }
for (const [name, previous, expectedSDK] of [['source-ON', 'pointer-source', sdk], ['source-touch', 'touch-source', sdk], ['source-compat', 'pointer-source', oldSDK]]) {
    const value = report(name, players['signed-ON'].executable, expectedSDK), prior = read(path.join(baseline, 'frame-runtime-' + previous + '.json'));
    assert.equal(value.fixture, hash(path.join(__dirname, 'pointer-source-fixture.js'))); assert.deepEqual(value.samples, prior.samples); assert.deepEqual(shape(value.records), shape(prior.records));
}
const rawVector = report('vector-old-SDK', players['signed-ON'].executable, oldSDK); assert.deepEqual(rawVector.samples, vector.samples);
for (const [name, count] of [['vec2', 140], ['public-ON', 170]]) {
    const value = report(name, players['signed-ON'].executable); assert.equal(value.records.length, count); assert.ok(value.records.every(record => engine(record).length === 0));
}
const failure = read(path.join(failed, 'failure.json')); assert.equal(failure.completed, 43); assert.equal(failure.failedTask, 'pointer-source');
const failedLog = path.join(failed, 'regressions.log'); assert.match(fs.readFileSync(failedLog, 'utf8'), /source pump failed: opaqueState/);
const rawFailure = path.resolve(failure.rawLog); assert.match(fs.readFileSync(rawFailure, 'utf8'), /TypeError: null is not a constructor/);
for (const name of ['pointer-source-old-newSDK', 'pointer-source-current-oldSDK']) {
    const file = path.join(failed, name + '.json'), value = read(file); assert.equal(value.samples[0].cases.opaqueState, true); evidence[name] = hash(file);
}
for (const [name, pattern] of [['format.log', /clang-format version 12\.0\.1[\s\S]*NativePointerSourceMethods.cpp: PASS/], ['jest.log', /Tests: +40 passed, 40 total/]]) {
    const file = path.join(directory, name); assert.match(fs.readFileSync(file, 'utf8'), pattern); evidence[name] = hash(file);
}
const stack = read(path.join(directory, 'stack.json')); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 72); evidence.stack = hash(path.join(directory, 'stack.json'));
const sources = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h', 'native/cocos/bindings/manual/NativePointerSourceMethods.cpp',
    ...['pointer-source-vector-fixture.js', 'run-pointer-source-vector.cjs', 'verify-pointer-source-proxy.cjs'].map(name => 'native/tests/2d-poc/' + name)];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-30', status: 'Pointer source Vec2 proxy parent regression fixed and verified', parent: '15b1511f16', goalComplete: false, allGatesAccepted: false,
    sdk, inheritedWeb: parent.web, inheritedGraphicsCheckpoint: hash(parentFile), players, evidence,
    failedCohort: { source: failure.nativeSourceCommit, completed: 43, task: failure.failedTask, report: hash(path.join(failed, 'failure.json')), transcript: hash(failedLog), rawLog: hash(rawFailure) },
    gates: { sourceVectorIntervals: 28, engineExecution: 0, additionalVec2AndSelectedAPIIntervals: 310, sourceBehaviorAndAPICountsUnchanged: true, ordinaryReleaseRollback: true,
        format: '12.0.1', fullWindowsCohort: false, fullFrame: false }, sources: Object.fromEntries(sources.map(file => [file, hash(file)])),
    limitations: ['Failed Windows cohort remains preserved. All 177 configurations and current-source core tests must be rerun before promoting the Windows checkpoint.',
        'The two source profiles retain their existing intentional user work and error-reporting intervals, with exact prior behavior/API counts and executed-function shape.',
        'Unknown constructor proxies invoke their actual construct trap. Existing raw-class SDK compatibility is behavioral; no blanket zero-execution claim for legacy constructors.',
        'No JSB/Web product code or serialization logic changed. Internal native helper is not a script export. Broader API, state authority, implementation hiding and platform gates remain open.'] }, null, 2) + '\n');
console.log('POINTER_SOURCE_PROXY_CHECKPOINT_VERIFIED vector=28 regression=310 sourceCountsUnchanged=true');
