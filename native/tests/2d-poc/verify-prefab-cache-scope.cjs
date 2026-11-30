'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-cache-scope.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const engine = row => row.scripts.filter(script => script.url !== 'main.js');
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'f4964428c0'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
for (const name of ['scope-before', 'scope-ON', 'scope-OFF', 'scope-Release']) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/prefab-cache-scope-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-prefab-cache-scope.cjs'));
    assert.equal(report.engineJS, record.nativeSDKHash); assert.equal(report.log, hash(report.logFile)); assert.equal(report.player, hash(record.players[name]));
}
const on = read('scope-ON'), before = read('scope-before'), off = read('scope-OFF'), release = read('scope-Release');
assert.deepEqual(before.samples, on.samples); assert.deepEqual(release.samples, on.samples);
assert.deepEqual(off.samples[0], { ...on.samples[0], native: false });
assert.equal(on.samples.length, 2); assert.equal(off.samples.length, 1); assert.equal(release.records.length, 0);
for (const report of [before, on]) {
    assert.equal(report.records.length, 66);
    const normal = report.records.filter(row => row.operation !== 'legacy-mask-alias'), legacy = report.records.filter(row => row.operation === 'legacy-mask-alias');
    assert.equal(normal.length, 64); assert.equal(legacy.length, 2);
    for (const row of normal) assert.deepEqual(engine(row), [], row.operation);
    for (const row of legacy) assert.deepEqual(engine(row).flatMap(script => script.functions.map(fn => fn.functionName)).sort(), ['get', 'replacePropertyLog']);
    assert.equal(normal.filter(row => row.operation === 'builtins-copy').length, 2);
}
assert.equal(off.records.length, 33); assert.equal(off.records.filter(row => engine(row).length).length, 33);
const original = JSON.parse(fs.readFileSync(record.originalReport, 'utf8'));
assert.equal(original.records.length, 64); assert.deepEqual(original.records.filter(row => engine(row).length).map(row => row.operation), ['builtins-copy', 'builtins-copy']);
const currentSamples = structuredClone(on.samples);
for (const sample of currentSamples) {
    sample.observations = sample.observations.filter(name => name !== 'legacy-mask-alias');
    sample.results = sample.results.filter(row => row.name !== 'legacy-mask-alias');
}
assert.deepEqual(currentSamples, original.samples);
assert.equal(record.nativeRuntimeChanged, false); assert.equal(record.gates.selectedNonDeprecatedCacheZeroEngineJS, true);
assert.equal(record.gates.deprecatedAliasMigrated, false);
for (const gate of ['wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_CACHE_SCOPE_VERIFIED nativeCacheIntervals=64 legacyAliasIntervals=2 legacyEngineExecutionStillCounted=true runtimeChanged=false wholeFrameComplete=false');
