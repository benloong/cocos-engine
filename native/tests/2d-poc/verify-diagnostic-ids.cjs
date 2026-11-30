'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-diagnostic-ids.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '2f410e63f7'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.debugSDK), record.debugSDKHash);
assert.equal(hash(record.directory + '/engine/cc.js'), record.nativeSDKHash); assert.equal(hash(record.directory + '/debug-engine/cc.js'), record.debugSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), ''); assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(hash(record.rawLogs[name].path), record.rawLogs[name].sha256);
    if (report.logFile) assert.equal(report.log, hash(report.logFile));
    assert.equal(report.engineJS, name.includes('debug') ? record.debugSDKHash : record.nativeSDKHash);
}
for (const prefix of ['ids', 'ids-debug']) {
    const before = read(prefix + '-before'), current = read(prefix + '-ON'), release = read(prefix + '-Release');
    assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, before.samples);
    assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 57); assert.equal(current.samples[0].shapes.length, 11);
    assert.equal(current.records.length, 114); assert.equal(engine(before).length, 108); assert.equal(release.records.length, 0);
    assert.equal(before.player, hash(record.beforePlayer)); assert.equal(current.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(release.player, hash(record.directory + '/ordinary-Release/native-2d-m6-gpu.exe'));
    assert.deepEqual(engine(current).map(row => row.operation), prefix === 'ids-debug' ? ['format-exec-override', 'format-exec-override'] : []);
    for (const sample of current.samples) assert.equal(sample.debug, prefix === 'ids-debug');
}
const off = read('ids-OFF'); assert.equal(off.samples.length, 1); assert.equal(off.records.length, 8); assert.equal(engine(off).length, 8);
assert.deepEqual(off.samples[0].results, read('ids-ON').samples[0].results.slice(0, 7));
let zeroIntervals = 114 + 112;
for (const [name, count] of Object.entries({ 'constructor-ON': 68, 'values-ON': 248, 'coordinate-ON': 124, 'camera-ON': 110, 'interpolation-ON': 298, 'static-ON': 416, 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338, 'defaults-ON': 34 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name); zeroIntervals += count;
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe'));
    assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples, name);
}
assert.equal(zeroIntervals, 2244); assert.equal(record.zeroIntervals, zeroIntervals);
assert.equal(engine(read('cache-ON')).length, 2); assert.deepEqual(read('cache-ON').samples, read('cache-Release').samples);
assert.deepEqual(read('cache-ON').samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/cache-ON.json', 'utf8')).samples);
assert.equal(engine(read('pipeline-ON')).length, 0);
assert.deepEqual(read('builtin-ON').samples, read('builtin-before').samples);
assert.deepEqual(engine(read('builtin-ON')).map(row => row.operation), ['assert-default-failure', 'assert-default-failure']);
assert.deepEqual(engine(read('builtin-before')).map(row => row.operation), ['assert-default-failure', 'assert-default-failure']);
for (const name of ['runner-defaults-OFF.log', 'runner-defaults-before-OFF.log']) assert.match(fs.readFileSync(record.directory + '/' + name, 'utf8'), /v1 is not defined/);
assert.equal(record.observations.extraOFFDefaults.accepted, false); assert.equal(record.observations.runtimeBatch.exitCode, 1);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.sources.length, 1);
    for (const source of result.sources) assert.equal(hash(source.path), source.sha256);
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 80); assert.equal(stack.frames.body.bytes, 27192);
for (const [name, bytes] of Object.entries({ diagnosticCall: 240, diagnosticFormat: 416, diagnosticIDCall: 336 })) assert.equal(stack.frames[name].bytes, bytes);
for (const gate of ['plainDiagnosticForwarding', 'releaseIDFormatting', 'debugIDFormattingIntrinsicPath']) assert.equal(record.gates[gate], true);
for (const gate of ['modifiedRegexpNative', 'allDiagnosticsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_DIAGNOSTIC_IDS_VERIFIED releaseIntervals=114 debugNativeIntervals=112 debugCompatibilityIntervals=2 zeroIntervals=2244 wholeFrameComplete=false');
