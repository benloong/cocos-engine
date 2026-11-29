'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), stage = path.dirname(directory), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const acceptedFile = 'docs/acceptance/native-2d-20261130/native-frame-runtime-after-source-proxy-checkpoint.json', accepted = read(acceptedFile);
assert.equal(accepted.gates.fullWindowsCohort, true);
const sdk = hash(path.join(directory, 'data/src/cocos-js/cc.js')); assert.equal(sdk, accepted.packaging['builtin-post-draw-data'].sdk);
const fixture = hash(path.join(__dirname, 'prefab-script-construction-fixture.js')), runner = hash(path.join(__dirname, 'run-prefab-script-construction.cjs'));
const evidence = {}, reports = {};
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges[0].count > 0)
    .map(fn => ({ url: script.url, name: fn.functionName, count: fn.ranges[0].count })));
for (const [name, role, count] of [['ON', 'signed-ON', 50], ['components-only', 'signed-components-only', 50], ['OFF', 'signed-OFF', 25], ['release-ON', 'release-ON', 0]]) {
    const file = path.join(directory, name + '.json'), value = read(file);
    assert.equal(value.fixture, fixture); assert.equal(value.runner, runner); assert.equal(value.engineJS, sdk);
    assert.equal(value.player, accepted.playersManifest.players[role].executable); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.records.length, count); assert.equal(value.coverageObserved, name !== 'release-ON');
    if (count) assert.equal(value.records.filter(record => engine(record).length > 0).length, count);
    evidence[name] = { sha256: hash(file), log: value.log, player: value.player, intervals: count, engineIntervals: count };
    reports[name] = value;
}
const current = reports.ON;
assert.deepEqual(current.samples, reports['components-only'].samples); assert.deepEqual(current.samples, reports['release-ON'].samples);
assert.deepEqual(current.samples[0], { ...reports.OFF.samples[0], native: true });
assert.deepEqual(current.samples[0].inventory, [
    { policy: 'SINGLE_INSTANCE', scriptCreateFunction: false }, { policy: 'MULTI_INSTANCE', scriptCreateFunction: true }, { policy: 'AUTO', scriptCreateFunction: true },
]);
const names = record => engine(record).map(fn => fn.name);
const operation = name => current.records.find(record => record.operation === name);
for (const name of ['Component', 'ScriptInstance', 'getClassId', 'assertNativeComponentConstruction']) assert.ok(names(operation('script-new')).includes(name));
for (const name of ['compile', 'compileCreateFunction', '_doInstantiate', '_instantiate']) assert.ok(names(operation('prefab-MULTI_INSTANCE-0')).includes(name));
assert.ok(names(operation('prefab-MULTI_INSTANCE-1')).includes('_doInstantiate')); assert.ok(!names(operation('prefab-MULTI_INSTANCE-1')).includes('compile'));
assert.ok(names(operation('prefab-AUTO-2')).includes('compile')); assert.ok(!names(operation('prefab-AUTO-1')).includes('compile'));
for (const name of ['script-user-constructor-error', 'script-derived-new', 'script-node-clone', 'prefab-create-node', 'prefab-data-getter-error']) assert.ok(operation(name));
const sourceFiles = ['prefab-script-construction-fixture.js', 'run-prefab-script-construction.cjs', 'verify-prefab-script-construction-baseline.cjs'].map(file => 'native/tests/2d-poc/' + file);
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ date: '2026-11-30', status: 'Prefab and ScriptComponent construction failing execution baseline recorded',
    nativeSourceCommit: accepted.nativeSourceCommit, sdk, acceptedWindowsCheckpoint: { file: acceptedFile, sha256: hash(acceptedFile) }, goalComplete: false, allGatesAccepted: false,
    gates: { constructionZeroEngineExecution: false, currentIntervals: 50, currentEngineIntervals: 50, fourConfigurationBehavior: true, wholeFrame: false },
    observations: current.samples[0].observations, inventory: current.samples[0].inventory,
    residual: current.records.slice(0, 25).map(record => ({ operation: record.operation, functions: engine(record) })), evidence,
    sources: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    limitations: ['This verifier records a failing zero-execution gate. Success means the baseline evidence is complete, not that construction is native.',
        'User constructor bodies and callbacks are in main.js and remain observable; engine base constructors, metadata helpers, Prefab wrappers/JIT compiler and generated cached functions are counted.',
        'Private Prefab cache state is inventory only. Each optimization policy starts with a fresh public Prefab; private fields/counters are not reset or required as an API contract.',
        'Unmounted user objects are torn down with the VM; the legacy Component private pre-destroy hook assumes a mounted owner. No GC/lifetime completion claim is made by this fixture.',
        'Windows JIT policy paths are covered. Core object ownership/clone, non-JIT platforms, serialization, state authority and implementation hiding retain separate gates.'] }, null, 2) + '\n');
console.log('PREFAB_SCRIPT_BASELINE_VERIFIED intervals=50 engineIntervals=50 zeroExecutionGate=false');
