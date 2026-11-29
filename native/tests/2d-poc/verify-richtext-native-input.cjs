'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/richtext-native-input'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-richtext-input-checkpoint.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const evidence = new Map();
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); };
const read = name => { const file = path.join(phase, name + '.json'); retain(file); return json(file); };
const auxiliaryLogs = read('auxiliary-logs');
function rawLog(name, report) {
    const item = auxiliaryLogs.find(item => item.name === name);
    const file = report.logFile || item?.logFile, expected = report.log || item?.sha256;
    assert.equal(hash(file), expected.toLowerCase(), name); retain(file);
    return fs.readFileSync(file, 'utf8');
}
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const players = {};
for (const [name, component, director, instrumented] of [
    ['signed-ON', 'ON', 'ON', true], ['signed-OFF', 'OFF', 'OFF', true], ['components-only', 'ON', 'OFF', true],
    ['release-ON', 'ON', 'ON', false], ['release-OFF', 'OFF', 'OFF', false], ['release-ON-return', 'ON', 'ON', false],
]) {
    const directory = path.join(phase, name), file = path.join(directory, 'native-2d-m6-gpu.exe');
    const cache = path.join(directory, 'CMakeCache.txt'), text = fs.readFileSync(cache, 'utf8');
    assert.match(text, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(text, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    const flags = /^CMAKE_CXX_FLAGS_RELEASE:STRING=(.*)$/m.exec(text)[1];
    assert.equal(flags.includes('RECORD_JSB_INVOKING'), instrumented);
    assert.match(fs.readFileSync(path.join(directory, 'build.log'), 'utf8'), /Linking CXX executable native-2d-m6-gpu.exe/);
    players[name] = { path: file, sha256: hash(file), component, director, instrumented };
    for (const item of [file, cache, path.join(directory, 'build.log')]) retain(item);
}
const sdk = path.join(phase, '../richtext-component-ownership/data/src/cocos-js/cc.js');
const sdkHash = 'ad0a66f2beb363e590936ff8d455a7311e5163fd10d476f3580ddd4dc7cad45f';
const oldHash = 'd478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08';
assert.equal(hash(sdk), sdkHash); retain(sdk);
const oldSDK = path.join(phase, '../pointer-source-proxy/data/src/cocos-js/cc.js');
assert.equal(hash(oldSDK), oldHash); retain(oldSDK);
function measured(name, player, intervals, sdkSHA256 = sdkHash, fixture) {
    const report = read(name);
    assert.equal(report.player, players[player].sha256, name);
    assert.equal(report.engineJS, sdkSHA256, name);
    assert.equal(report.records.length, intervals, name);
    if (Object.hasOwn(report, 'coverageObserved')) assert.equal(report.coverageObserved, players[player].instrumented, name);
    else assert.ok(players[player].instrumented && intervals > 0, name);
    if (fixture) {
        assert.equal(report.fixture, hash(path.join(__dirname, fixture + '-fixture.js')), name);
        assert.equal(report.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')), name);
    }
    const log = rawLog(name, report);
    assert.doesNotMatch(log, /RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED|COLOR_VIEWS_FAILED|FRAME_COVERAGE_ERROR/);
    if (!report.logFile) {
        const records = log.split(/\r?\n/).filter(line => line.startsWith('FRAME_COVERAGE ')).map(line => JSON.parse(line.slice(15)))
            .filter(record => record.kind === 'callback-after').map(record => ({ scripts: record.scripts }));
        assert.deepEqual(report.records.map(({ operation, ...record }) => record), records);
    }
    return report;
}
const input = measured('input-ON', 'signed-ON', 64, sdkHash, 'richtext-native-input');
assert.equal(input.samples.length, 2); assert.equal(input.packetRecords.length, 8);
assert.equal(input.records.filter(record => engine(record).length).length, 0);
assert.equal(input.packetRecords.filter(record => engine(record).length).length, 0);
for (let vm = 0; vm < 2; ++vm) {
    for (let packet = 0; packet < 3; ++packet) assert.deepEqual(input.packetRecords[vm * 4 + packet].scripts, []);
    assert.ok(input.packetRecords[vm * 4 + 3].scripts.some(script => script.url === 'main.js'));
}
// Native entry counters include C++ V8 functions; actual executed script is
// established by precise coverage, not by treating those counters as JS calls.
const comparable = (report, packets = true) => report.samples.map(sample => ({ ...sample,
    results: sample.results.filter(result => packets || result.name !== 'native-packet'),
    packets: packets ? sample.packets.map(({ entries, ...packet }) => packet) : [],
}));
const before = read('input-before');
const beforePlayer = path.join(phase, '../richtext-component-ownership/signed-ON/native-2d-m6-gpu.exe');
assert.equal(before.player, hash(beforePlayer)); retain(beforePlayer);
assert.equal(before.fixture, input.fixture); assert.equal(before.runner, input.runner);
assert.equal(before.engineJS, sdkHash); assert.equal(before.records.length, 64);
assert.equal(before.records.filter(record => engine(record).length).length, 62);
assert.deepEqual(comparable(input), comparable(before));
assert.equal(hash(before.logFile), before.log); retain(before.logFile);
const componentOnly = measured('input-components-only', 'components-only', 64, sdkHash, 'richtext-native-input');
assert.equal(componentOnly.nativePackets, false); assert.equal(componentOnly.packetRecords.length, 0);
assert.deepEqual(comparable(input, false), comparable(componentOnly, false));
for (const [name, player, count, sdkSHA256] of [
    ['input-old-sdk', 'signed-ON', 64, oldHash], ['input-release-ON', 'release-ON', 0, sdkHash],
    ['input-release-ON-return', 'release-ON-return', 0, sdkHash],
]) {
    const report = measured(name, player, count, sdkSHA256, 'richtext-native-input');
    assert.deepEqual(comparable(input), comparable(report));
    assert.equal(report.records.filter(record => engine(record).length).length, 0);
}
const ownership = measured('ownership-ON', 'signed-ON', 32, sdkHash, 'richtext-component-ownership');
assert.equal(ownership.records.filter(record => engine(record).length).length, 0);
for (const [name, player, count, sdkSHA256] of [
    ['ownership-components-only', 'components-only', 32, sdkHash], ['ownership-old-sdk', 'signed-ON', 32, oldHash],
    ['ownership-release-ON', 'release-ON', 0, sdkHash], ['ownership-release-ON-return', 'release-ON-return', 0, sdkHash],
]) assert.deepEqual(ownership.samples, measured(name, player, count, sdkSHA256, 'richtext-component-ownership').samples);
const regressions = [];
for (const [name, count] of [['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(record => engine(record).length).length, 0, name);
    regressions.push({ name, intervals: count, engineIntervals: 0 });
}
const signedOFF = measured('public-signed-OFF', 'signed-OFF', 85);
assert.deepEqual(signedOFF.samples, measured('public-release-OFF', 'release-OFF', 0).samples);
for (const [name, player] of [['composite-ON', 'signed-ON'], ['composite-OFF', 'signed-OFF']]) {
    const report = read(name); assert.equal(report.player, players[player].sha256); assert.equal(report.engineJS, sdkHash);
    assert.ok(report.composite.length);
    const samples = [...rawLog(name, report).matchAll(/COMPONENT_COMPOSITE (\{.*\})/g)].map(match => JSON.parse(match[1]));
    assert.deepEqual(samples, report.composite, name + ' raw composite evidence');
}
const core = ['cc2d_root_object_pools', 'cc2d_director_state', 'cc2d_runtime_events', 'cc2d_pointer_dispatcher',
    'cc2d_node_pointer', 'cc2d_touch', 'cc2d_touch_claims', 'cc2d_pointer_input', 'cc2d_widget_core', 'cc2d_button_core', 'cc2d_button_input', 'cc2d_toggle_core',
    'cc2d_richtext_input_core', 'cc2d_richtext_component_core'];
for (const name of core) {
    const log = path.join(phase, 'core', name + '.log');
    assert.ok(fs.statSync(log).size); assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /FAILED|FAIL:|Assertion failed/);
    retain(log); retain(path.join(phase, 'core', name + '.exe'));
}
for (const directory of ['core', 'core-OFF']) {
    const inputLog = path.join(phase, directory, directory === 'core' ? 'cc2d_richtext_input_core.log' : 'input-no-vm.log');
    assert.match(fs.readFileSync(inputLog, 'utf8'), /RICHTEXT_INPUT_CORE_VERIFIED vm=false/); retain(inputLog);
    retain(path.join(phase, directory, 'cc2d_richtext_input_core.exe'));
    const file = path.join(phase, directory, directory === 'core' ? 'ownership-test.log' : 'full-core.log');
    assert.match(fs.readFileSync(file, 'utf8'), directory === 'core' ? /rich text component ownership: PASS/ : /native 2D PoC: PASS/);
    assert.match(fs.readFileSync(file, 'utf8'), /rich text retained wrappers: PASS \(100 cycles, 12800 Nodes, 12800 layouts, 10 GC checkpoints\)/);
    retain(file); retain(path.join(phase, directory, 'cc2d_native_poc.exe')); retain(path.join(phase, directory, 'CMakeCache.txt'));
}
assert.match(fs.readFileSync(path.join(phase, 'core/cc2d_richtext_component_core.log'), 'utf8'), /RICHTEXT_COMPONENT_CORE_VERIFIED cycles=50 vm=false/);
assert.match(fs.readFileSync(path.join(phase, 'jest.log'), 'utf8'), /Tests:\s+47 passed, 47 total/);
assert.match(fs.readFileSync(path.join(phase, 'format.log'), 'utf8'), /clang-format version 12\.0\.1[\s\S]*PASS:/);
const stack = read('stack');
assert.equal(stack.source, hash(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp')));
assert.equal(stack.frames.current.bytes, 72);
for (const name of ['jest.log', 'format.log', 'stack.json', 'core-build.log', 'core-legacy-build.log']) retain(path.join(phase, name));
const web = path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js');
assert.equal(hash(web), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db'); retain(web);
const sourceFiles = execFileSync('git', ['diff', 'b7195e6caf', '--name-only', '--', 'cocos', 'native/cocos'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
assert.equal(sourceFiles.filter(name => name.startsWith('cocos/')).length, 0, 'TS product changed');
for (const name of ['native/cocos/2d/components/RichText.cpp', 'native/cocos/2d/components/RichText.h', 'native/cocos/bindings/manual/NativeRichTextInput.cpp'])
    assert.doesNotMatch(fs.readFileSync(path.join(root, name), 'utf8'), /unique_ptr|shared_ptr|IntrusivePtr|make_unique/);
const sources = [...new Set([...sourceFiles, 'native/CMakeLists.txt', 'native/cocos/bindings/manual/NativeRichTextInput.cpp', 'native/cocos/bindings/manual/NativeRichTextInput.h',
    'native/tests/2d-poc/native/CMakeLists.txt', 'native/tests/2d-poc/test-richtext-input-core.cpp', 'native/tests/2d-poc/richtext-native-input-fixture.js',
    'native/tests/2d-poc/run-richtext-native-input.cjs', 'native/tests/2d-poc/verify-richtext-native-input.cjs'])];
const checkpoint = { date: '2026-11-30', status: 'RichText native input and teardown milestone verified; full-frame acceptance remains open',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    productSources: sources.map(name => ({ path: name, sha256: hash(path.join(root, name)) })), players, sdkSHA256: sdkHash, oldSDK: oldHash,
    nativeIntervals: { input: 64, ownership: 32, regressions: 1350, packets: 8, engineScriptIntervals: 0 },
    beforeInputEngineIntervals: 62, nativeTests: core,
    scope: ['Native RichText touch registration, hit metadata and receiver snapshots', 'User callback/property/proxy/error and GC adaptation only in private C++ binding',
        'Native RichText/Label pre-destroy finally cleanup', 'Native hierarchy getters and UITransform bounds wrappers',
        'Windows V8 instrumented and ordinary Release, legacy component input, full OFF composite/public API and core fallback', 'No TS product changes or new script exports'],
    limitations: ['Injected native touch packets are not physical Windows touch messages', 'V8 native-function entry counts are not JavaScript execution counts',
        'Existing generic JSB string conversion truncates embedded NUL', 'Ordinary Release runs prove behavior; precise coverage comes from instrumented builds'],
    pending: ['Full current-source Windows cohort', 'Label embedded Sprite ownership and managed-component removal', 'Native clone/Prefab and ScriptComponent base construction',
        'Native state authority and implementation hiding', 'Debug/Editor, physical platform input/pixels and other supported platforms'],
    evidence: [...evidence.values()], goalComplete: false };
fs.writeFileSync(output, JSON.stringify(checkpoint, null, 2) + '\n');
console.log('RICHTEXT_NATIVE_INPUT_CHECKPOINT_VERIFIED ' + output);
