'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const current = read('pool-constructor-ON'), before = read('pool-constructor-before');
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
assert.equal(current.player, hash(path.join(directory, 'pool-constructor-final-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(before.player, hash(path.join(directory, 'pool-shrink-final-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(current.samples.length, 2); assert.equal(before.samples.length, 1); assert.deepEqual(current.samples[0], current.samples[1]);
for (const field of ['results', 'observations', 'behavior', 'cycleCollected']) assert.deepEqual(current.samples[0][field], before.samples[0][field], field);
assert.equal(current.samples[0].native, true); assert.equal(before.samples[0].native, false); assert.equal(current.samples[0].cycleCollected, true);
for (const field of ['fixture', 'runner', 'engineJS']) assert.equal(current[field], before[field]);
assert.equal(current.fixture, hash(path.join(__dirname, 'pool-constructor-fixture.js')));
assert.equal(current.runner, hash(path.join(__dirname, 'run-pool-constructor.cjs')));
assert.equal(current.records.length, 42); assert.equal(before.records.length, 21);
for (const record of current.records) assert.deepEqual(engine(record), [], record.operation);
for (const record of before.records) assert.equal(engine(record).length > 0, record.operation !== 'constructor-without-new', record.operation);
const sdkFile = path.join(directory, 'pool-constructor-engine/cc.js'), sdkBytes = fs.readFileSync(sdkFile);
assert.equal(current.engineJS, hash(sdkFile)); assert.equal(sdkBytes.length, 2543689);
let fnv = 14695981039346656037n; for (const byte of sdkBytes) fnv = BigInt.asUintN(64, (fnv ^ BigInt(byte)) * 1099511628211n);
assert.equal(fnv.toString(16), '2236eee8246f7e6e');
const intervals = { constructor: current.records.length }, evidence = {};
for (const [name, fixture, count] of [
    ['operations', 'pool-operations', 48], ['public-shrink', 'pool-shrink', 50], ['root-state', 'root-pool-state', 26], ['defaults', 'root-factory', 76], ['users', 'root-user-factory', 34],
    ['shrink', 'root-shrink', 8], ['lifecycle', 'pool-lifecycle', 20], ['mutation', 'root-factory-mutation', 78], ['detach', 'root-detach', 26],
    ['initialization', 'root-initialization', 62], ['initialization-getter', 'root-initialization', 62],
]) {
    const value = read('pool-constructor-' + name + '-ON');
    assert.equal(value.player, current.player); assert.equal(value.records.length, count); assert.equal(value.engineJS, current.engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')));
    assert.equal(value.samples.length, 2); assert.deepEqual(value.samples[0], value.samples[1]);
    for (const record of value.records) assert.deepEqual(engine(record), [], name + ':' + record.operation);
    if (name === 'users') assert.equal(value.samples[0].cycleCollected, true);
    if (name === 'public-shrink') for (const record of value.maintenance) assert.deepEqual(engine(record), []);
    intervals[name] = count;
}
const maintenance = read('pool-constructor-maintenance-ON'); assert.equal(maintenance.player, current.player);
assert.equal(maintenance.samples.length, 2); assert.deepEqual(maintenance.samples[0], maintenance.samples[1]);
assert.deepEqual(maintenance.samples[0].cases, read('pool-shrink-final-maintenance-ON').samples[0].cases);
const camera = read('pool-constructor-camera-ON'), oldCamera = read('pool-shrink-final-camera-ON');
assert.equal(camera.player, current.player); for (const field of ['ui', 'renderers', 'cameraCanvas', 'composite']) assert.deepEqual(camera[field], oldCamera[field]);
const lighting = read('pool-constructor-lighting-ON'); assert.equal(lighting.player, current.player); assert.deepEqual(lighting.samples, read('pool-shrink-final-lighting-ON').samples);
for (const [name, count] of [['operations', 48], ['shrink', 50]]) {
    const value = read('pool-constructor-old-sdk-' + name + '-ON'); assert.equal(value.player, current.player); assert.equal(value.records.length, count);
    for (const record of value.records) assert.deepEqual(engine(record), []);
}
const off = read('pool-constructor-archived-OFF');
assert.equal(off.player, hash(path.join(directory, 'root-pools-rollback-signed-OFF/native-2d-m6-gpu.exe')));
assert.equal(off.engineJS, current.engineJS); assert.equal(off.samples[0].native, false); assert.equal(off.samples[0].behavior, true);
assert.equal(off.records.length, 24); for (const record of off.records) assert.ok(engine(record).length);
const stack = read('pool-constructor-stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256); assert.ok(stack.frames.poolConstructor.bytes < 16384);
const logs = {};
for (const [name, markers] of Object.entries({ 'pool-constructor-format': ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=2'], 'pool-constructor-web': ['POOL_CONSTRUCTOR_WEB_SOURCE_UNCHANGED'], 'pool-constructor-types': ['POOL_CONSTRUCTOR_GENERIC_TYPES_OK'], 'pool-constructor-engine-build': ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker)); logs[name] = hash(file);
}
const parent = 'docs/acceptance/native-2d-20261129/native-pool-shrink-checkpoint.json';
assert.equal(hash('cocos/core/memop/pool.ts'), hash('cocos/core/memop/pool.legacy.ts'));
assert.deepEqual(fs.readFileSync('cocos/core/memop/pool.ts'), execFileSync('git', ['show', 'e99791c2c9:cocos/core/memop/pool.ts']));
const configBefore = JSON.parse(execFileSync('git', ['show', 'e99791c2c9:cc.config.json'], { encoding: 'utf8' })), config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const blocks = config.moduleOverrides.filter(value => value.overrides?.['cocos/core/memop/pool.ts']); assert.equal(blocks.length, 1);
assert.equal(blocks[0].test, 'context.buildTimeConstants.NATIVE'); delete blocks[0].overrides['cocos/core/memop/pool.ts']; assert.deepEqual(config, configBefore);
const names = ['pool-constructor-ON', 'pool-constructor-before', ...Object.keys(intervals).filter(name => name !== 'constructor').map(name => 'pool-constructor-' + name + '-ON'), 'pool-constructor-maintenance-ON', 'pool-constructor-camera-ON', 'pool-constructor-lighting-ON', 'pool-constructor-stack', 'pool-constructor-old-sdk-operations-ON', 'pool-constructor-old-sdk-shrink-ON', 'pool-constructor-archived-OFF'];
for (const name of names) evidence[name] = { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')) };
const files = ['cc.config.json', 'cocos/core/memop/pool.ts', 'cocos/core/memop/pool.legacy.ts', 'cocos/core/memop/pool.jsb.ts', 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/bindings/manual/jsb_frame_maintenance.cpp', 'native/tests/2d-poc/pool-constructor-fixture.js', 'native/tests/2d-poc/run-pool-constructor.cjs', 'native/tests/2d-poc/verify-pool-constructor-checkpoint.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/.clang-format'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Generic Pool constructor checkpoint; full phase and full-frame goal remain unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) }, player: current.player,
    scope: 'Native-only Pool export selection supplies metadata. A C++ construct trap initializes registered public Pool instances, preserves dynamic super/newTarget, inherited setters, factory receiver/order and partial failures; plain calls still reject without new.',
    objectScope: 'Generic public Pool remains a VM object with VM backing storage and user values. Constructor and operation algorithms run in C++; a complete C++ utility object/storage model is not claimed.',
    sdk: { sha256: current.engineJS, bytes: sdkBytes.length, fnv: fnv.toString(16), sameNewSDKUsedForOldAndCurrentPlayer: true },
    behavior: current.samples[0].results, intervals, engineScriptIntervals: 0, cycleCollected: true,
    archivedOFFScope: 'SDK fallback smoke on a preserved OFF player only, not a current-source OFF rebuild or full release gate',
    oldSDKSmoke: { operations: 48, shrink: 50, engineScriptIntervals: 0 },
    stack: { baseline: stack.frames.baseline.bytes, current: stack.frames.current.bytes, constructor: stack.frames.poolConstructor.bytes },
    cameraPixelParity: true, lightingPixelParity: true, maintenancePassed: true, webImplementationChanged: false, noNewScriptExports: true, newSmartPointers: false,
    logs, evidence, diagnosticOnly: true, performanceComparable: false,
    pending: ['Generic utility backing storage/object authority and remaining Root services', 'DEBUG/other SDK diagnostics and full invalid-input contracts', 'Mixed native/script allocation and complete VM destruction reentry', 'Current-source full Windows configurations, new SDK packaging and release-switch gates', 'Private binding/export removal, remaining supported modules/platforms and full-frame default promotion'],
    sources: Object.fromEntries(files.map(file => [file, hash(file)])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('POOL_CONSTRUCTOR_CHECKPOINT_OK intervals=' + Object.values(intervals).reduce((a, b) => a + b, 0) + ' allGatesAccepted=false');
