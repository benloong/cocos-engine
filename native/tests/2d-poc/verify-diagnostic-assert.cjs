'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-diagnostic-assert.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'e7c1ba09bb'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.debugSDK), record.debugSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(hash(record.rawLogs[name].path), record.rawLogs[name].sha256);
    assert.equal(report.engineJS, name === 'old-SDK-assert' ? hash(record.oldSDK) : name.includes('debug') ? record.debugSDKHash : record.nativeSDKHash);
}
for (const prefix of ['assert', 'assert-debug']) {
    const before = read(prefix + '-before'), current = read(prefix + '-ON'), release = read(prefix + '-Release');
    assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, before.samples);
    assert.equal(current.records.length, 40); assert.equal(engine(current).length, 0); assert.equal(before.records.length, 40); assert.equal(engine(before).length, 36); assert.equal(release.records.length, 0);
    assert.equal(current.samples[0].observations.length, 20); assert.equal(current.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(before.player, hash(record.beforePlayer));
}
assert.equal(read('assert-OFF').samples.length, 1); assert.equal(read('assert-OFF').records.length, 19); assert.equal(engine(read('assert-OFF')).length, record.observations.offEngineIntervals);
assert.equal(read('old-SDK-assert').records.length, 40); assert.equal(engine(read('old-SDK-assert')).length, 36); assert.deepEqual(read('old-SDK-assert').samples, read('assert-ON').samples);
let zeroIntervals = 80;
for (const [name, count] of Object.entries({ 'ids-ON': 114, 'builtin-ON': 126, 'pipeline-ON': 40, 'constructor-ON': 68, 'values-ON': 248, 'coordinate-ON': 124, 'camera-ON': 110, 'interpolation-ON': 298, 'static-ON': 416, 'defaults-ON': 34, 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name); zeroIntervals += count;
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe'));
    assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples, name);
}
assert.equal(read('ids-debug-ON').records.length, 114); assert.deepEqual(engine(read('ids-debug-ON')).map(row => row.operation), ['format-exec-override', 'format-exec-override']); zeroIntervals += 112;
assert.deepEqual(read('ids-debug-ON').samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/ids-debug-ON.json', 'utf8')).samples);
assert.equal(zeroIntervals, 2490); assert.equal(record.zeroIntervals, zeroIntervals);
assert.equal(engine(read('cache-ON')).length, 2); assert.deepEqual(read('cache-ON').samples, read('cache-Release').samples);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk);
    for (const source of result.sources) assert.equal(hash(source.path), source.sha256);
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.ok(stack.frames.diagnosticAssertFailure.bytes < 16384); assert.ok(stack.frames.current.bytes < 256); assert.ok(stack.frames.body.bytes < 32768);
assert.equal(record.gates.defaultAssertionFailureNative, true);
for (const gate of ['allDiagnosticsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_DIAGNOSTIC_ASSERT_VERIFIED assertionIntervals=80 builtinCameraIntervals=126 zeroIntervals=2490 legacySDKAssertionEngineIntervals=36 wholeFrameComplete=false');
