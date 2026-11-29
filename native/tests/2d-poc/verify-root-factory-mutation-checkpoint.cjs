'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
const current = read('root-factory-mutation-ON'), before = read('root-factory-mutation-before');
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
for (const field of ['results', 'observations', 'behavior']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field], field);
assert.equal(current.fixture, hash(path.join(__dirname, 'root-factory-mutation-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-factory-mutation.cjs')));
assert.equal(current.player, hash(path.join(directory, 'root-factory-mutation-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.records.length, 78); assert.equal(before.records.length, 39);
const counts = { mutation: current.records.length };
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const [name, count] of [['defaults', 76], ['users', 34], ['shrink', 8]]) {
    const value = read('root-factory-mutation-' + name + '-ON');
    assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    counts[name] = count;
}
const maintenance = read('root-factory-mutation-maintenance-ON');
assert.equal(maintenance.player, current.player); assert.equal(maintenance.samples.length, 2);
assert.deepEqual(maintenance.samples[0], maintenance.samples[1]);
const camera = read('root-factory-mutation-camera-ON'), oldCamera = read('root-user-factory-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('root-factory-mutation-lighting-ON'), oldLighting = read('root-user-factory-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const logs = {};
for (const [name, markers] of Object.entries({
    'root-factory-mutation-core': ['NATIVE_ROOT_OBJECT_POOLS_OK', 'NATIVE_ROOT_OWNERSHIP_OK', 'NATIVE_DIRECTOR_STATE_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'root-factory-mutation-format': ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=5'],
})) {
    const file = path.join(directory, name + '.log'), text = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}
const generated = path.join(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindings = fs.readFileSync(generated, 'utf8');
for (const name of ['aliasScriptModelPool', 'aliasScriptLightPool', 'createScriptModel', 'createScriptLight', 'RootObjectPoolBase']) assert.ok(!bindings.includes(name), 'private API exported: ' + name);
const evidenceNames = ['root-factory-mutation-ON', 'root-factory-mutation-before', ...['defaults', 'users', 'shrink', 'maintenance', 'camera', 'lighting'].map(name => 'root-factory-mutation-' + name + '-ON')];
const files = ['native/cocos/core/Root.cpp', 'native/cocos/core/Root.h', 'native/cocos/core/RootObjectPool.h', 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/tests/2d-poc/test-root-object-pools.cpp', 'native/tests/2d-poc/root-factory-mutation-fixture.js', 'native/tests/2d-poc/run-root-factory-mutation.cjs', 'native/tests/2d-poc/verify-root-factory-mutation-checkpoint.cjs', 'native/.clang-format'];
const parent = 'docs/acceptance/native-2d-20261129/native-root-user-factory-checkpoint.json';
const report = {
    date: '2026-11-29', phase: 87, status: 'Implementation checkpoint; full phase and full-frame goal remain unaccepted',
    allGatesAccepted: false, goalComplete: false, platform: 'Windows MSVC x64 / V8 / diagnostic Release ON',
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'Default Model/Light constructor cache semantics and mutation paths use C++ pools. Existing typed pools become constructor-key aliases without losing free slots; refill uses the actual cached constructor and supports allocator replacement during callbacks.',
    behavior: current.samples[0].results, intervals: counts, engineScriptIntervals: 0,
    fixtureScope: 'Temporary Root light ordering cases override initialize because no pipeline is installed. Actual initialization and lighting pixels are checked by separate default factory and GPU fixtures.',
    noNewScriptExports: true, webChanged: false, jsbProtocolChanged: false, serializationChanged: false, newSmartPointers: false,
    cameraPixelParity: true, lightingPixelParity: true, maintenancePassed: true, userFactoryCycleCollected: true, logs,
    evidence: Object.fromEntries(evidenceNames.map(name => [name, { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) }])),
    pending: [
        'Invalid factory return/prototype contracts, complete VM Root destruction reentry and fault cases',
        'Complete typed-native and script-constructor mixed allocation/return support matrix',
        'Removal of remaining Root VM fallback maps, other generic pool operations and deprecated diagnostic overloads',
        'Current-source ON/OFF/components-only and ordinary Release rollback plus all inherited Windows gates',
        'Remaining Root services/pipeline/creation authority, internal exports and full-frame support/default promotion',
    ],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_FACTORY_MUTATION_CHECKPOINT_OK intervals=' + Object.values(counts).reduce((a, b) => a + b, 0) + ' allGatesAccepted=false');
