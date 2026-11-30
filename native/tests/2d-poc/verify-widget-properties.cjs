'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-widget-properties.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '15518f1714'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
const sdk = hash(record.directory + '/data/src/cocos-js/cc.js');
assert.equal(sdk, 'a9526e75a8f9f529b0fa275a9ba1ee89b233f528e267de68360cf4c00797bf64');
assert.equal(hash(record.directory + '/rebuilt-sdk/cc.js'), sdk);
assert.equal(hash(record.oldSDK), '4ff2a08f0c7ab9a6f9126e51aae25ad62e8f9b83d565b2c076d2a865c9813308');
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
const before = read('properties-before'), current = read('properties-ON'), release = read('properties-Release'), legacy = read('properties-old-sdk'), off = read('properties-OFF');
for (const report of [current, release, legacy]) assert.deepEqual(report.samples, before.samples);
assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 169); assert.equal(current.samples[0].shapes.length, 33);
assert.deepEqual({ ...current.samples[0], restarted: true }, current.samples[1]);
assert.equal(before.records.length, 338); assert.equal(engine(before).length, 334);
assert.equal(current.records.length, 338); assert.equal(engine(current).length, 0);
assert.equal(legacy.records.length, 338); assert.equal(engine(legacy).length, 304);
assert.equal(release.records.length, 0); assert.equal(off.samples.length, 1); assert.equal(off.records.length, 19); assert.equal(engine(off).length, 17);
assert.deepEqual(off.samples[0].results.at(-1), current.samples[0].results.at(-1));
const equalityReports = [
    ['properties-before', record.beforePlayer], ['properties-ON', record.directory + '/signed-ON/native-2d-m6-gpu.exe'],
    ['properties-Release', record.directory + '/ordinary-Release/native-2d-m6-gpu.exe'], ['properties-old-sdk', record.directory + '/signed-ON/native-2d-m6-gpu.exe'],
    ['properties-OFF', record.directory + '/signed-OFF/native-2d-m6-gpu.exe'],
];
for (const [name, player] of equalityReports) {
    const report = read(name);
    assert.equal(report.player, hash(player)); assert.equal(report.engineJS, name === 'properties-old-sdk' ? hash(record.oldSDK) : sdk);
    assert.equal(report.fixture, hash('native/tests/2d-poc/widget-properties-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-widget-properties.cjs'));
    assert.equal(report.log, hash(report.logFile));
}
let zeroIntervals = current.records.length;
for (const [name, count] of Object.entries({ 'renderer-ON': 170, 'sprite-ON': 320, 'restoration-ON': 186, 'cpp-ON': 72, 'cpp-script-ON': 66, 'colors-ON': 74 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name);
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe')); assert.equal(report.engineJS, sdk);
    assert.equal(report.log, hash(report.logFile)); zeroIntervals += count;
}
const operations = read('widget-operations-ON'); assert.equal(operations.records.length, 26); assert.equal(engine(operations).length, 0); zeroIntervals += 26;
assert.equal(zeroIntervals, 1252);
const cacheBefore = read('cache-before'), cache = read('cache-ON');
assert.deepEqual(cache.samples, cacheBefore.samples); assert.deepEqual(cache.samples, read('cache-Release').samples);
assert.equal(cache.records.length, 64); assert.equal(engine(cache).length, 6);
const functions = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions);
let reducedIntervals = 0;
const removed = new Set([987994, 988106, 988759, 2157249]);
for (const [index, row] of cache.records.entries()) {
    const previous = functions(cacheBefore.records[index]), remaining = previous.filter(fn => !removed.has(fn.ranges[0].startOffset));
    assert.deepEqual(functions(row), remaining, row.operation); if (remaining.length !== previous.length) ++reducedIntervals;
}
assert.equal(reducedIntervals, 4);
const components = read('components-ON'); assert.equal(components.records.length, 38); assert.equal(engine(components).length, 2);
assert.ok(engine(components).every(row => row.operation === 'native-types'));
for (const name of ['cpp-ON', 'cpp-script-ON', 'components-ON']) assert.deepEqual(read(name).samples, JSON.parse(fs.readFileSync(path.join(record.previousDirectory, name + '.json'), 'utf8')).samples);
for (const name of ['widgets-ON', 'composite-ON']) {
    const previous = JSON.parse(fs.readFileSync(path.join(record.previousDirectory, name + '.json'), 'utf8')), actual = read(name);
    for (const key of Object.keys(actual)) if (!['player', 'engineJS', 'layoutExecution'].includes(key)) assert.deepEqual(actual[key], previous[key], name + '.' + key);
}
const layout = read('composite-ON').layoutExecution.records;
assert.equal(layout.length, 8); assert.equal(layout.filter(row => row.scripts.some(script => script.url !== 'main.js')).length, 0);
zeroIntervals += layout.length; assert.equal(zeroIntervals, 1260); assert.equal(record.zeroIntervals, zeroIntervals);
assert.equal(layout.flatMap(row => row.scripts.filter(script => script.url === 'main.js').flatMap(script => script.functions.filter(fn => fn.functionName === 'onSize'))).length, 2);
const constructorBefore = read('constructor-before-result');
assert.notEqual(constructorBefore.exitCode, 0); assert.equal(constructorBefore.expectedFailure, 'setter prototype constructor identity');
assert.equal(constructorBefore.player, hash(record.directory + '/pre-constructor-fix/native-2d-m6-gpu.exe'));
assert.equal(constructorBefore.fixture, hash('native/tests/2d-poc/widget-properties-fixture.js'));
assert.match(fs.readFileSync(record.directory + '/runner-properties-pre-fix.log', 'utf8'), /WIDGET_PROPERTIES_FAILED Error: setter prototype constructor identity/);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'));
assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368);
for (const gate of ['wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false, gate);
console.log('NATIVE_WIDGET_PROPERTIES_VERIFIED zeroIntervals=1260 oldPropertyEngineIntervals=334 newPropertyEngineIntervals=0 cacheResidualIntervals=6 wholeFrameComplete=false');
