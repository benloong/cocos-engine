'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-jit-cleanup.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(record.directory, name + '.json'), 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, '08df488b17'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.directory + '/engine/cc.js'), record.nativeSDKHash);
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), '');
const overrides = JSON.parse(fs.readFileSync('cc.config.json')).moduleOverrides.filter(row => row.overrides['cocos/serialization/instantiate-jit.ts']);
assert.equal(overrides.length, 1); assert.equal(overrides[0].test, 'context.buildTimeConstants.NATIVE'); assert.equal(overrides[0].overrides['cocos/serialization/instantiate-jit.ts'], 'cocos/serialization/instantiate-jit.legacy.ts');
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(report.log, hash(report.logFile)); assert.equal(report.engineJS, name === 'cleanup-before-OFF' ? hash(record.oldSDK) : record.nativeSDKHash);
    const configuration = name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON';
    assert.equal(report.player, hash(record.previousDirectory + '/' + configuration + '/native-2d-m6-gpu.exe'));
}
const before = read('cleanup-before-OFF'), off = read('cleanup-OFF'), on = read('cleanup-ON');
assert.equal(before.samples.length, 2); assert.equal(off.samples.length, 2); assert.equal(on.samples.length, 2);
for (const sample of before.samples) {
    assert.equal(sample.cases[0].rootClean, false); assert.equal(sample.cases[0].sharedClean, false);
    assert.equal(sample.cases.find(row => row.name === 'recovery').error, 'ReferenceError: v1 is not defined');
    assert.equal(sample.cases.find(row => row.name === 'code-generation-cleanup').clean, false);
    assert.equal(sample.cases.find(row => row.name === 'function-coordinate').identity, false);
}
for (const report of [off, on, read('cleanup-Release')]) for (const sample of report.samples) {
    for (const row of sample.cases) {
        if (row.name === 'first-cleanup') assert.ok(row.rootClean && row.sharedClean);
        else if (row.name === 'recovery') { assert.equal(row.error, null); assert.ok(row.aliases && row.cycle && row.detached && row.value); }
        else if (row.name === 'function-coordinate') assert.ok(row.copied && row.identity && row.coordinates);
        else if (row.name === 'code-generation-recovery') assert.equal(row.copied, true);
        else assert.equal(row.clean, true);
    }
}
assert.equal(off.records.length, 32); assert.equal(engine(off).length, 32); assert.equal(on.records.length, 26); assert.equal(engine(on).length, 0); assert.deepEqual(read('cleanup-Release').samples, on.samples);
assert.equal(read('defaults-OFF').records.length, 17); assert.equal(engine(read('defaults-OFF')).length, 17); assert.equal(read('defaults-OFF').samples.length, 1);
const offDefaults = structuredClone(read('defaults-OFF').samples[0].results);
const onDefaults = structuredClone(read('defaults-ON').samples[0].results);
// Vec2 still has distinct public and lexical constructors on the ON path.
// Preserve that existing receiver difference explicitly instead of accepting it as parity.
for (const [name, offTrace, onTrace] of [
    ['vec2-static-override', ['vec2-static:3:true'], ['vec2-static:3:false']],
    ['vec2-static-getter', ['vec2-getter:true', 'vec2-call:3'], ['vec2-getter:false', 'vec2-call:3']],
]) {
    const offRow = offDefaults.find(row => row.name === name), onRow = onDefaults.find(row => row.name === name);
    assert.deepEqual(offRow.trace, offTrace); assert.deepEqual(onRow.trace, onTrace);
    offRow.trace = []; onRow.trace = [];
}
assert.deepEqual(offDefaults, onDefaults);
assert.deepEqual(read('defaults-Release').samples, read('defaults-ON').samples);
let zeroIntervals = on.records.length;
for (const [name, count] of Object.entries({ 'defaults-ON': 34, 'cpp-ON': 72, 'cpp-script-ON': 66, 'constructor-ON': 68, 'assert-ON': 40, 'ids-ON': 114 })) {
    const report = read(name); assert.equal(report.records.length, count); assert.equal(engine(report).length, 0, name); zeroIntervals += count;
    assert.deepEqual(report.samples, JSON.parse(fs.readFileSync(record.previousDirectory + '/' + name + '.json', 'utf8')).samples, name);
}
assert.equal(zeroIntervals, 420); assert.equal(record.zeroIntervals, zeroIntervals); assert.equal(engine(read('cache-ON')).length, 2);
assert.equal(record.gates.nativeOFFJitExceptionCleanup, true); assert.equal(record.gates.functionCoordinateIdentity, true);
for (const gate of ['wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[gate], false);
console.log('NATIVE_JIT_CLEANUP_VERIFIED staleMarkersCleared=true failedCodeGenerationRecovered=true functionIdentityPreserved=true OFFDefaultsPassed=true selectedNativeZeroIntervals=420 wholeFrameComplete=false');
