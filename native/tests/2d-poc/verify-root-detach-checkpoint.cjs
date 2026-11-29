'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('root-detach-ON'), before = read('root-detach-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.player, hash(path.join(directory, 'root-detach-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
for (const field of ['results', 'observations', 'behavior']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field], field);
assert.equal(current.fixture, hash(path.join(__dirname, 'root-detach-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-detach.cjs')));
assert.equal(current.records.length, 26); assert.equal(before.records.length, 13);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.ok(engine(record).length, 'original TS calibration:' + record.operation);
const evidence = {}, intervals = { detach: current.records.length };
for (const [name, count] of [['defaults', 76], ['users', 34], ['shrink', 8], ['lifecycle', 20], ['mutation', 78]]) {
    const value = read('root-detach-' + name + '-ON');
    assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    intervals[name] = count;
}
const camera = read('root-detach-camera-ON'), oldCamera = read('root-factory-mutation-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('root-detach-lighting-ON'), oldLighting = read('root-factory-mutation-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const negativeFile = path.join(directory, 'root-detach-negative.log'), negative = fs.readFileSync(negativeFile, 'utf8');
assert.ok(negative.includes('destroyLight unexpectedly read constructor') && negative.includes('AssertionError'), 'previous Native regression must be detected');
const formatFile = path.join(directory, 'root-detach-format.log'), format = fs.readFileSync(formatFile, 'utf8');
for (const marker of ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1']) assert.ok(format.includes(marker));
const names = ['root-detach-ON', 'root-detach-before', ...['defaults', 'users', 'shrink', 'lifecycle', 'mutation', 'camera', 'lighting'].map(name => 'root-detach-' + name + '-ON')];
for (const name of names) evidence[name] = { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) };
const parent = 'docs/acceptance/native-2d-20261129/native-root-pool-rollback-checkpoint.json';
const files = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/tests/2d-poc/root-detach-fixture.js', 'native/tests/2d-poc/run-root-detach.cjs', 'native/tests/2d-poc/verify-root-detach-checkpoint.cjs', 'native/.clang-format'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Root detach semantics checkpoint; full phase and full-frame goal remain unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'C++ Root.destroyLight skips constructor and pool lookup, including unpooled native lights. Model/light removal rereads the actual scene after the type dispatch, preserving getter order, receiver and raw exceptions.',
    observations: current.samples[0].observations, behavior: current.samples[0].results, intervals, engineScriptIntervals: 0,
    negativeCalibration: { artifact: 'root-detach-negative.log', sha256: hash(negativeFile), player: hash(path.join(directory, 'root-factory-mutation-signed-ON/native-2d-m6-gpu.exe')), failure: 'destroyLight unexpectedly read constructor' },
    format: { artifact: 'root-detach-format.log', sha256: hash(formatFile), cppFiles: 1 },
    fixtureScope: 'Temporary Root light initialization is overridden; actual initialization and lighting pixels are separately covered by the default factory and GPU fixtures.',
    cameraPixelParity: true, lightingPixelParity: true, userFactoryCycleCollected: true, noNewScriptExports: true, webChanged: false, jsbChanged: false, newSmartPointers: false,
    evidence, diagnosticOnly: true, performanceComparable: false,
    pending: ['Root initialization still allocates VM fallback maps; remove them after remaining return/warning contracts are native', 'Invalid factories, mixed allocation and complete VM destruction reentry', 'Other generic pool operations and deprecated diagnostics', 'Current-source full Windows configurations and release-switch gates after this native change', 'Remaining runtime authority, private exports and full-frame default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_DETACH_CHECKPOINT_OK intervals=' + Object.values(intervals).reduce((a, b) => a + b, 0) + ' allGatesAccepted=false');
