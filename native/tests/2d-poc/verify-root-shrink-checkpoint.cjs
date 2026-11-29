'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('root-shrink-ON'), before = read('root-shrink-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
assert.deepEqual(current.samples[0].samples, before.samples[0].samples);
assert.deepEqual(current.samples[0].operations, before.samples[0].operations);
assert.equal(current.samples[0].native, true); assert.equal(before.samples[0].native, false);
assert.equal(current.fixture, before.fixture); assert.equal(current.runner, before.runner); assert.equal(current.engineJS, before.engineJS);
assert.equal(current.fixture, hash(path.join(__dirname, 'root-shrink-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-shrink.cjs')));
assert.equal(current.player, hash(path.join(directory, 'root-shrink-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.records.length, current.samples[0].operations.length * 2);
assert.equal(before.records.length, before.samples[0].operations.length);
const execution = [];
for (const record of before.records) assert.ok(engine(record).length, 'missing TS calibration: ' + record.operation);
for (const record of current.records) {
    const functions = engine(record).flatMap(script => script.functions);
    if (record.operation !== 'remove-earlier-container') assert.deepEqual(functions, [], record.operation);
    else assert.deepEqual(functions.map(fn => fn.functionName), ['fastRemoveAt$2', 'destroy', 'removeContainer', 'destroy']);
    execution.push({ operation: record.operation, engineFunctions: functions.map(fn => ({ name: fn.functionName, ranges: fn.ranges })) });
}
const factories = read('root-shrink-factories-ON'); assert.equal(factories.player, current.player);
assert.equal(factories.samples.length, 2);
for (const record of factories.records) assert.deepEqual(engine(record), [], 'default factories: ' + record.operation);
const maintenance = read('root-shrink-maintenance-ON'); assert.equal(maintenance.player, current.player);
const initialization = read('root-shrink-initialization-ON'), ownership = read('root-shrink-owner-ON');
assert.equal(initialization.player, current.player); assert.equal(ownership.player, current.player);
assert.equal(initialization.samples.length, 2); assert.equal(ownership.samples.length, 2);
const camera = read('root-shrink-camera-ON'), oldCamera = read('root-factory-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('root-shrink-lighting-ON'), oldLighting = read('root-factory-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples, 'actual lighting pixels');
const generated = path.join(directory, '../component-lifecycle-player-release/generated/cocos/bindings/auto/jsb_scene_auto.cpp');
const bindings = fs.readFileSync(generated, 'utf8');
for (const name of ['RootObjectPoolBase', 'arePoolViewsReady', 'hasModelPool', 'hasLightPool', 'setPoolViews', 'tryShrinkPools']) assert.ok(!bindings.includes(name), 'internal type/API exported: ' + name);
const logs = {};
for (const [name, markers] of Object.entries({
    'root-shrink-core': ['NATIVE_ROOT_OBJECT_POOLS_OK', 'NATIVE_ROOT_OWNERSHIP_OK', 'NATIVE_DIRECTOR_STATE_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'root-shrink-format': ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=8'],
})) {
    const file = path.join(directory, name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}
const evidence = name => ({ artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) });
const files = [
    'native/cocos/core/Root.cpp', 'native/cocos/core/Root.h', 'native/cocos/core/RootObjectPool.h',
    'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h',
    'native/cocos/bindings/manual/jsb_frame_maintenance.cpp', 'native/cocos/bindings/manual/jsb_frame_maintenance.h',
    'native/tests/2d-poc/test-root-object-pools.cpp', 'native/tests/2d-poc/root-shrink-fixture.js',
    'native/tests/2d-poc/run-root-shrink.cjs', 'native/tests/2d-poc/verify-root-shrink-checkpoint.cjs', 'native/.clang-format',
];
const report = {
    date: '2026-11-29', phase: 87, status: 'Implementation checkpoint; full phase and full-frame target remain unaccepted',
    allGatesAccepted: false, goalComplete: false, platform: 'Windows MSVC x64 / V8 / diagnostic Release ON',
    parent: { file: 'docs/acceptance/native-2d-20261129/native-root-factory-checkpoint.json', sha256: hash('docs/acceptance/native-2d-20261129/native-root-factory-checkpoint.json') },
    scope: 'C++ Root pools share the existing maintenance registration order, forward actual user destroy methods, preserve raw Symbol failures and retry endpoints, and retain pools and elements across reentry. Binding views and registration are private.',
    noNewScriptExports: true, webChanged: false, serializationChanged: false, newSmartPointers: false,
    behavior: current.samples[0], execution, logs, player: current.player, generatedBindings: hash(generated),
    defaultFactoryIntervals: factories.records.length, defaultFactoryEngineScriptIntervals: 0,
    cameraPixelParity: true, lightingPixelParity: true, maintenancePassed: true,
    lightFixture: 'The temporary Root has no pipeline. This ordering fixture overrides PointLight.initialize during setup; real light initialization and GPU output are verified separately.',
    evidence: Object.fromEntries(['root-shrink-ON', 'root-shrink-before', 'root-shrink-factories-ON', 'root-shrink-maintenance-ON', 'root-shrink-initialization-ON', 'root-shrink-owner-ON', 'root-shrink-camera-ON', 'root-shrink-lighting-ON', 'root-shrink-duplicate-dll-cleanup'].map(name => [name, evidence(name)])),
    pending: [
        'User constructors, constructor/prototype changes after a pool already exists, and removal of the VM fallback pools',
        'Script calls to ordinary Pool.destroy still execute the original TS method; this fixture preserves and reports that execution',
        'VM-level Root destruction reentry contract and complete lifecycle fault cases; current Root destruction reentry safety has no-VM core coverage',
        'Root collection without explicit destroy: the GC path removes native registration but skips VM array edits, leaving a stale private maintenance view until VM cleanup; finish ordered cleanup and its GC fixture',
        'Full Windows inheritance configurations, current-source OFF/components-only and ordinary Release rollback gates',
        'Remaining Root creation/services/pipeline authority, internal exports, full-frame default promotion and platform support gates',
    ],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_SHRINK_CHECKPOINT_OK intervals=' + current.records.length + ' allGatesAccepted=false');
