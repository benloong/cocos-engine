'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-vec3-cache-owner.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '279b0f6e69'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name);
    assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js'));
    assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(report.engineJS, record.nativeSDKHash); assert.equal(report.log, hash(report.logFile));
}
const expected = [['both-retained', true, true], ['replaced', true, true], ['signed-retained', true, false], ['released', false, false]];
const baseline = [['both-retained', true, true], ['replaced', true, true], ['signed-retained', true, true], ['released', true, true]];
for (const [name, player, states, samples] of [
    ['owner-before', record.beforePlayer, baseline, 2], ['owner-heap-before', record.directory + '/heap-before/native-2d-m6-gpu.exe', baseline, 2],
    ['owner-ON', record.directory + '/signed-ON/native-2d-m6-gpu.exe', expected, 2], ['owner-Release', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe', expected, 2], ['owner-OFF', record.directory + '/signed-OFF/native-2d-m6-gpu.exe', expected, 1],
]) {
    const report = read(name); assert.equal(report.samples.length, samples); assert.equal(report.records.length, 0);
    assert.equal(report.player, hash(player)); assert.equal(report.engineJS, record.nativeSDKHash); assert.equal(report.log, hash(report.logFile));
    assert.equal(report.fixture, hash('native/tests/2d-poc/vec3-cache-owner-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-vec3-cache-owner.cjs'));
    for (const sample of report.samples) assert.deepEqual(sample.states, states, name);
}
const before = read('heap-before-paths'); assert.equal(before.targets.length, 2);
for (const target of before.targets) { assert.equal(target.reachable, true); assert.ok(target.path.some(step => step.via === 'vectorDescriptors')); assert.ok(target.path.some(step => step.name === '(Global handles)')); }
const retained = read('signed-retained-paths'); assert.deepEqual(retained.targets.map(target => target.marker), ['VEC3_CACHE_SIGNED']);
assert.ok(retained.targets[0].path.some(step => step.via === 'signed')); assert.ok(!retained.targets[0].path.some(step => step.via === 'vectorDescriptors'));
for (const name of ['released-paths', 'release-paths', 'off-paths']) assert.deepEqual(read(name).targets, []);
for (const name of ['heap-before-paths', 'signed-retained-paths', 'released-paths', 'release-paths', 'off-paths']) { const report = read(name); assert.equal(hash(report.snapshotFile), report.sha256); }
let zeroIntervals = 0;
for (const [name, count] of Object.entries({ 'coordinate-ON': 124, 'camera-ON': 110, 'interpolation-ON': 298, 'static-ON': 416, 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name); zeroIntervals += count;
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, record.nativeSDKHash); assert.equal(report.log, hash(report.logFile));
    if (['coordinate-ON', 'camera-ON'].includes(name)) assert.deepEqual(report.samples, read(name.replace('-ON', '-before')).samples);
    else {
        const previous = JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8'));
        const normalized = report => name === 'interpolation-ON' ? report.samples.map(sample => ({ ...sample, results: sample.results.slice(0, -1) })) : report.samples;
        assert.deepEqual(normalized(report), normalized(previous));
    }
}
const off = read('coordinate-OFF'); assert.equal(off.records.length, 62); assert.equal(engine(off).length, 62); assert.deepEqual(off.samples[0].results, read('coordinate-ON').samples[0].results);
const values = read('values-ON'); assert.equal(values.records.length, 248); assert.deepEqual(engine(values).map(row => row.operation), ['direct-constructor', 'direct-constructor']); zeroIntervals += 246;
assert.equal(zeroIntervals, 1914); assert.equal(record.zeroIntervals, zeroIntervals);
for (const [name, count] of [['cache-ON', 4], ['defaults-ON', 6]]) { const report = read(name); assert.equal(engine(report).length, count); assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples); }
assert.deepEqual(read('cache-ON').samples, read('cache-Release').samples);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.sources.length, 3);
    for (const source of result.sources) assert.equal(hash(source.path), source.sha256);
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368); assert.equal(stack.frames.coordinates.bytes, 568);
assert.equal(record.gates.cacheCollectionAfterMethodRemoval, true);
for (const gate of ['directVec3ConstructorNative', 'allVec3APIsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
console.log('NATIVE_VEC3_CACHE_OWNER_VERIFIED independentRetention=true removedFunctionsCollected=true heapTargetsAfterRelease=0 zeroIntervals=1914 wholeFrameComplete=false');
