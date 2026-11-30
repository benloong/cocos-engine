'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-component-default-factories.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '7c3b7a7ebf'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const sdk = hash(record.directory + '/data/src/cocos-js/cc.js'); assert.equal(sdk, record.nativeSDK);
assert.equal(hash(record.oldSDK), 'a9526e75a8f9f529b0fa275a9ba1ee89b233f528e267de68360cf4c00797bf64');
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
const before = read('factories-before'), current = read('factories-ON'), release = read('factories-Release');
assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, before.samples);
assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 103);
assert.deepEqual({ ...current.samples[0], restarted: true }, current.samples[1]);
assert.equal(before.records.length, 206); assert.equal(engine(before).length, 98);
assert.equal(current.records.length, 206); assert.equal(engine(current).length, 0); assert.equal(release.records.length, 0);
assert.equal(current.samples[0].results.filter(row => row.default).length, 18);
for (const sample of current.samples) {
    assert.equal(sample.results.filter(row => row.name.startsWith('throw-')).length, 18);
    assert.ok(sample.results.some(row => row.name.startsWith('throw-') && row.threw));
    assert.ok(sample.results.some(row => row.name.startsWith('throw-') && !row.threw));
    assert.equal(sample.results.filter(row => row.name.startsWith('parent-')).length, 4);
    assert.equal(sample.results.filter(row => row.name.startsWith('constant-getter-')).length, 3);
}
for (const [name, player] of [['factories-before', record.beforePlayer], ['factories-ON', record.directory + '/signed-ON/native-2d-m6-gpu.exe'], ['factories-Release', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe']]) {
    const report = read(name); assert.equal(report.player, hash(player)); assert.equal(report.engineJS, sdk);
    assert.equal(report.fixture, hash('native/tests/2d-poc/component-default-factories-fixture.js'));
    assert.equal(report.runner, hash('native/tests/2d-poc/run-component-default-factories.cjs')); assert.equal(report.log, hash(report.logFile));
}
let zeroIntervals = current.records.length;
for (const [name, count] of Object.entries({ 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk);
    assert.equal(report.log, hash(report.logFile)); zeroIntervals += count;
}
assert.equal(zeroIntervals, 720); assert.equal(record.zeroIntervals, zeroIntervals);
const cacheBefore = read('cache-before'), cache = read('cache-ON');
assert.deepEqual(cache.samples, cacheBefore.samples); assert.deepEqual(cache.samples, read('cache-Release').samples);
assert.equal(cache.records.length, 64); assert.equal(engine(cacheBefore).length, 6); assert.equal(engine(cache).length, 4);
assert.deepEqual(engine(cache).map(row => row.operation), ['redirect-defaults', 'builtins-copy', 'redirect-defaults', 'builtins-copy']);
for (const row of cache.records.filter(row => row.operation === 'builtins-compile')) assert.equal(engine({ records: [row] }).length, 0);
for (const [index, row] of cache.records.entries()) if (row.operation !== 'builtins-compile') assert.deepEqual(row, cacheBefore.records[index]);
const legacy = read('cache-old-sdk'); assert.equal(legacy.engineJS, hash(record.oldSDK)); assert.equal(engine(legacy).length, 6);
assert.deepEqual(legacy.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/cache-ON.json', 'utf8')).samples);
const defaults = read('defaults-ON'); assert.equal(defaults.records.length, 34); assert.equal(engine(defaults).length, 8);
assert.deepEqual(defaults.samples, JSON.parse(fs.readFileSync(record.defaultsBaseline + '/defaults-ON.json', 'utf8')).samples);
for (const name of ['cpp-ON', 'cpp-script-ON', 'components-ON']) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(record.sourceBaseline + '/' + name + '.json', 'utf8')).samples);
for (const [name, baseline] of [['ownership-ON', 'plan-ownership-ON'], ['owner-ON', 'owner-ON']]) {
    const report = read(name); assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.sourceBaseline + '/' + baseline + '.json', 'utf8')).samples);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk); assert.equal(report.log, hash(report.logFile));
}
assert.equal(read('widgets-OFF').native, false); assert.equal(read('widgets-OFF').vmRuns, 1);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368); assert.equal(stack.frames.cloneDefaultValue.bytes, 224);
for (const gate of ['wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
console.log('NATIVE_COMPONENT_DEFAULT_FACTORIES_VERIFIED factories=18 zeroIntervals=720 oldFactoryEngineIntervals=98 newFactoryEngineIntervals=0 cacheResidualIntervals=4 wholeFrameComplete=false');
