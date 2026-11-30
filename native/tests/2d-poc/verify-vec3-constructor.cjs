'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-vec3-constructor.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '514af39277'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.directory + '/engine/cc.js'), record.nativeSDKHash);
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), '');
assert.match(fs.readFileSync(record.directory + '/sdk.log', 'utf8'), /M6_GPU_ENGINE_READY/);
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(hash('cocos/core/math/vec3.legacy.ts'), hash('cocos/core/math/vec3.ts'));
const failedDefaults = JSON.parse(fs.readFileSync(record.directory + '/failed-proxy-parent/default-lexical-receiver.json', 'utf8'));
assert.equal(hash(failedDefaults.logFile), failedDefaults.log);
assert.ok(failedDefaults.samples[0].results.find(row => row.name === 'static-equals-override').trace.every(value => value === 'static:3:false'));
assert.ok(read('defaults-ON').samples[0].results.find(row => row.name === 'static-equals-override').trace.every(value => value === 'static:3:true'));
const configuration = JSON.parse(fs.readFileSync('cc.config.json', 'utf8'));
const overrides = configuration.moduleOverrides.filter(row => row.overrides['cocos/core/math/vec3.ts']);
assert.equal(overrides.length, 1); assert.equal(overrides[0].test, 'context.buildTimeConstants.NATIVE'); assert.equal(overrides[0].overrides['cocos/core/math/vec3.ts'], 'cocos/core/math/vec3.jsb.ts');
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(report.log, hash(report.logFile)); assert.equal(report.engineJS, name === 'old-SDK-values' ? hash(record.oldSDK) : record.nativeSDKHash);
}
const before = read('constructor-before'), current = read('constructor-ON'), release = read('constructor-Release'), off = read('constructor-OFF');
assert.deepEqual(current.samples, before.samples); assert.deepEqual(release.samples, before.samples); assert.deepEqual(off.samples, [current.samples[0]]);
assert.equal(current.samples.length, 2); assert.equal(current.samples[0].observations.length, 34); assert.equal(current.records.length, 68); assert.equal(engine(current).length, 0);
assert.equal(before.records.length, 68); assert.equal(engine(before).length, 56); assert.equal(release.records.length, 0); assert.equal(off.records.length, 34);
assert.equal(engine(off).length, record.observations.offConstructorEngineIntervals);
for (const name of ['constructor-before', 'values-before']) assert.equal(read(name).player, hash(record.beforePlayer));
const values = read('values-ON'); assert.equal(values.records.length, 248); assert.equal(engine(values).length, 0); assert.deepEqual(values.samples, read('values-before').samples);
assert.deepEqual(engine(read('values-before')).map(row => row.operation), ['direct-constructor', 'direct-constructor']);
assert.deepEqual(engine(read('old-SDK-values')).map(row => row.operation), ['direct-constructor', 'direct-constructor']);
const expected = [['both-retained', true, true], ['replaced', true, true], ['signed-retained', true, false], ['released', false, false]];
for (const name of ['owner-ON', 'owner-Release', 'owner-OFF']) for (const sample of read(name).samples) assert.deepEqual(sample.states, expected);
let zeroIntervals = 68 + 248;
for (const [name, count] of Object.entries({ 'coordinate-ON': 124, 'camera-ON': 110, 'interpolation-ON': 298, 'static-ON': 416, 'factories-ON': 206, 'components-ON': 38, 'cpp-ON': 72, 'cpp-script-ON': 66, 'properties-ON': 338 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name); zeroIntervals += count;
    assert.equal(report.player, hash(record.directory + '/signed-ON/native-2d-m6-gpu.exe'));
    const previous = JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')); assert.deepEqual(report.samples, previous.samples, name);
}
assert.equal(zeroIntervals, 1984); assert.equal(record.zeroIntervals, zeroIntervals);
for (const [name, count] of [['cache-ON', record.observations.cacheResidualIntervals], ['defaults-ON', record.observations.otherDefaultResidualIntervals]]) {
    const report = read(name); assert.equal(engine(report).length, count); assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples);
}
assert.deepEqual(read('cache-ON').samples, read('cache-Release').samples);
for (const [name, enabled] of [['signed-ON', 'ON'], ['ordinary-Release', 'ON'], ['signed-OFF', 'OFF']]) {
    const directory = path.join(record.directory, name), result = JSON.parse(fs.readFileSync(path.join(directory, 'build-result.json'), 'utf8'));
    assert.equal(result.exitCode, 0); assert.ok(result.terminalChunk); assert.equal(result.sources.length, 1);
    for (const source of result.sources) assert.equal(hash(source.path), source.sha256);
    const cache = fs.readFileSync(path.join(directory, 'CMakeCache.txt'), 'utf8');
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':[^=]+=' + enabled + '\\r?$', 'm'));
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
}
const stack = read('stack'); assert.equal(stack.source, hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp')); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27368); assert.equal(stack.frames.vec3Value.bytes, 520);
for (const gate of ['directVec3ConstructorNative', 'nativeModuleImportsUnified', 'cacheCollectionAfterMethodRemoval']) assert.equal(record.gates[gate], true);
for (const gate of ['allVec3APIsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_VEC3_CONSTRUCTOR_VERIFIED constructorIntervals=68 valuesIntervals=248 zeroIntervals=1984 legacySDKDirectConstructorEngineIntervals=2 wholeFrameComplete=false');
