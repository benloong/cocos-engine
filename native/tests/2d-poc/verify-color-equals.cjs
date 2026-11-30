'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const recordPath = process.argv[2] || 'docs/acceptance/native-2d-20261201/native-color-equals.json';
const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '8f7244ad77');
assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const sdk = '4ff2a08f0c7ab9a6f9126e51aae25ad62e8f9b83d565b2c076d2a865c9813308';
assert.equal(hash(record.nativeSDK), sdk);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const engineRecords = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
const compareSamples = (first, second) => assert.deepEqual(first.samples, second.samples);
const before = read('equals-before'), current = read('equals-ON'), release = read('equals-Release'), off = read('equals-OFF');
compareSamples(before, current); compareSamples(before, release);
assert.equal(current.samples.length, 2); assert.equal(off.samples.length, 1);
assert.deepEqual({ ...current.samples[0], native: false }, off.samples[0]);
for (const report of [before, current]) assert.equal(report.records.length, 74);
assert.equal(engineRecords(before).length, 72); assert.equal(engineRecords(current).length, 0);
assert.equal(release.records.length, 0); assert.equal(off.records.length, 37);
assert.equal(engineRecords(off).length, 36);
const reports = [
    ['equals-before', 'color-equals-fixture.js', 'run-color-equals.cjs', record.beforePlayer],
    ['equals-ON', 'color-equals-fixture.js', 'run-color-equals.cjs', record.directory + '/signed-ON/native-2d-m6-gpu.exe'],
    ['equals-Release', 'color-equals-fixture.js', 'run-color-equals.cjs', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe'],
    ['equals-OFF', 'color-equals-fixture.js', 'run-color-equals.cjs', record.directory + '/signed-OFF/native-2d-m6-gpu.exe'],
];
for (const [name, fixture, runner, player] of reports) {
    const report = read(name);
    assert.equal(report.player, hash(player)); assert.equal(report.engineJS, sdk);
    assert.equal(report.fixture, hash('native/tests/2d-poc/' + fixture)); assert.equal(report.runner, hash('native/tests/2d-poc/' + runner));
    assert.equal(report.log, hash(report.logFile));
}
const zeroReports = { 'constructors-ON': 122, 'views-ON': 68, 'views-getter-ON': 68, 'bindings-ON': 40, 'pointer-ON': 38,
    'fields-ON': 28, 'prefab-script-ON': 50, 'cpp-ON': 72, 'cpp-script-ON': 66 };
let zeroIntervals = current.records.length;
for (const [name, count] of Object.entries(zeroReports)) {
    const report = read(name);
    assert.equal(report.records.length, count, name); assert.equal(engineRecords(report).length, 0, name);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk);
    zeroIntervals += count;
}
const oldConstructors = read('constructors-OFF'), constructors = read('constructors-ON');
assert.equal(oldConstructors.samples.length, 1);
assert.deepEqual({ ...constructors.samples[0], native: false }, oldConstructors.samples[0]);
for (const name of [...Object.keys(zeroReports), 'cache-ON', 'cache-Release', 'cpp-Release', 'constructors-OFF']) {
    const report = read(name);
    assert.equal(report.engineJS, sdk);
    if (report.logFile && report.log) assert.equal(report.log, hash(report.logFile), name);
}
for (const name of ['cpp-ON', 'cpp-script-ON', 'fields-ON', 'prefab-script-ON', 'cache-ON']) {
    compareSamples(read(name), JSON.parse(fs.readFileSync(path.join(record.previousDirectory, name + '.json'), 'utf8')));
}
const oldCache = JSON.parse(fs.readFileSync(path.join(record.previousDirectory, 'cache-ON.json'), 'utf8')), cache = read('cache-ON');
assert.equal(engineRecords(cache).length, 6); assert.equal(cache.records.length, 64);
compareSamples(cache, read('cache-Release')); compareSamples(read('cpp-ON'), read('cpp-Release'));
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions);
let reducedIntervals = 0;
for (const [index, row] of cache.records.entries()) {
    const previous = functions(oldCache.records[index]), actual = functions(row);
    const remaining = previous.filter(fn => fn.ranges[0].startOffset !== 206661);
    assert.deepEqual(actual, remaining, row.operation);
    if (previous.length !== remaining.length) ++reducedIntervals;
}
assert.equal(reducedIntervals, 4);
for (const [configuration, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, configuration), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack');
assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27304);
for (const gate of ['wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
assert.equal(record.zeroIntervals, zeroIntervals);
console.log('NATIVE_COLOR_EQUALS_VERIFIED zeroIntervals=' + zeroIntervals + ' oldEqualsEngineIntervals=72 newEqualsEngineIntervals=0 cacheResidualIntervals=6 wholeFrameComplete=false');
