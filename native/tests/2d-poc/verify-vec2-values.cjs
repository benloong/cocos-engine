'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const record = JSON.parse(fs.readFileSync(process.argv[2] || 'docs/acceptance/native-2d-20261201/native-vec2-values.json', 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(record.directory + '/' + name + '.json', 'utf8'));
const engine = report => report.records.filter(row => row.scripts.some(script => script.url !== 'main.js'));
for (const file of [...record.sources, ...record.artifacts]) assert.equal(hash(file.path), file.sha256, file.path);
assert.equal(record.sourceBaseCommit, 'bbce303d25'); assert.equal(record.acceptedFullCohortCommit, '1a53408485');
assert.equal(hash('cocos/core/math/vec2.ts'), hash('cocos/core/math/vec2.legacy.ts'));
assert.equal(hash(record.webSDK), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
assert.equal(hash(record.nativeSDK), record.nativeSDKHash); assert.equal(hash(record.directory + '/engine/cc.js'), record.nativeSDKHash);
assert.equal(fs.readFileSync(record.directory + '/tsc.log', 'utf8'), '');
assert.match(fs.readFileSync(record.directory + '/format.log', 'utf8'), /clang-format version 12\.0\.1/);
const overrides = JSON.parse(fs.readFileSync('cc.config.json')).moduleOverrides.filter(row => row.overrides['cocos/core/math/vec2.ts']);
assert.equal(overrides.length, 1); assert.equal(overrides[0].test, 'context.buildTimeConstants.NATIVE'); assert.equal(overrides[0].overrides['cocos/core/math/vec2.ts'], 'cocos/core/math/vec2.jsb.ts');
const source = hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp');
for (const configuration of ['signed-ON', 'signed-OFF', 'ordinary-Release']) {
    const build = read(configuration + '/build-result'); assert.equal(build.exitCode, 0); assert.equal(build.sources[0].sha256, source); assert.ok(build.terminalChunk);
}
for (const [name, stem] of Object.entries(record.reportStems)) {
    const report = read(name); assert.equal(report.fixture, hash('native/tests/2d-poc/' + stem + '-fixture.js')); assert.equal(report.runner, hash('native/tests/2d-poc/run-' + stem + '.cjs'));
    assert.equal(report.log, hash(report.logFile)); assert.equal(report.engineJS, name === 'old-SDK-values' ? hash(record.oldSDK) : record.nativeSDKHash);
    const player = name.endsWith('-before') ? record.beforePlayer : record.directory + '/' + (name.endsWith('-OFF') ? 'signed-OFF' : name.endsWith('-Release') ? 'ordinary-Release' : 'signed-ON') + '/native-2d-m6-gpu.exe';
    assert.equal(report.player, hash(player));
}
const before = read('values-before'), on = read('values-ON'), off = read('values-OFF'), old = read('old-SDK-values');
assert.equal(before.records.length, 250); assert.equal(engine(before).length, 242); assert.equal(on.records.length, 250); assert.equal(engine(on).length, 0);
assert.equal(off.records.length, 125); assert.equal(engine(off).length, 121); assert.equal(old.records.length, 250); assert.equal(engine(old).length, 242);
assert.deepEqual(old.samples, before.samples); assert.deepEqual(read('values-Release').samples, on.samples);
assert.deepEqual(on.samples[0], off.samples[0]); assert.equal(on.samples.length, 2); assert.equal(off.samples.length, 1);
const previous = structuredClone(before.samples[0]), current = structuredClone(on.samples[0]);
const a = previous.results.find(row => row.name === 'public-receiver'), b = current.results.find(row => row.name === 'public-receiver');
assert.deepEqual(a.trace, ['static-get:false', ['static-call', false, 3, true, 0.25]]); assert.deepEqual(b.trace, ['static-get:true', ['static-call', true, 3, true, 0.25]]);
a.trace = b.trace = []; assert.deepEqual(previous, current);
assert.deepEqual(read('defaults-OFF').samples[0].results, read('defaults-ON').samples[0].results); assert.deepEqual(read('defaults-Release').samples, read('defaults-ON').samples);
const defaultBefore = structuredClone(read('defaults-before').samples), defaultAfter = structuredClone(read('defaults-ON').samples);
for (let i = 0; i < defaultBefore.length; ++i) for (const [name, oldTrace, newTrace] of [
    ['vec2-static-override', ['vec2-static:3:false'], ['vec2-static:3:true']], ['vec2-static-getter', ['vec2-getter:false', 'vec2-call:3'], ['vec2-getter:true', 'vec2-call:3']],
]) {
    const beforeRow = defaultBefore[i].results.find(row => row.name === name), afterRow = defaultAfter[i].results.find(row => row.name === name);
    assert.deepEqual(beforeRow.trace, oldTrace); assert.deepEqual(afterRow.trace, newTrace); beforeRow.trace = afterRow.trace = [];
}
assert.deepEqual(defaultBefore, defaultAfter);
assert.deepEqual(read('constructor-Release').samples, read('constructor-ON').samples);
assert.deepEqual(read('constructor-OFF').samples[0], { ...read('constructor-ON').samples[0], native: false });
let zeroIntervals = 0;
for (const [name, count] of Object.entries(record.zeroReports)) { const r = read(name); assert.equal(r.records.length, count); assert.equal(engine(r).length, 0, name); zeroIntervals += count; }
assert.equal(zeroIntervals, record.zeroIntervals); assert.equal(engine(read('cache-ON')).length, 2);
for (const name of ['cache-ON', 'cpp-ON', 'cpp-script-ON', 'properties-ON', 'coordinate-ON', 'camera-ON', 'factories-ON', 'components-ON']) {
    const previous = JSON.parse(fs.readFileSync(record.previousSamples[name], 'utf8')).samples, current = structuredClone(read(name).samples);
    if (name === 'factories-ON') for (let i = 0; i < previous.length; ++i) {
        const before = previous[i].results.find(row => row.name === 'parent-Sprite._fillCenter'), after = current[i].results.find(row => row.name === 'parent-Sprite._fillCenter');
        assert.deepEqual(before.trace, [['parent', false], ['parent', false]]); assert.deepEqual(after.trace, [['parent', true], ['parent', true]]);
        before.trace = after.trace = [];
    }
    assert.deepEqual(current, previous, name);
}
const stack = read('stack'); assert.equal(stack.source, source); assert.ok(stack.frames.runBody.bytes < 32768 && stack.frames.vec2ConstructorCall.bytes < 4096); assert.equal(stack.fullCallStackAccepted, false);
assert.equal(record.gates.vec2ComparisonNative, true); assert.equal(record.gates.publicVec2EqualsReceiver, true);
const cleanup = JSON.parse(fs.readFileSync(record.cleanup.report)), entries = fs.readFileSync(record.cleanup.journal, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
assert.equal(cleanup.dryRun, false); assert.equal(entries.length, 4469); assert.equal(entries.reduce((sum, row) => sum + row.bytes, 0), 7650690162);
assert.equal(cleanup.matchedFiles, record.cleanup.matchedFiles); assert.equal(cleanup.matchedBytes, record.cleanup.matchedBytes);
const referenceHashes = new Map(), buildRoot = path.resolve('native/tests/2d-poc/build') + path.sep;
for (const row of entries) {
    assert.ok(path.resolve(row.path).startsWith(buildRoot)); assert.equal(path.extname(row.path), '.dll'); assert.equal(fs.existsSync(row.path), false);
    if (!referenceHashes.has(row.reference)) referenceHashes.set(row.reference, hash(row.reference));
    assert.equal(referenceHashes.get(row.reference).toUpperCase(), row.sha256.toUpperCase());
}
for (const name of ['allVec2APIsNative', 'wholeFrameComplete', 'nativePrefabComplete', 'fullWindowsCurrentCohort', 'sevenConfigurationRollback', 'startupStability', 'performanceAccepted', 'otherPlatforms']) assert.equal(record.gates[name], false);
console.log('NATIVE_VEC2_VALUES_VERIFIED selectedNativeZeroIntervals=' + zeroIntervals + ' publicReceiverUnified=true oldSDKCompatible=true wholeFrameComplete=false');
