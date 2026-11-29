'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('pool-operations-final-api-ON'), before = read('pool-operations-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.player, hash(path.join(directory, 'pool-operations-final-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pool-state-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
for (const field of ['results', 'observations', 'behavior']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
assert.equal(current.samples[0].native, true); assert.equal(before.samples[0].native, false);
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field], field);
assert.equal(current.fixture, hash(path.join(__dirname, 'pool-operations-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-pool-operations.cjs')));
assert.equal(current.records.length, 48); assert.equal(before.records.length, 24);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.ok(engine(record).length, 'TS calibration:' + record.operation);
const intervals = { operations: current.records.length }, evidence = {};
for (const [name, fixture, count] of [
    ['root-state', 'root-pool-state', 26], ['defaults', 'root-factory', 76], ['users', 'root-user-factory', 34],
    ['shrink', 'root-shrink', 8], ['lifecycle', 'pool-lifecycle', 20], ['mutation', 'root-factory-mutation', 78], ['detach', 'root-detach', 26],
    ['initialization', 'root-initialization', 62], ['initialization-getter', 'root-initialization', 62],
]) {
    const file = 'pool-operations-final-' + name + '-ON', value = read(file);
    assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')));
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    intervals[name] = count;
}
const maintenance = read('pool-operations-final-maintenance-ON'); assert.equal(maintenance.player, current.player);
assert.equal(maintenance.samples.length, 2); assert.deepEqual(maintenance.samples[0], maintenance.samples[1]);
assert.deepEqual(maintenance.samples[0].cases, read('root-factory-mutation-maintenance-ON').samples[0].cases);
const camera = read('pool-operations-final-camera-ON'), oldCamera = read('root-pool-state-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('pool-operations-final-lighting-ON'), oldLighting = read('root-pool-state-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const stack = read('pool-operations-stack');
assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256);
assert.ok(stack.frames.poolOperations.bytes < 16384); assert.ok(stack.frames.rootInitialization.bytes < 16384);
const formatFile = path.join(directory, 'pool-operations-format.log'), format = fs.readFileSync(formatFile, 'utf8');
for (const marker of ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1']) assert.ok(format.includes(marker));
const initialStackFile = path.join(directory, 'pool-operations-stack-initial.log'), initialStack = fs.readFileSync(initialStackFile, 'utf8');
assert.ok(initialStack.includes('"current":26472') && initialStack.includes('dispatcher stayed within baseline ABI bookkeeping'), 'retain failed stack gate');
const names = ['pool-operations-final-api-ON', 'pool-operations-before', ...Object.keys(intervals).filter(name => name !== 'operations').map(name => 'pool-operations-final-' + name + '-ON'), 'pool-operations-final-maintenance-ON', 'pool-operations-final-camera-ON', 'pool-operations-final-lighting-ON', 'pool-operations-stack'];
for (const name of names) evidence[name] = { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) };
const parent = 'docs/acceptance/native-2d-20261129/native-root-pool-state-checkpoint.json';
const files = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/tests/2d-poc/pool-operations-fixture.js', 'native/tests/2d-poc/run-pool-operations.cjs', 'native/tests/2d-poc/verify-pool-operations-checkpoint.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/.clang-format'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Generic Pool operations checkpoint; full phase and full-frame goal remain unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'C++ adapts existing public Pool.alloc/free/freeArray only when their SDK methods are unchanged. Live storage/endpoint reads, factory receiver, refill mutation/reentry, BigInt coercion, dynamic push.apply and partial exceptions match the original TS behavior. User method accessors are not probed during registration.',
    storageScope: 'Public generic Pool instances still use their existing VM storage and constructor; this change moves operation algorithms, and does not claim a new native object model for this utility class. Root native object pools remain separate C++ owned storage.',
    observations: current.samples[0].observations, behavior: current.samples[0].results, intervals, engineScriptIntervals: 0,
    stack: { baseline: stack.frames.baseline.bytes, current: stack.frames.current.bytes, poolOperations: stack.frames.poolOperations.bytes, rootInitialization: stack.frames.rootInitialization.bytes },
    stackRecovery: { initial: 26472, limit: stack.frames.baseline.bytes + 256, failureArtifact: 'pool-operations-stack-initial.log', sha256: hash(initialStackFile), fix: 'Extract existing Root constructor/initialize branches into an internal C++ handler; retain the original gate' },
    format: { artifact: 'pool-operations-format.log', sha256: hash(formatFile), cppFiles: 1 },
    maintenancePassed: true, cameraPixelParity: true, lightingPixelParity: true, userFactoryCycleCollected: true,
    noNewScriptExports: true, webChanged: false, jsbChanged: false, newSmartPointers: false,
    evidence, diagnosticOnly: true, performanceComparable: false,
    pending: ['Generic Pool constructor, direct public tryShrink and deprecated destructor diagnostics', 'DEBUG and other SDK warning formats and full invalid-input contracts', 'Mixed native/script allocation and complete VM destruction reentry', 'Current-source full Windows configurations and release-switch gates', 'Remaining Root services, runtime authority, private exports and full-frame default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('POOL_OPERATIONS_CHECKPOINT_OK intervals=' + Object.values(intervals).reduce((a, b) => a + b, 0) + ' allGatesAccepted=false');
