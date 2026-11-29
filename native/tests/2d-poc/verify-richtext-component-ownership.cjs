'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/richtext-component-ownership'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-richtext-component-ownership-checkpoint.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name));
const evidence = [];
const retain = file => {
    const resolved = path.resolve(file);
    evidence.push({ path: resolved, sha256: hash(resolved) });
};
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges.some(range => range.count > 0)).map(fn => ({ url: script.url, ...fn })));
const fingerprint = read('sdk-fingerprint.json');
const sdk = path.join(phase, 'data/src/cocos-js/cc.js');
assert.equal(hash(sdk), fingerprint.sha256);
assert.equal(hash(path.join(phase, 'engine/cc.js')), fingerprint.sha256);
const players = {};
for (const [name, api, director, instrumented] of [
    ['signed-ON', true, true, true], ['signed-OFF', false, false, true], ['components-only', true, false, true],
    ['release-ON', true, true, false], ['release-OFF', false, false, false], ['release-ON-return', true, true, false],
]) {
    const file = path.join(phase, name, 'native-2d-m6-gpu.exe');
    const cache = fs.readFileSync(path.join(phase, name, 'CMakeCache.txt'), 'utf8');
    const value = flag => new RegExp('^' + flag + ':[^=]+=(.*)$', 'm').exec(cache)?.[1].trim();
    assert.equal(value('CC_NATIVE_COMPONENT_API'), api ? 'ON' : 'OFF', name);
    assert.equal(value('CC_NATIVE_DIRECTOR'), director ? 'ON' : 'OFF', name);
    assert.match(value('CMAKE_CXX_FLAGS_RELEASE'), /\/O2.*\/DNDEBUG/);
    assert.equal(value('CMAKE_CXX_FLAGS_RELEASE').includes('RECORD_JSB_INVOKING'), instrumented, name);
    players[name] = { sha256: hash(file), api, director, instrumented };
    retain(path.join(phase, name, 'CMakeCache.txt'));
    retain(path.join(phase, name, 'build.log'));
}
function measured(name, player, count, expectedSDK = fingerprint.sha256) {
    const report = read(name + '.json');
    assert.equal(report.player, players[player].sha256, name);
    assert.equal(report.engineJS, expectedSDK, name);
    assert.equal(report.records.length, count, name);
    retain(path.join(phase, name + '.json'));
    if (report.logFile) {
        assert.equal(hash(report.logFile), report.log, name);
        assert.doesNotMatch(fs.readFileSync(report.logFile, 'utf8'), /RICHTEXT_OWNERSHIP_FAILED|FRAME_COVERAGE_ERROR/);
        retain(report.logFile);
    }
    return report;
}
const owner = measured('ownership-signed-ON', 'signed-ON', 32);
const componentOnly = measured('ownership-components-only', 'components-only', 32);
assert.equal(owner.samples.length, 2);
assert.deepEqual(owner.samples, componentOnly.samples);
const oldSDK = measured('ownership-old-sdk', 'signed-ON', 32, 'd478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08');
assert.deepEqual(owner.samples, oldSDK.samples);
for (const [name, player] of [['ownership-release-ON', 'release-ON'], ['ownership-release-ON-return', 'release-ON-return']]) {
    const release = measured(name, player, 0);
    assert.equal(release.coverageObserved, false);
    assert.deepEqual(release.samples, owner.samples);
}
const releaseOFF = measured('public-release-OFF', 'release-OFF', 0);
const signedOFF = measured('public-signed-OFF', 'signed-OFF', 85);
assert.deepEqual(releaseOFF.samples, signedOFF.samples);
const residuals = owner.records.map(record => ({ operation: record.operation, functions: engine(record) })).filter(record => record.functions.length);
assert.equal(residuals.length, 8);
assert.deepEqual(residuals.map(record => record.operation), ['activate', 'disable', 'enable', 'destroy-owner', 'activate', 'disable', 'enable', 'destroy-owner']);
const residualBodies = [];
const source = fs.readFileSync(sdk, 'utf8');
for (const record of residuals) for (const fn of record.functions) {
    assert.equal(fn.url, 'src/cocos-js/cc.js');
    assert.ok(['_onNativeTouchListening', '_addEventListeners', '_removeEventListeners', '_onPreDestroy'].includes(fn.functionName));
    const range = fn.ranges[0], body = source.slice(range.startOffset, range.endOffset);
    residualBodies.push({ operation: record.operation, name: fn.functionName, sha256: crypto.createHash('sha256').update(body).digest('hex') });
}
const regressions = [];
for (const [name, count] of [['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(record => engine(record).length).length, 0, name);
    regressions.push({ name, intervals: count, engineIntervals: 0 });
}
for (const [name, player] of [['composite-ON', 'signed-ON'], ['composite-OFF', 'signed-OFF']]) {
    const report = read(name + '.json');
    assert.equal(report.player, players[player].sha256);
    assert.equal(report.engineJS, fingerprint.sha256);
    assert.ok(report.composite.length);
    retain(path.join(phase, name + '.json'));
}
const nativeTests = ['cc2d_root_object_pools', 'cc2d_director_state', 'cc2d_runtime_events', 'cc2d_pointer_dispatcher',
    'cc2d_node_pointer', 'cc2d_touch', 'cc2d_touch_claims', 'cc2d_pointer_input', 'cc2d_widget_core', 'cc2d_button_core', 'cc2d_button_input', 'cc2d_toggle_core'];
for (const name of nativeTests) {
    const log = path.join(phase, 'core-OFF', name + '.log');
    assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /FAILED|FAIL:|Assertion failed/);
    retain(log);
    retain(path.join(phase, 'core-OFF', name + '.exe'));
}
for (const directory of ['core', 'core-OFF']) {
    const file = path.join(phase, directory, directory === 'core' ? 'no-vm.log' : 'cc2d_richtext_component_core.log');
    assert.match(fs.readFileSync(file, 'utf8'), /RICHTEXT_COMPONENT_CORE_VERIFIED cycles=50 vm=false/);
    retain(file);
    retain(path.join(phase, directory, 'cc2d_richtext_component_core.exe'));
}
for (const [directory, name, marker] of [['core', 'ownership-test.log', 'rich text component ownership: PASS'], ['core-OFF', 'full-core.log', 'native 2D PoC: PASS']]) {
    const file = path.join(phase, directory, name), text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes(marker));
    assert.doesNotMatch(text, /FAIL:/);
    assert.match(text, /rich text retained wrappers: PASS \(100 cycles, 12800 Nodes, 12800 layouts, 10 GC checkpoints\)/);
    retain(file);
    retain(path.join(phase, directory, 'cc2d_native_poc.exe'));
}
assert.equal(read('positive-control.json').verified, true);
retain(path.join(phase, 'positive-control.json'));
retain(path.join(phase, 'positive-control.log'));
assert.match(fs.readFileSync(path.join(phase, 'jest.log'), 'utf8'), /Tests:\s+47 passed, 47 total/);
assert.match(fs.readFileSync(path.join(phase, 'format.log'), 'utf8'), /clang-format version 12\.0\.1[\s\S]*PASS:/);
const web = path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js');
assert.equal(hash(web), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
for (const name of ['jest.log', 'format.log', 'stack.json', 'sdk-fingerprint.json', 'sdk-build.log', 'web-build.log', 'core-build.log', 'core-legacy-build.log']) retain(path.join(phase, name));
for (const name of ['RichText.cpp', 'RichText.h']) assert.doesNotMatch(fs.readFileSync(path.join(root, 'native/cocos/2d/components', name), 'utf8'), /unique_ptr|shared_ptr|IntrusivePtr|make_unique/);
const sourceFiles = execFileSync('git', ['diff', 'd5294d4803', '--name-only', '--', 'cocos', 'native/cocos'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
for (const name of sourceFiles.filter(name => name.startsWith('cocos/'))) assert.ok(name.endsWith('.jsb.ts'), 'Web/shared TS edit: ' + name);
const checkpoint = {
    date: '2026-11-30', status: 'RichText Node-owned component milestone verified; full-frame gate remains open',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    productSources: sourceFiles.map(name => ({ path: name, sha256: hash(path.join(root, name)) })), sdk: fingerprint, webSHA256: hash(web), players,
    scope: ['Node owns segment UITransform/Label/Sprite components', 'Private inactive Node owns measurement Label',
        'Raw pointers with paired references and reentrant batch cleanup', 'Native and legacy component-array destruction',
        'First-exposure color, cache mode, image type, public identity, pooling and retirement', 'No new script-facing helper types or native initialization getters'],
    nativeOwnershipIntervals: owner.records.length, nativeOwnershipEngineIntervals: residuals.length, residualBodies,
    ordinaryReleaseOrder: ['ON: ownership behavior', 'OFF: public renderer API behavior', 'ON: ownership behavior'],
    regressions, nativeCoreTests: nativeTests.length, noVMCyclesPerConfiguration: 50, retainedWrapperCyclesPerConfiguration: 100,
    legacyFullPocPassed: true, jestTests: 47, evidence,
    limitations: ['RichText touch-listener transitions and pre-destroy hooks still execute engine TS in 8/32 scoped intervals',
        'Label still embeds a Sprite backend; Component and binding ownership guards remain',
        'Native-updated JSB serialization caches, including outline/shadow style views, need further state-authority work',
        'Full Windows cohort remains accepted at 1a53408485; this product revision needs a new full cohort',
        'Prefab/core clone, ScriptComponent engine construction, implementation hiding and remaining platform gates are unfinished'],
    nativeZeroEngineGatePassed: false, performanceComparable: false, fullFrameComplete: false,
};
fs.writeFileSync(output, JSON.stringify(checkpoint, null, 2) + '\n');
console.log('RICHTEXT_COMPONENT_OWNERSHIP_CHECKPOINT ' + JSON.stringify({ output, intervals: owner.records.length, residualEngineIntervals: residuals.length, regressionIntervals: regressions.reduce((sum, item) => sum + item.intervals, 0), fullFrameComplete: false }));
