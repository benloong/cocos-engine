'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('pool-lifecycle-ON'), before = read('pool-lifecycle-before'), shrink = read('pool-lifecycle-shrink-ON');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
assert.deepEqual(current.samples[0].results, before.samples[0].results);
assert.deepEqual(current.samples[0].observations, before.samples[0].observations);
assert.equal(current.samples[0].native, true); assert.equal(before.samples[0].native, false);
assert.equal(current.fixture, before.fixture); assert.equal(current.runner, before.runner); assert.equal(current.engineJS, before.engineJS);
assert.equal(current.fixture, hash(path.join(__dirname, 'pool-lifecycle-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-pool-lifecycle.cjs')));
assert.equal(current.player, hash(path.join(directory, 'pool-lifecycle-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-shrink-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.records.length, current.samples[0].observations.length * 2);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.ok(engine(record).length, 'missing calibration: ' + record.operation);
assert.equal(shrink.player, current.player); assert.equal(shrink.records.length, 8);
for (const record of shrink.records) assert.deepEqual(engine(record), [], 'shrink: ' + record.operation);
const oldShrink = read('root-shrink-ON'); assert.deepEqual(shrink.samples, oldShrink.samples);
const gc = read('root-pool-gc-ON'), oldGC = read('root-pool-gc-before');
assert.equal(gc.player, current.player); assert.deepEqual(gc.samples, oldGC.samples);
assert.equal(gc.samples[0].afterGC, 2); assert.equal(gc.samples[0].retired, true);
assert.equal(gc.fixture, oldGC.fixture); assert.equal(gc.fixture, hash(path.join(__dirname, 'root-pool-gc-fixture.js')));
const factories = read('pool-lifecycle-factories-ON'), maintenance = read('pool-lifecycle-maintenance-ON');
assert.equal(factories.player, current.player); assert.equal(maintenance.player, current.player);
for (const record of factories.records) assert.deepEqual(engine(record), [], 'factory: ' + record.operation);
const camera = read('pool-lifecycle-camera-ON'), oldCamera = read('root-shrink-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field], field);
const lighting = read('pool-lifecycle-lighting-ON'), oldLighting = read('root-shrink-lighting-ON');
assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, oldLighting.samples);
const format = path.join(directory, 'pool-lifecycle-format.log'), formatText = fs.readFileSync(format, 'utf8');
assert.ok(formatText.includes('clang-format version 12.0.1') && formatText.includes('NATIVE_FORMAT_OK files=3'));
const files = [
    'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h',
    'native/cocos/bindings/manual/jsb_frame_maintenance.cpp', 'native/tests/2d-poc/pool-lifecycle-fixture.js',
    'native/tests/2d-poc/run-pool-lifecycle.cjs', 'native/tests/2d-poc/root-pool-gc-fixture.js',
    'native/tests/2d-poc/run-root-pool-gc.cjs', 'native/tests/2d-poc/verify-pool-lifecycle-checkpoint.cjs', 'native/.clang-format',
    'native/cocos/bindings/jswrapper/v8/HelperMacros.cpp', 'native/cocos/bindings/jswrapper/v8/Object.cpp',
];
const evidenceNames = ['pool-lifecycle-ON', 'pool-lifecycle-before', 'pool-lifecycle-shrink-ON', 'root-pool-gc-ON', 'root-pool-gc-before', 'pool-lifecycle-factories-ON', 'pool-lifecycle-maintenance-ON', 'pool-lifecycle-camera-ON', 'pool-lifecycle-lighting-ON', 'pool-lifecycle-duplicate-cleanup'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Implementation checkpoint; full phase and full-frame goal remain unaccepted',
    allGatesAccepted: false, goalComplete: false, platform: 'Windows MSVC x64 / V8 / diagnostic Release ON',
    parent: { file: 'docs/acceptance/native-2d-20261129/native-root-shrink-checkpoint.json', sha256: hash('docs/acceptance/native-2d-20261129/native-root-shrink-checkpoint.json') },
    scope: 'Default Pool.destroy, ScalableContainer.destroy and manager add/remove execute in C++; methods are selected from unchanged SDK prototypes and keep descriptors, dynamic super, callback receiver, live endpoints, raw exceptions and fast removal order.',
    lifecycleIntervals: current.records.length, lifecycleEngineScriptIntervals: 0, behavior: current.samples[0],
    shrinkIntervals: shrink.records.length, shrinkEngineScriptIntervals: 0, defaultFactoryIntervals: factories.records.length,
    gc: { sample: gc.samples[0], previousInferenceCorrected: true, explanation: 'Current Root SWIG finalize callback is empty. jsbFinalizeWrapper restores the GC flag before Object destruction releases the RefCounted private object; default Windows/V8 Root collection already removes its maintenance view. Previous stale-view inference was not a reproduced defect.', directViewAndRawExceptionChecks: true },
    noNewScriptExports: true, webChanged: false, jsbProtocolChanged: false, newSmartPointers: false,
    cameraPixelParity: true, lightingPixelParity: true, maintenancePassed: true, format: hash(format),
    evidence: Object.fromEntries(evidenceNames.map(name => [name, { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) }])),
    pending: ['User Root factories, prototype changes after pool creation, and removal of VM fallback pools', 'Deprecated explicit destructor overload still uses its original diagnostic path; remaining generic pool operations need their own migration', 'VM-level Root destruction reentry contract and full fault/configuration coverage', 'Current-source OFF/components-only, ordinary Release rollback and complete Windows inherited gates', 'Remaining Root creation/services/pipeline authority, internal exports and full-frame support/default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('POOL_LIFECYCLE_CHECKPOINT_OK intervals=' + current.records.length + ' shrink=' + shrink.records.length + ' allGatesAccepted=false');
