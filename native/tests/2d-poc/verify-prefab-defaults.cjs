'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const record = JSON.parse(fs.readFileSync(path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-defaults-checkpoint.json')));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(path.resolve(root, entry.path)), entry.sha256, entry.path);
const report = name => JSON.parse(fs.readFileSync(path.join(root, record.directory, name + '.json')));
const executed = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const intervals = name => report(name).records.filter(row => executed(row).length).length;
const before = report('defaults-before'), current = report('defaults-ON'), release = report('defaults-release-ON');
assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, current.samples);
assert.equal(current.samples.length, 2); assert.equal(current.records.length, 34); assert.equal(release.records.length, 0);
assert.equal(before.fixture, current.fixture); assert.equal(release.fixture, current.fixture); assert.equal(before.engineJS, current.engineJS);
assert.equal(intervals('defaults-before'), 30); assert.equal(intervals('defaults-ON'), 8);
for (const sample of current.samples) {
    const result = name => sample.results.find(row => row.name === name).trace;
    assert.deepEqual(result('vec2-coordinate-order'), ['vec2-factory', 'vec2-x', 'vec2-x', 'vec2-factory', 'vec2-x', 'vec2-y']);
    assert.deepEqual(result('coordinate-getter-order'), ['getter-factory', 'x', 'y', 'z', 'getter-factory', 'x', 'y', 'z']);
    assert.deepEqual(result('vec2-static-override'), ['vec2-static:3:false']);
    assert.deepEqual(result('vec2-static-getter'), ['vec2-getter:false', 'vec2-call:3']);
}
const cache = report('cache-ON');
assert.deepEqual(cache.samples, report('cache-before').samples); assert.deepEqual(report('cache-release-ON').samples, cache.samples);
assert.equal(cache.records.length, 64); assert.equal(intervals('cache-before'), 44); assert.equal(intervals('cache-ON'), 6);
assert.equal(report('cache-release-ON').records.length, 0); assert.equal(report('cache-old-sdk').records.length, 64);
for (const [name, count, residual] of [['prefab-script-ON', 50, 0], ['binding-ON', 30, 4], ['clone-ON', 36, 0]]) {
    assert.equal(report(name).records.length, count, name); assert.equal(intervals(name), residual, name);
}
let total = 0;
for (const name of record.regressions) {
    const rows = report(name).records; total += rows.length;
    for (const row of rows) assert.equal(executed(row).length, 0, name);
}
assert.equal(total, 1570); assert.equal(report('input-ON').packetRecords.length, 8);
const ownership = report('component-ownership-ON'); assert.equal(ownership.samples.length, 2);
assert.ok(ownership.samples.every(sample => sample.results.length === 11));
const stack = report('stack'); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27496);
assert.equal(stack.currentObject, hash(path.join(root, record.directory, 'NativeNodeRuntime-current.obj')));
for (const name of ['cloneConstruct', 'cloneDefaultValue', 'cloneMathEquals']) assert.ok(stack.frames[name].bytes < 16384);
assert.equal(stack.prefabPlan.object, hash(stack.prefabPlan.frozen));
assert.equal(stack.prefabPlan.source, hash(path.join(root, 'native/cocos/bindings/manual/NativePrefabPlan.cpp')));
for (const name of ['nativePrefabComplete', 'nativeCoreCacheConnected', 'wholeFrameComplete', 'sevenConfigurationRollback', 'startupStability', 'performance', 'otherPlatforms']) assert.equal(record.gates[name], false, name);
console.log('NATIVE_PREFAB_DEFAULTS_CHECKPOINT_VERIFIED');
