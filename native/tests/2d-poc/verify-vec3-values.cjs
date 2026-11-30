'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-vec3-values.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'ad9dd3a7b2'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const sdk = hash(record.directory + '/data/src/cocos-js/cc.js'); assert.equal(sdk, record.nativeSDK);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
const before = read('values-before'), current = read('values-ON'), release = read('values-Release'), off = read('values-OFF');
assert.deepEqual(before.samples, current.samples); assert.deepEqual(before.samples, release.samples);
assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 124); assert.equal(current.samples[0].shapes.length, 6);
assert.deepEqual({ ...current.samples[0], restarted: true }, current.samples[1]); assert.deepEqual(off.samples, [current.samples[0]]);
assert.equal(before.records.length, 248); assert.equal(engine(before).length, 218); assert.equal(current.records.length, 248);
assert.deepEqual(engine(current).map(row => row.operation), ['direct-constructor', 'direct-constructor']);
for (const row of engine(current)) assert.deepEqual(row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => fn.functionName)), ['ValueType', 'Vec3']);
assert.equal(release.records.length, 0); assert.equal(off.records.length, 124); assert.equal(engine(off).length, 124);
const valueReports = [['values-before', record.beforePlayer], ['values-ON', record.directory + '/signed-ON/native-2d-m6-gpu.exe'], ['values-Release', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe'], ['values-OFF', record.directory + '/signed-OFF/native-2d-m6-gpu.exe']];
for (const [name, player] of valueReports) {
    const report = read(name); assert.equal(report.player, hash(player)); assert.equal(report.engineJS, sdk); assert.equal(report.log, hash(report.logFile));
    assert.equal(report.fixture, hash('native/tests/2d-poc/vec3-values-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-vec3-values.cjs'));
}
let zeroIntervals = current.records.length - engine(current).length;
for (const [name, count] of Object.entries({ 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk); assert.equal(report.log, hash(report.logFile)); zeroIntervals += count;
    assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples);
}
assert.equal(zeroIntervals, 966); assert.equal(record.zeroIntervals, zeroIntervals);
for (const [prefix, count] of [['cache', 4], ['defaults', 6]]) {
    const previous = read(prefix + '-before'), actual = read(prefix + '-ON'); assert.deepEqual(actual.samples, previous.samples); assert.equal(engine(actual).length, count);
    if (prefix === 'cache') { assert.equal(engine(previous).length, 4); assert.deepEqual(actual.samples, read('cache-Release').samples); }
    else assert.equal(engine(previous).length, 8);
}
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368);
for (const gate of ['directVec3ConstructorNative', 'allVec3APIsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
console.log('NATIVE_VEC3_VALUES_VERIFIED migratedAndRegressionZeroIntervals=966 directConstructorEngineIntervals=2 cacheResidualIntervals=4 otherDefaultResidualIntervals=6 wholeFrameComplete=false');
