'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('root-factory-ON'), before = read('root-factory-before');
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1);
assert.deepEqual(current.samples[0], current.samples[1]);
assert.equal(current.samples[0].native, true); assert.equal(before.samples[0].native, false);
assert.deepEqual(current.samples[0].observations, before.samples[0].observations);
assert.equal(current.fixture, before.fixture); assert.equal(current.engineJS, before.engineJS);
assert.equal(current.runner, before.runner); assert.equal(current.probe, before.probe);
assert.equal(current.player, hash(path.join(directory, 'root-factory-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.fixture, hash(path.join(__dirname, 'root-factory-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-root-factory.cjs')));
assert.equal(current.records.length, current.samples[0].observations.length * 2);
assert.equal(before.records.length, before.samples[0].observations.length);
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.ok(before.records.some(record => record.operation === 'model-create' && engine(record).length), 'missing TS calibration');
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
const camera = read('root-factory-camera-ON'), cameraBefore = read('root-pools-camera-ON');
assert.equal(camera.player, current.player);
for (const field of ['calls', 'before', 'after', 'prefab', 'restarted', 'ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], cameraBefore[field], field);
const lighting = read('root-factory-lighting-ON'), lightingBefore = read('root-pools-lighting-ON');
assert.equal(lighting.player, current.player);
assert.deepEqual(lighting.samples, lightingBefore.samples, 'actual point/CSM/reflection pixels');
const maintenance = read('root-factory-maintenance-ON');
assert.equal(maintenance.player, current.player);
const logs = {};
for (const [name, markers] of Object.entries({
    'root-factory-core': ['NATIVE_ROOT_OBJECT_POOLS_OK', 'NATIVE_ROOT_OWNERSHIP_OK', 'NATIVE_DIRECTOR_STATE_OK', 'NATIVE_RUNTIME_EVENTS_OK'],
    'root-factory-format': ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=7'],
})) {
    const file = path.join(directory, name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}
const files = [
    'native/cocos/core/Root.cpp', 'native/cocos/core/Root.h', 'native/cocos/core/RootObjectPool.h',
    'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/NativeNodeRuntime.h',
    'native/cocos/bindings/manual/jsb_scene_manual.cpp', 'native/tests/2d-poc/test-root-object-pools.cpp',
    'native/tests/2d-poc/root-factory-fixture.js', 'native/tests/2d-poc/run-root-factory.cjs',
    'native/tests/2d-poc/verify-root-factory-checkpoint.cjs', 'native/.clang-format',
];
const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const evidence = (name, value) => ({
    artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')),
    player: value.player, engineJS: value.engineJS,
    sampleCount: value.samples?.length, sampleFingerprints: value.samples?.map(fingerprint),
    intervalCount: value.records?.length,
});
const report = {
    date: '2026-11-29', phase: 87, status: 'Implementation checkpoint; full phase and full-frame target remain unaccepted',
    allGatesAccepted: false, goalComplete: false, platform: 'Windows MSVC x64 / V8 / diagnostic Release ON',
    scope: 'Existing Root APIs use C++ typed pools for unchanged Model and five built-in Light constructors. Root-private VM edges retain existing views without running the Model TS constructor.',
    noNewScriptExports: true, webChanged: false, serializationChanged: false, newSmartPointers: false,
    tests: {
        current: { ...evidence('root-factory-ON', current), sample: current.samples[0], engineScriptIntervals: 0 },
        before: { ...evidence('root-factory-before', before), modelCreateCalibration: before.records.filter(record => record.operation === 'model-create').map(engine) },
        camera: { ...evidence('root-factory-camera-ON', camera), ui: camera.ui, renderers: camera.renderers, cameraCanvas: camera.cameraCanvas, composite: camera.composite, comparedWith: 'root-pools-camera-ON.json', pixelParity: true },
        lighting: { ...evidence('root-factory-lighting-ON', lighting), comparedWith: 'root-pools-lighting-ON.json', baselineSampleFingerprints: lightingBefore.samples.map(fingerprint), pixelParity: true },
        maintenance: { ...evidence('root-factory-maintenance-ON', maintenance), samples: maintenance.samples, batcherLifetime: maintenance.batcherLifetime },
        logs,
    },
    pending: [
        'User constructors, constructor/prototype changes after a pool already exists, and removal of the VM fallback pools',
        'User destroy overrides during native pool shrink, shrink callback failures and reentrancy',
        'Full Windows inheritance configurations, current-source OFF/components-only and ordinary Release rollback gates',
        'Remaining Root creation/services/pipeline authority, internal exports, full-frame default promotion and platform support gates',
    ],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_FACTORY_CHECKPOINT_OK intervals=' + current.records.length + ' allGatesAccepted=false');
