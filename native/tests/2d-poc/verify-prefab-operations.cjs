'use strict';
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-prefab-operations.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'b6a4145a2e'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const configuration of ['signed-ON', 'ordinary-Release', 'signed-OFF']) { const build = read(configuration + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk); }
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs')); assert.equal(report.log, hash(report.logFile));
    const player = name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + (name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON') + '/native-2d-m6-gpu.exe'; assert.equal(report.player, hash(player));
    if (name === 'operations-unknown') { assert.equal(report.sourceEngineJS, record.nativeSDKHash); assert.equal(report.engineJS, hash(record.unknownSDK)); assert.notEqual(report.engineJS, record.nativeSDKHash); } else assert.equal(report.engineJS, record.nativeSDKHash);
}
const before = read('operations-before'), on = read('operations-ON'), unknown = read('operations-unknown'), off = read('operations-OFF');
assert.equal(before.records.length, 78); assert.equal(on.records.length, 78); assert.equal(unknown.records.length, 78); assert.equal(off.records.length, 39);
assert.deepEqual(on.samples, before.samples); assert.deepEqual(unknown.samples, before.samples); assert.deepEqual(off.samples[0], on.samples[0]); assert.deepEqual(read('operations-Release').samples, on.samples);
for (const report of [before, unknown, off]) for (const row of report.records) assert.ok(functions(row).length, row.operation);
for (const row of on.records) assert.deepEqual(functions(row), [], row.operation);
assert.equal(on.samples.length, 2); assert.equal(off.samples.length, 1); assert.equal(read('operations-Release').records.length, 0);
for (const name of ['value-getter-changes-final-key', 'array-length', 'array-symbol-error', 'value-type-set-retains-identity', 'value-type-second-read', 'custom-has-instance', 'dynamic-array-and-number-methods', 'property-initial-length-and-loop', 'mounted-child-map-scope-and-parent', 'parent-error-after-push', 'sibling-error-after-map', 'component-push-error-after-node', 'remove-node-reads-and-raw-index', 'property-after-gc']) assert.ok(on.samples[0].observations.includes(name), name);
assert.deepEqual(on.samples[0].results.find(row => row.name === 'key-before-value-getter').trace, ['key:string', 'read-peer', 'value', 'key:string', 'write-peer:23']);
assert.deepEqual(on.samples[0].results.find(row => row.name === 'value-getter-changes-final-key').trace, ['key:first', 'value-changes-key', 'key:second']);
const initial = read('initial/operations-ON'); assert.equal(initial.fixture, hash(record.directory + '/initial/prefab-operations-fixture.js')); assert.equal(initial.log, hash(initial.logFile)); assert.equal(initial.player, hash(record.directory + '/initial/native-2d-m6-gpu.exe'));
assert.deepEqual(initial.samples[0].results.find(row => row.name === 'key-before-value-getter').trace, ['key:string', 'read-peer', 'key:string', 'value', 'write-peer:23']);
for (const [name, file] of Object.entries(record.previousSamples)) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(file, 'utf8')).samples, name);
const expansion = read('expansion-ON'); assert.equal(expansion.records.length, 52); assert.equal(expansion.records.filter(row => functions(row).length).length, 46);
const migrated = ['applyMountedChildren', 'applyMountedComponents', 'applyRemovedComponents', 'applyPropertyOverrides', 'generateTargetMap', 'expandPrefabInstanceNode', 'expandNestedPrefabInstanceNode', 'getTarget', 'applyTargetOverrides'];
for (const row of expansion.records) for (const name of migrated) assert.ok(!functions(row).includes(name), name);
assert.ok(expansion.records.some(row => functions(row).includes('createNodeWithPrefab')));
let selectedZeroIntervals = on.records.length;
for (const [name, count] of Object.entries({ 'cpp-ON': 72, 'cpp-script-ON': 66, 'defaults-ON': 34 })) { assert.equal(read(name).records.length, count); for (const row of read(name).records) assert.deepEqual(functions(row), []); selectedZeroIntervals += count; }
const cache = read('cache-ON'); assert.equal(cache.records.length, 66); for (const row of cache.records) { if (row.operation !== 'legacy-mask-alias') { assert.deepEqual(functions(row), []); ++selectedZeroIntervals; } else assert.ok(functions(row).includes('replacePropertyLog')); }
assert.equal(selectedZeroIntervals, 314); assert.equal(record.selectedZeroIntervals, 314);
const stack = read('stack'); assert.equal(stack.source, source); for (const name of ['prefabMountOperations', 'prefabPropertyOverrides', 'prefabOverrideAssign']) assert.ok(stack.frames[name].bytes < 4096); assert.ok(stack.frames.runBody.bytes < 32768); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.capturedMountRemovePropertyAlgorithmsNative, true); assert.equal(record.gates.valueAndFinalKeyOrderPreserved, true);
for (const gate of ['allUtilityEntrypointsNative', 'nativeMapAuthorityComplete', 'createNodeWithPrefabNative', 'onLoadedComplete', 'nestedExpansionComplete', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_PREFAB_OPERATIONS_VERIFIED intervals=78 engineJSIntervals=0 selectedZeroIntervals=314 expansionStillEngineJSIntervals=46 wholeFrameComplete=false');
