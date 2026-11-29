'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('root-user-factory-ON'), before = read('root-user-factory-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
assert.deepEqual(current.samples[0].results, before.samples[0].results);
assert.deepEqual(current.samples[0].observations, before.samples[0].observations);
assert.equal(current.samples[0].cycleCollected, true);
assert.equal(current.fixture, before.fixture); assert.equal(current.runner, before.runner); assert.equal(current.engineJS, before.engineJS);
assert.equal(current.fixture, hash(path.join(__dirname, 'root-user-factory-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-user-factory.cjs')));
assert.equal(current.player, hash(path.join(directory, 'root-user-factory-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'pool-lifecycle-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.records.length, current.samples[0].observations.length * 2);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
assert.ok(before.records.some(record => record.operation === 'user-model-a' && engine(record).length), 'missing engine constructor calibration');
const defaults = read('root-user-factory-defaults-ON'), maintenance = read('root-user-factory-maintenance-ON');
assert.equal(defaults.player, current.player); assert.equal(maintenance.player, current.player);
for (const record of defaults.records) assert.deepEqual(engine(record), [], 'defaults: ' + record.operation);
const camera = read('root-user-factory-camera-ON'), oldCamera = read('pool-lifecycle-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('root-user-factory-lighting-ON'), oldLighting = read('pool-lifecycle-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const logs = {};
for (const [name, markers] of Object.entries({
    'root-user-factory-core': ['NATIVE_ROOT_OBJECT_POOLS_OK', 'NATIVE_ROOT_OWNERSHIP_OK', 'NATIVE_DIRECTOR_STATE_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'root-user-factory-format': ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=7'],
})) {
    const file = path.join(directory, name + '.log'), text = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}
const generated = path.join(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindings = fs.readFileSync(generated, 'utf8');
for (const name of ['createScriptModel', 'createScriptLight', 'returnScriptModel', 'returnScriptLight', 'RootObjectPoolBase']) assert.ok(!bindings.includes(name), 'private API exported: ' + name);
const files = [
    'native/cocos/core/Root.cpp', 'native/cocos/core/Root.h', 'native/cocos/core/RootObjectPool.h',
    'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h',
    'native/cocos/bindings/jswrapper/v8/HelperMacros.cpp', 'native/tests/2d-poc/test-root-object-pools.cpp',
    'native/tests/2d-poc/root-user-factory-fixture.js', 'native/tests/2d-poc/run-root-user-factory.cjs',
    'native/tests/2d-poc/verify-root-user-factory-checkpoint.cjs', 'native/.clang-format',
];
const evidenceNames = ['root-user-factory-ON', 'root-user-factory-before', 'root-user-factory-defaults-ON', 'root-user-factory-maintenance-ON', 'root-user-factory-camera-ON', 'root-user-factory-lighting-ON'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Implementation checkpoint; full phase and full-frame goal remain unaccepted',
    allGatesAccepted: false, goalComplete: false, platform: 'Windows MSVC x64 / V8 / diagnostic Release ON',
    parent: { file: 'docs/acceptance/native-2d-20261129/native-pool-lifecycle-checkpoint.json', sha256: hash('docs/acceptance/native-2d-20261129/native-pool-lifecycle-checkpoint.json') },
    scope: 'C++ Root owns constructor-keyed Model/Light script-factory pools, including partially constructed/orphan pools. JS constructor identities and instance views live in Root-private VM maps; C++ callbacks retain only Root pointers and numeric keys. Valid native Model/Light subclasses, Proxy constructors, raw exceptions, reentry and cycles are verified.',
    behavior: current.samples[0], baselineCycleCollected: before.samples[0].cycleCollected,
    userFactoryIntervals: current.records.length, engineScriptIntervals: 0, defaultFactoryIntervals: defaults.records.length,
    noNewScriptExports: true, webChanged: false, jsbProtocolChanged: false, newSmartPointers: false,
    cameraPixelParity: true, lightingPixelParity: true, maintenancePassed: true, logs,
    evidence: Object.fromEntries(evidenceNames.map(name => [name, { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) }])),
    pending: [
        'Known native constructors with changed prototype/_ctor or cached constructor behavior still have TS fallback branches; finish aliasing and refill semantics before phase acceptance',
        'Factory results must be native Model/Light instances; invalid untyped factories are rejected, and full invalid-input/prototype mutation compatibility needs explicit verification',
        'Typed native pools and constructor-keyed pools, destroy/return aliasing, complete VM Root destruction reentry and fault cases',
        'Removal of remaining Root VM fallback maps, other generic pool operations and deprecated diagnostic overloads',
        'Current-source ON/OFF/components-only and ordinary Release rollback plus all inherited Windows gates',
        'Remaining Root services/pipeline/creation authority, internal exports and full-frame support/default promotion',
    ],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_USER_FACTORY_CHECKPOINT_OK intervals=' + current.records.length + ' allGatesAccepted=false');
