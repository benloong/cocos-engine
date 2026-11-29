'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('pool-shrink-final-ON'), before = read('pool-shrink-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.player, hash(path.join(directory, 'pool-shrink-final-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'pool-operations-final-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
for (const field of ['results', 'observations', 'behavior']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
for (const field of ['native', 'managerNative']) { assert.equal(current.samples[0][field], true); assert.equal(before.samples[0][field], false); }
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field], field);
assert.equal(current.fixture, hash(path.join(__dirname, 'pool-shrink-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-pool-shrink.cjs')));
assert.equal(current.records.length, 50); assert.equal(before.records.length, 25);
assert.equal(current.maintenance.length, 4); assert.equal(before.maintenance.length, 2);
for (const record of [...current.records, ...current.maintenance]) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.equal(engine(record).length > 0, record.operation !== 'destroy-explicit-falsy', 'calibration:' + record.operation);
const intervals = { shrinkAndDestroy: current.records.length }, evidence = {};
for (const [name, fixture, count] of [
    ['operations', 'pool-operations', 48], ['root-state', 'root-pool-state', 26], ['defaults', 'root-factory', 76], ['users', 'root-user-factory', 34],
    ['shrink', 'root-shrink', 8], ['lifecycle', 'pool-lifecycle', 20], ['mutation', 'root-factory-mutation', 78], ['detach', 'root-detach', 26],
    ['initialization', 'root-initialization', 62], ['initialization-getter', 'root-initialization', 62],
]) {
    const value = read('pool-shrink-final-' + name + '-ON');
    assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')));
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    intervals[name] = count;
}
const maintenance = read('pool-shrink-final-maintenance-ON'); assert.equal(maintenance.player, current.player);
assert.equal(maintenance.samples.length, 2); assert.deepEqual(maintenance.samples[0], maintenance.samples[1]);
assert.deepEqual(maintenance.samples[0].cases, read('pool-operations-final-maintenance-ON').samples[0].cases);
const camera = read('pool-shrink-final-camera-ON'), oldCamera = read('pool-operations-final-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('pool-shrink-final-lighting-ON'), oldLighting = read('pool-operations-final-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const stack = read('pool-shrink-final-stack');
assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256);
for (const name of ['poolShrink', 'poolDestroy', 'releaseWarning', 'frameMaintenance']) assert.ok(stack.frames[name].bytes < 16384, name);
const formatFile = path.join(directory, 'pool-shrink-final-format.log'), format = fs.readFileSync(formatFile, 'utf8');
for (const marker of ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3']) assert.ok(format.includes(marker));
const names = ['pool-shrink-final-ON', 'pool-shrink-before', ...Object.keys(intervals).filter(name => name !== 'shrinkAndDestroy').map(name => 'pool-shrink-final-' + name + '-ON'), 'pool-shrink-final-maintenance-ON', 'pool-shrink-final-camera-ON', 'pool-shrink-final-lighting-ON', 'pool-shrink-final-stack'];
for (const name of names) evidence[name] = { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) };
const parent = 'docs/acceptance/native-2d-20261129/native-pool-operations-checkpoint.json';
const files = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h', 'native/cocos/bindings/manual/jsb_frame_maintenance.cpp', 'native/tests/2d-poc/pool-shrink-fixture.js', 'native/tests/2d-poc/run-pool-shrink.cjs', 'native/tests/2d-poc/verify-pool-shrink-checkpoint.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/.clang-format'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Public Pool shrink/destruction and maintenance adapter checkpoint; full goal remains unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'C++ public Pool.tryShrink preserves live getter/coercion/rounding/destructor order. Explicit Pool.destroy callbacks use native Release warnings and unbound destructors. Known SDK maintenance adapter arrows use the existing C++ event scope; default identities are updated so ordinary frames remain direct C++ calls.',
    behavior: current.samples[0].results, observations: current.samples[0].observations, intervals, engineScriptIntervals: 0,
    nativeMaintenanceIntervals: current.maintenance.length, defaultFrameFFIReentry: 0,
    warningScope: 'Release SDK warning 1300/14100 text only; DEBUG and other SDK formatting remain separate gates',
    storageScope: 'Public generic Pool retains its current VM storage and TS constructor; this checkpoint does not claim those have become native objects.',
    stack: Object.fromEntries(['baseline', 'current', 'poolShrink', 'poolDestroy', 'releaseWarning', 'frameMaintenance'].map(name => [name, stack.frames[name].bytes])),
    format: { artifact: 'pool-shrink-final-format.log', sha256: hash(formatFile), cppFiles: 3 },
    discardedOverlap: 'The first final maintenance report overlapped staging/execution of the new baseline fixture. Both reports are retained as *-unaccepted-overlap.json; after all live handles were confirmed terminal, only the baseline and maintenance cases were rerun serially. GPU reports used here are from the separate confirmed-serial group.',
    cameraPixelParity: true, lightingPixelParity: true, userFactoryCycleCollected: true, maintenancePassed: true,
    noNewScriptExports: true, webChanged: false, jsbChanged: false, newSmartPointers: false,
    evidence, diagnosticOnly: true, performanceComparable: false,
    pending: ['Generic Pool constructor and remaining utility object/storage authority', 'DEBUG/other SDK diagnostics and complete invalid-input contracts', 'Mixed native/script allocation and complete VM destruction reentry', 'Current-source full Windows configurations and release-switch gates', 'Remaining Root services, runtime authority, private exports and full-frame default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('POOL_SHRINK_CHECKPOINT_OK intervals=' + Object.values(intervals).reduce((a, b) => a + b, 0) + ' maintenance=' + current.maintenance.length + ' allGatesAccepted=false');
