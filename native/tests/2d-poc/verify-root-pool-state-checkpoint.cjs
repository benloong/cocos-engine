'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('root-pool-state-ON'), before = read('root-pool-state-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.player, hash(path.join(directory, 'root-pool-state-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
assert.equal(current.samples[0].absent, true); assert.equal(before.samples[0].absent, false);
assert.equal(current.samples[0].tableAccesses, 0);
for (const field of ['results', 'observations', 'behavior']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field], field);
assert.equal(current.fixture, hash(path.join(__dirname, 'root-pool-state-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-pool-state.cjs')));
assert.equal(current.records.length, 26); assert.equal(before.records.length, 13);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.ok(engine(record).length, 'original TS calibration:' + record.operation);
const intervals = { state: current.records.length }, evidence = {};
for (const [name, fixture, count] of [
    ['defaults', 'root-factory', 76], ['users', 'root-user-factory', 34], ['shrink', 'root-shrink', 8],
    ['lifecycle', 'pool-lifecycle', 20], ['mutation', 'root-factory-mutation', 78], ['detach', 'root-detach', 26],
    ['initialization', 'root-initialization', 62], ['initialization-getter', 'root-initialization', 62],
]) {
    const file = 'root-pool-state-' + name + '-ON', value = read(file);
    assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')));
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    intervals[name] = count;
}
const camera = read('root-pool-state-camera-ON'), oldCamera = read('root-detach-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('root-pool-state-lighting-ON'), oldLighting = read('root-detach-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const formatFile = path.join(directory, 'root-pool-state-format.log'), format = fs.readFileSync(formatFile, 'utf8');
for (const marker of ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1']) assert.ok(format.includes(marker));
const names = ['root-pool-state-ON', 'root-pool-state-before', ...Object.keys(intervals).filter(name => name !== 'state').map(name => 'root-pool-state-' + name + '-ON'), 'root-pool-state-camera-ON', 'root-pool-state-lighting-ON'];
for (const name of names) evidence[name] = { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) };
const generated = path.join(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindings = fs.readFileSync(generated, 'utf8');
for (const name of ['RootObjectPoolBase', 'createScriptModel', 'createScriptLight', 'aliasScriptModelPool', 'aliasScriptLightPool']) assert.ok(!bindings.includes(name), 'private API exported:' + name);
const parent = 'docs/acceptance/native-2d-20261129/native-root-detach-checkpoint.json';
const files = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/tests/2d-poc/root-pool-state-fixture.js', 'native/tests/2d-poc/run-root-pool-state.cjs', 'native/tests/2d-poc/verify-root-pool-state-checkpoint.cjs', ...['root-factory', 'root-user-factory', 'root-shrink', 'root-factory-mutation'].map(name => 'native/tests/2d-poc/' + name + '-fixture.js'), 'native/.clang-format'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Native Root VM pool table removal checkpoint; full phase and full-frame goal remain unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'Native Root constructors omit _modelPools/_lightPools. Valid native Model/Light creation and return use C++ pools; missing light pools stop before scene access, missing model pools warn then destroy with original getter/conversion/backend failure order. Borrowed ordinary Root constructor receivers retain legacy fields.',
    tablesAbsent: true, poisonedLegacyTableAccesses: 0, behavior: current.samples[0].results, intervals, engineScriptIntervals: 0,
    warningScope: 'Windows Release SDK warning 1300 formatting is adapted in C++; the existing private diagnostic backend preserves disabled output, user overrides and exceptions. DEBUG/other-SDK formatting requires its own support verification.',
    objectContract: 'Native Root destroy/return APIs require the corresponding native Model/Light instance; plain objects and Proxy wrappers are rejected as TypeError. Full invalid-input compatibility remains an explicit gate.',
    format: { artifact: 'root-pool-state-format.log', sha256: hash(formatFile), cppFiles: 1 },
    discardedGPUObservation: 'The first camera/lighting group was started before the initialization getter session was confirmed terminal. Its reports are retained as *-unaccepted-overlap.json and excluded. Both sessions were confirmed terminal before camera/lighting were rerun serially.',
    cameraPixelParity: true, lightingPixelParity: true, userFactoryCycleCollected: true, noNewScriptExports: true, webChanged: false, jsbChanged: false, newSmartPointers: false,
    evidence, diagnosticOnly: true, performanceComparable: false,
    pending: ['DEBUG and other SDK warning formatting and invalid-input contracts', 'Mixed allocation/return support and complete VM destruction reentry', 'Other generic pool operations and deprecated diagnostics', 'Current-source full Windows configurations and release-switch gates after this native change', 'Remaining Root services, runtime authority, private exports and full-frame default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_POOL_STATE_CHECKPOINT_OK intervals=' + Object.values(intervals).reduce((a, b) => a + b, 0) + ' allGatesAccepted=false');
