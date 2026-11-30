'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const record = JSON.parse(fs.readFileSync(path.join(root, 'docs/acceptance/native-2d-20261130/native-component-ownership-checkpoint.json')));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(path.resolve(root, entry.path)), entry.sha256, entry.path);
const report = name => JSON.parse(fs.readFileSync(path.join(root, record.directory, name + '.json')));
for (const name of ['component-ownership-ON', 'component-ownership-release-ON', 'component-ownership-ON-return']) {
    const rows = report(name).samples; assert.equal(rows.length, 2); assert.equal(rows[0].results.length, 11);
    assert.deepEqual({ ...rows[0], restarted: true }, rows[1]);
    assert.equal(rows[0].results.includes('native-claim-vm-cleanup'), true);
}
const binding = report('binding-ON'); assert.equal(binding.records.length, 30);
for (const sample of binding.samples) assert.deepEqual(sample.diagnostics, { bound: true, scriptedCycleRetained: false });
const before = JSON.parse(fs.readFileSync(path.join(root, record.beforeBinding)));
assert.equal(before.samples.every(sample => sample.diagnostics.scriptedCycleRetained), true);
assert.equal(binding.engineJS, before.engineJS, 'same SDK for the cycle regression');
for (let i = 0; i < before.samples.length; ++i) assert.deepEqual({ ...before.samples[i], diagnostics: binding.samples[i].diagnostics }, binding.samples[i]);
for (const sample of report('binding-ON-return').samples) assert.equal(sample.diagnostics.scriptedCycleRetained, false);
assert.equal(report('clone-ON').records.length, 36);
assert.equal(report('component-public-ON').records.length, 78);
assert.equal(report('root-owner-ON').records.length, 20);
assert.equal(report('touch-state-ON').records.length, 12);
let intervals = 0;
for (const name of record.regressions) {
    const rows = report(name).records; intervals += rows.length;
    for (const row of rows) assert.equal(row.scripts.some(script => script.url !== 'main.js' && script.functions.some(fn => fn.ranges.some(range => range.count > 0))), false, name);
}
assert.equal(intervals, 1570); assert.equal(record.regressionIntervals, intervals);
assert.equal(report('input-ON').packetRecords.length, 8); assert.equal(record.touchPackets, 8);
for (const suffix of ['signed-OFF', 'components-only']) {
    assert.equal(report('public-' + suffix).records.length, 85);
    assert.equal(report('binding-' + suffix).samples.length, 1);
}
const frames = report('stack').frames;
assert.equal(frames.current.bytes, 64); assert.equal(frames.body.bytes, 27496);
assert.equal(hash(path.join(root, record.directory, 'NativeNodeRuntime-current.obj')), report('stack').currentObject);
for (const config of record.configurations) {
    assert.equal(config.exitCode, 0);
    const cache = fs.readFileSync(path.join(root, record.directory, config.name, 'CMakeCache.txt'), 'utf8');
    assert.ok(cache.includes('CC_NATIVE_COMPONENT_API:BOOL=' + config.componentAPI));
    assert.ok(cache.includes('CC_NATIVE_DIRECTOR:BOOL=' + config.director));
}
assert.equal(record.gates.nativePrefabComplete, false);
assert.equal(record.gates.fullCurrentWindowsQueue, false);
assert.equal(record.gates.sevenConfigurationRollback, false);
assert.equal(record.gates.performanceAccepted, false);
assert.equal(record.gates.wholeFrameComplete, false);
console.log('NATIVE_COMPONENT_OWNERSHIP_CHECKPOINT_VERIFIED');
