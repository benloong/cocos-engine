'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const record = JSON.parse(fs.readFileSync(path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-cache-checkpoint.json')));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(path.resolve(root, entry.path)), entry.sha256, entry.path);
const report = name => JSON.parse(fs.readFileSync(path.join(root, record.directory, name + '.json')));
const before = report('cache-final-before'), current = report('cache-final-ON'), release = report('cache-final-release-ON');
assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, current.samples);
assert.equal(current.samples.length, 2); assert.equal(current.records.length, 64); assert.equal(release.records.length, 0);
assert.equal(before.fixture, current.fixture); assert.equal(release.fixture, current.fixture); assert.equal(before.engineJS, current.engineJS);
const executed = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
assert.equal(before.records.filter(row => executed(row).length).length, 64);
assert.equal(current.records.filter(row => executed(row).length).length, 44);
for (const name of ['constructor-error', 'literal-compile', 'literal-copy', 'array-proxy-compile', 'primitive-errors', 'compile-getter-error', 'compile-symbol-error', 'deep-compile', 'deep-copy', 'compile-stack-error']) {
    const rows = current.records.filter(row => row.operation === name); assert.equal(rows.length, 2, name);
    for (const row of rows) assert.equal(executed(row).length, 0, name);
}
for (const row of current.records) assert.ok(!executed(row).some(fn => ['Parser', 'compile', 'enumerateCCClass', 'enumerateField', 'instantiateArray', 'instantiateTypedArray', 'getFuncModule'].includes(fn.functionName)), row.operation);
assert.equal(current.samples.every(sample => sample.results.some(row => row.name === 'cache-gc')), true);
let intervals = 0;
for (const name of record.regressions) {
    const rows = report(name).records; intervals += rows.length;
    for (const row of rows) assert.equal(executed(row).length, 0, name);
}
assert.equal(intervals, 1570); assert.equal(report('input-ON').packetRecords.length, 8);
const stack = report('stack'); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27496);
for (const name of ['prefabCapture', 'prefabExecute', 'prefabCompile', 'prefabExecuteBody', 'prefabExpression']) assert.ok(stack.frames[name].bytes < 16384);
assert.equal(stack.prefabPlan.object, hash(stack.prefabPlan.frozen));
assert.equal(stack.prefabPlan.source, hash(path.join(root, 'native/cocos/bindings/manual/NativePrefabPlan.cpp')));
const guard = report('guard-compile'); assert.equal(guard.checks.length, 2); assert.ok(guard.checks.every(check => check.compiled && check.planSymbolsAbsent));
assert.equal(record.gates.nativePrefabComplete, false); assert.equal(record.gates.nativeCoreCacheConnected, false);
assert.equal(record.gates.wholeFrameComplete, false); assert.equal(record.gates.sevenConfigurationRollback, false);
console.log('NATIVE_PREFAB_CACHE_CHECKPOINT_VERIFIED');
