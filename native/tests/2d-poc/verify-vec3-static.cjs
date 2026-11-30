'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-vec3-static.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '6da7daef67'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const sdk = hash(record.nativeSDK); assert.equal(sdk, record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
const before = read('static-before'), current = read('static-ON'), release = read('static-Release'), off = read('static-OFF');
assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, before.samples); assert.deepEqual(off.samples, [current.samples[0]]);
assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 208); assert.equal(current.samples[0].shapes.length, 17);
assert.deepEqual({ ...current.samples[0], restarted: true }, current.samples[1]);
assert.equal(before.records.length, 416); assert.equal(engine(before).length, 394); assert.equal(current.records.length, 416); assert.equal(engine(current).length, 0);
assert.equal(release.records.length, 0); assert.equal(off.records.length, 208); assert.equal(engine(off).length, 208);
for (const [name, player] of [['static-before', record.beforePlayer], ['static-ON', record.directory + '/signed-ON/native-2d-m6-gpu.exe'], ['static-Release', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe'], ['static-OFF', record.directory + '/signed-OFF/native-2d-m6-gpu.exe']]) {
    const report = read(name); assert.equal(report.player, hash(player)); assert.equal(report.engineJS, sdk); assert.equal(report.log, hash(report.logFile));
    assert.equal(report.fixture, hash('native/tests/2d-poc/vec3-static-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-vec3-static.cjs'));
}
let zeroIntervals = current.records.length;
for (const [name, count] of Object.entries({ 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk); assert.equal(report.log, hash(report.logFile));
    assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples); zeroIntervals += count;
}
const values = read('values-ON'); assert.equal(values.records.length, 248); assert.deepEqual(engine(values).map(row => row.operation), ['direct-constructor', 'direct-constructor']);
assert.deepEqual(values.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/values-ON.json', 'utf8')).samples); zeroIntervals += 246;
assert.equal(zeroIntervals, 1382); assert.equal(record.zeroIntervals, zeroIntervals);
for (const [name, count] of [['cache-ON', 4], ['defaults-ON', 6]]) {
    const report = read(name); assert.equal(engine(report).length, count); assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples);
}
assert.deepEqual(read('cache-ON').samples, read('cache-Release').samples);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk);
    for (const source of result.sources) assert.equal(hash(source.path), source.sha256);
    assert.equal(result.sources.length, 3);
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368);
for (const gate of ['directVec3ConstructorNative', 'allVec3APIsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
console.log('NATIVE_VEC3_STATIC_VERIFIED migratedMethods=16 staticIntervals=416 zeroIntervals=1382 directConstructorEngineIntervals=2 wholeFrameComplete=false');
