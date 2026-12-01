'use strict';
const fs = require('node:fs'), assert = require('node:assert/strict'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-geometry-sdk-registration.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js' && script.functions.length)).length;
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '3e8525a580'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const native = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const config of ['signed-ON', 'ordinary-Release', 'signed-OFF']) { const result = read(config + '/build-result'); assert.equal(result.exitCode, 0); assert.equal(result.sources[0].sha256, native); assert.ok(result.terminalChunk); }
const dependencies = read('dependencies'); for (const row of dependencies) { assert.equal(hash(row.file), row.sha256); require('./verify-native-sdk-fingerprint.cjs').verify(row.file); }
assert.deepEqual(dependencies[0].dependencies, dependencies[1].dependencies); assert.deepEqual(dependencies[0].dependencies, dependencies[2].dependencies);
assert.ok(Object.keys(dependencies[0].dependencies).length >= 12);
for (const [name, expected] of [['engine', dependencies[1].sha256], ['no-jit-engine', dependencies[2].sha256]]) assert.equal(hash(record.directory + '/' + name + '/cc.js'), expected);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
const gate = read('sdk-gate'); assert.deepEqual(gate.map(row => row.accepted), [true, true, true, false, false]);
for (const row of gate) { if (row.accepted) require('./verify-native-sdk-fingerprint.cjs').verify(row.file); else assert.throws(() => require('./verify-native-sdk-fingerprint.cjs').verify(row.file), /unregistered/); }
for (const [name, info] of Object.entries(record.reports)) {
    const report = read(name); assert.equal(report.player, hash(record.directory + '/' + info.configuration + '/native-2d-m6-gpu.exe'));
    assert.equal(report.engineJS, hash(info.sdk)); assert.equal(report.log, hash(info.rawLog));
    assert.equal(report.observedEngineJS, hash(info.rawLog.replace(/player\.log$/, 'Resources/src/cocos-js/cc.js')));
    assert.equal(report.observedProjectJS, hash(info.rawLog.replace(/player\.log$/, 'Resources/src/chunks/bundle.js')));
    if (name === 'vector-identity') {
        assert.equal(report.diagnosticRunner, hash('native/tests/2d-poc/run-geometry-sdk-identity.cjs')); assert.equal(report.fixture, hash(report.stagedFixture)); assert.equal(report.runner, hash(report.stagedRunner));
        assert.equal(report.fixtureSource, hash('native/tests/2d-poc/builtin-shadow-fixture.js')); assert.equal(report.runnerSource, hash('native/tests/2d-poc/run-builtin-shadow.cjs'));
    } else { assert.equal(report.fixture, hash('native/tests/2d-poc/builtin-shadow-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-builtin-shadow.cjs')); }
}
const normal = read('shadow-normal');
for (const name of ['shadow-normal', 'shadow-loader', 'shadow-no-jit', 'vector-identity']) { const report = read(name); assert.equal(report.records.length, 400); assert.equal(engine(report), 0); for (const sample of report.samples) { assert.ok(Object.values(sample.selection).every(Boolean)); assert.equal(sample.shadowParityCases, 54); assert.equal(sample.parityCases, 58); assert.ok(sample.lighting.csm.difference > 0); assert.equal(sample.lighting.reflection.reflectionColorObserved, true); assert.ok(sample.lighting.reflection.projectionChecks.every(row => row.fixed)); } }
assert.deepEqual(read('shadow-no-jit').samples, normal.samples); assert.deepEqual(read('shadow-old-sdk').samples, normal.samples); assert.equal(engine(read('shadow-old-sdk')), 2);
assert.deepEqual(read('shadow-Release').samples, normal.samples); assert.equal(read('shadow-Release').records.length, 0);
for (const name of ['shadow-sdk', 'shadow-unknown']) { assert.equal(engine(read(name)), 388); for (const sample of read(name).samples) assert.ok(Object.values(sample.selection).every(value => value === false)); }
for (const sample of read('vector-identity').samples) assert.equal(sample.vectorIdentityPreserved, true);
const off = read('shadow-OFF'); assert.equal(off.records.length, 200); assert.equal(engine(off), 200);
const { legacyAdapter: onAdapter, ...onReflection } = normal.samples[0].lighting.reflection, { legacyAdapter: offAdapter, ...offReflection } = off.samples[0].lighting.reflection;
assert.equal(onAdapter, false); assert.equal(offAdapter, true); assert.deepEqual(onReflection, offReflection);
assert.deepEqual(normal.samples[0].lighting.point, off.samples[0].lighting.point); assert.deepEqual(normal.samples[0].lighting.csm, off.samples[0].lighting.csm);
assert.equal(engine(read('pre-vector/shadow-normal')), 150);
const old = execFileSync('git', ['show', record.sourceBaseCommit + ':native/cocos/bindings/manual/NativeNodeRuntime.cpp'], { encoding: 'utf8' }), oldBlock = old.slice(old.indexOf('    if (length == 2542977'), old.indexOf('    const auto begin = text.find(', old.indexOf('    if (length == 2542977')));
const lengths = [...oldBlock.matchAll(/length == (\d+)/g)].map(row => Number(row[1])), hashes = [...oldBlock.matchAll(/sdkHash == UINT64_C\((0x\w+)\)/g)].map(row => row[1]);
const current = fs.readFileSync('native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'utf8'), table = /GEOMETRY_SCRIPTS\[\]\{([\s\S]*?)\};/.exec(current)[1], pairs = [...table.matchAll(/\{(\d+), UINT64_C\((0x\w+)\)\}/g)].map(row => [Number(row[1]), row[2]]);
assert.equal(pairs.length, 21); assert.deepEqual(pairs.slice(0, 19), lengths.map((length, index) => [length, hashes[index]]));
for (const [name, file] of Object.entries(record.vec3Previous)) { const report = read(name), previous = JSON.parse(fs.readFileSync(file)); assert.equal(report.fixture, hash('native/tests/2d-poc/' + name.replace(/-ON$/, '') + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + name.replace(/-ON$/, '') + '.cjs')); assert.equal(report.log, hash(report.logFile)); assert.equal(report.player, normal.player); const omitPaths = sample => { if (!sample.snapshots) return sample; for (const file of sample.snapshots) assert.ok(fs.existsSync(file)); return { ...sample, snapshots: sample.snapshots.map(file => file.split(/[\\/]/).at(-1)) }; }; assert.deepEqual(report.samples.map(omitPaths), previous.samples.map(omitPaths)); if (report.records) assert.equal(engine(report), 0); }
const core = read('core-results'); assert.equal(core.source, native); assert.equal(core.results.length, 21); assert.equal(core.results.filter(row => !row.vm).length, 20); for (const row of core.results) { assert.equal(row.exitCode, 0); assert.equal(hash(row.path), row.sha256); }
assert.equal(record.gates.currentSDKRenderingHelpersZeroEngineJS, true); assert.equal(record.gates.sdkBuildAndStagingGate, true);
for (const gate of ['fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms', 'wholeFrameComplete']) assert.equal(record.gates[gate], false);
console.log('NATIVE_GEOMETRY_SDK_VERIFIED JITAndNonJIT=true shaderIntervals=400 engine=150->0 NativeDotIdentity=true coreNoVM=20 fullWindowsCohort=false');
