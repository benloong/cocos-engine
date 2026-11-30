'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/node-add-component'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-node-add-component-checkpoint.json'));
const evidence = new Map(), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const text = file => fs.readFileSync(retain(file), 'utf8');
const json = file => JSON.parse(text(file).replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sdk = hash(retain(path.join(phase, 'data/src/cocos-js/cc.js')));
const oldSDK = 'bb6de889a782fd8d9327378d66300c6ce6e9de13adc1d019de538e8667dc1fcf';
assert.notEqual(sdk, oldSDK);
assert.equal(hash(retain(path.join(phase, '../script-component-constructor/data/src/cocos-js/cc.js'))), oldSDK);
assert.match(text(path.join(phase, 'sdk-build.log')), /M6_GPU_ENGINE_READY/);
const previous = json(path.join(root, 'docs/acceptance/native-2d-20261130/native-script-component-constructor-checkpoint.json'));
const configurations = [['signed-ON', 'ON', 'ON', true], ['release-ON', 'ON', 'ON', false],
    ['signed-OFF', 'OFF', 'OFF', true], ['release-OFF', 'OFF', 'OFF', false],
    ['components-only', 'ON', 'OFF', true], ['release-ON-return', 'ON', 'ON', false], ['signed-ON-restored', 'ON', 'ON', true]];
const players = {}, definitions = [];
for (const [name, api, director, probe] of configurations) {
    const folder = path.join(phase, name), file = retain(path.join(folder, 'native-2d-m6-gpu.exe'));
    const cache = text(path.join(folder, 'CMakeCache.txt'));
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + api + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    assert.equal(/^CMAKE_CXX_FLAGS_RELEASE:STRING=(.*)$/m.exec(cache)[1].includes('RECORD_JSB_INVOKING'), probe);
    const buildLog = text(path.join(folder, 'build.log'));
    if (!/Linking CXX executable native-2d-m6-gpu.exe/.test(buildLog)) {
        const build = json(path.join(folder, 'build-result.json'));
        assert.equal(build.exitCode, 0); assert.equal(build.player, hash(file));
        assert.equal(build.source, hash(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp')));
        assert.match(buildLog, /Copying resources done!/);
    }
    players[name] = { path: file, sha256: hash(file), api, director, probe };
    const lines = text(path.join(folder, 'build.ninja')).split(/\r?\n/);
    let units = 0, consumers = 0;
    for (let i = 0; i < lines.length; ++i) {
        if (!lines[i].startsWith('build ') || !lines[i].includes(': CXX_COMPILER')) continue;
        const line = lines[i].replaceAll('\\', '/');
        if (!/CMakeFiles\/(?:cocos_engine|native-2d-m6-gpu)\.dir\//.test(line)) continue;
        let block = ''; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block += lines[j] + '\n';
        const flags = /^  DEFINES = (.*)$/m.exec(block)?.[1] || '';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(flags), api === 'ON', name + ' ' + line);
        ++units; if (line.includes('CMakeFiles/native-2d-m6-gpu.dir/')) ++consumers;
    }
    assert.ok(units > 400 && consumers > 0); definitions.push({ name, api, units, consumers });
}
const engine = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
function raw(name, report) {
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const file = report.logFile || /[A-Za-z]:\\[^\r\n]*\\player\.log/.exec(consoleText)?.[0];
    assert.ok(file, name + ' player log'); const log = text(file);
    if (/^[a-f0-9]{64}$/i.test(report.log || '')) assert.equal(hash(file), report.log);
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|NODE_ADD_COMPONENT_FAILED|NODE_CLONE_BRIDGE_FAILED|RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED/);
    return log;
}
function measured(name, player, intervals, expectedSDK = sdk) {
    const report = read(name); assert.equal(report.player, players[player].sha256, name); assert.equal(report.engineJS, expectedSDK, name);
    assert.equal(report.records.length, intervals, name);
    const rows = raw(name, report).split(/\r?\n/).filter(line => line.startsWith('FRAME_COVERAGE ')).map(line => JSON.parse(line.slice(15)));
    if (name === 'widget-operations-ON') {
        assert.equal(report.zeroJsGate, true); assert.equal(report.zeroApiEntryGate, true);
        assert.deepEqual(report.records, rows.filter(row => /^widget-.+-after$/.test(row.kind)).map(row => ({ operation: /^widget-(.+)-after$/.exec(row.kind)[1], frame: row.frame, scripts: row.scripts })));
    } else {
        const kind = name === 'button-pointer-ON' ? 'node-touch-after' : 'callback-after';
        assert.deepEqual(report.records.map(({ operation, ...row }) => row), rows.filter(row => row.kind === kind).map(row => ({ scripts: row.scripts })));
    }
    return report;
}
const addition = measured('add-ON', 'signed-ON', 52), before = read('add-before');
assert.equal(before.player, previous.players['signed-ON'].sha256); assert.equal(before.engineJS, sdk); raw('add-before', before);
assert.equal(addition.fixture, hash(retain(path.join(__dirname, 'node-add-component-fixture.js'))));
assert.equal(addition.runner, hash(retain(path.join(__dirname, 'run-node-add-component.cjs'))));
assert.deepEqual(addition.samples, before.samples);
const remaining = addition.records.filter(row => engine(row).length);
assert.equal(remaining.length, 4); assert.ok(remaining.every(row => ['empty-name', 'unknown-name'].includes(row.operation)));
assert.equal(before.records.filter(row => engine(row).length).length, 52);
for (const [name, player, count, sdkHash] of [['add-release-ON', 'release-ON', 0, sdk],
    ['add-release-ON-return', 'release-ON-return', 0, sdk], ['add-ON-restored', 'signed-ON-restored', 52, sdk],
    ['add-old-sdk', 'signed-ON', 52, oldSDK], ['add-components-only', 'components-only', 52, sdk]]) {
    assert.deepEqual(addition.samples, measured(name, player, count, sdkHash).samples, name);
}
const constructor = measured('constructor-ON', 'signed-ON', 30);
assert.equal(constructor.records.filter(row => engine(row).length).length, 0);
const regressions = [];
for (const [name, count] of [['input', 64], ['ownership', 32], ['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186], ['root-owner', 20],
    ['widget-operations', 26], ['button-pointer', 38], ['button-bindings', 40]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    if (report.samples) assert.deepEqual(report.samples, json(path.join(phase, '../script-component-constructor', name + '-ON.json')).samples, name);
    regressions.push({ name, intervals: count });
}
const input = read('input-ON'), owner = read('ownership-ON'); assert.equal(input.packetRecords.length, 8);
assert.equal(input.packetRecords.filter(row => engine(row).length).length, 0);
const comparableInput = report => report.samples.map(sample => ({ ...sample, packets: sample.packets.map(({ entries, ...row }) => row) }));
assert.deepEqual(comparableInput(input), comparableInput(measured('input-release-ON-return', 'release-ON-return', 0)));
assert.deepEqual(owner.samples, measured('ownership-release-ON-return', 'release-ON-return', 0).samples);
assert.deepEqual(input.samples, measured('input-old-sdk', 'signed-ON', 64, oldSDK).samples);
assert.deepEqual(owner.samples, measured('ownership-old-sdk', 'signed-ON', 32, oldSDK).samples);
assert.deepEqual(measured('public-signed-OFF', 'signed-OFF', 85).samples, measured('public-release-OFF', 'release-OFF', 0).samples);
for (const name of ['composite-ON', 'composite-OFF', 'camera-canvas-ON', 'widgets-ON']) {
    const report = read(name); assert.equal(report.player, players[name === 'composite-OFF' ? 'signed-OFF' : 'signed-ON'].sha256); assert.equal(report.engineJS, sdk); raw(name, report);
    if (name === 'widgets-ON') assert.equal(report.vmRuns, 2);
}
const clone = measured('clone-ON', 'signed-ON', 36), construction = measured('prefab-script-ON', 'signed-ON', 50);
assert.deepEqual(clone.samples, json(path.join(phase, '../script-component-constructor/clone-ON.json')).samples);
assert.deepEqual(construction.samples, json(path.join(phase, '../script-component-constructor/prefab-script-ON.json')).samples);
for (const name of ['script-new', 'script-add', 'script-node-clone', 'script-anonymous-new', 'script-user-constructor-error', 'script-derived-new']) {
    const rows = construction.records.filter(row => row.operation === name); assert.equal(rows.length, 2); assert.equal(rows.filter(row => engine(row).length).length, 0, name);
}
const stack = read('stack'); assert.equal(stack.source, hash(retain(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))));
assert.equal(stack.runner, hash(retain(path.join(__dirname, 'run-native-dispatch-stack.cjs'))));
assert.equal(stack.frames.current.bytes, 64); assert.ok(stack.frames.scriptConstructor.bytes < 16384 && stack.frames.nodeAddition.bytes < 16384 && stack.frames.nodeAdditionError.bytes < 16384);
const failure = read('dispatch-stack-failure'); assert.equal(failure.exception, '0xc00000fd'); assert.equal(failure.failedBodyBytes, 105272);
for (const item of failure.evidence) assert.equal(hash(retain(item.path)), item.sha256);
assert.match(text(path.join(phase, 'jest.log')), /Tests:\s+47 passed, 47 total/);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
assert.equal(read('types-result').exitCode, 0); assert.equal(text(path.join(phase, 'types.log')), '');
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    const exports = file => [...text(file).matchAll(/\bbool\s+(js_cc_\w+)\(se::State/g)].map(match => match[1]).sort();
    assert.deepEqual(exports(path.join(phase, name)), exports(path.join(phase, '../script-component-constructor', name)), name + ' public binding method list');
    assert.doesNotMatch(text(path.join(phase, name)), /scriptComponentConstruct|NativeCloneBinding|NodeCloneContext/);
}
const base = '778733efa5', changed = git(['diff', base, '--name-only', '--', 'cocos', 'native/cocos']).split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.startsWith('native/cocos/') || file.endsWith('.jsb.ts')));
const added = git(['diff', base, '--unified=0', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sources = [...changed, 'native/tests/2d-poc/node-add-component-fixture.js', 'native/tests/2d-poc/run-node-add-component.cjs',
    'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-node-add-component.cjs'];
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', sourceCommit: git(['rev-parse', 'HEAD']),
    status: 'Native Node.addComponent owns validation, dependencies, construction, mounting, notification and activation; final frame gates remain open',
    productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })), sdk, oldSDK, players, definitions,
    addition: { intervals: 52, beforeEngineIntervals: 52, engineIntervals: remaining.length, remainingOperations: [...new Set(remaining.map(row => row.operation))] },
    regressions, zeroEngineIntervals: 1570, pointerPackets: 8, cloneIntervals: 36, prefabConstructionIntervals: 50,
    unchangedNativeCoreEvidence: 'Native object model/layout and no-VM core sources unchanged; previous core checkpoint retained without claiming a new run',
    pending: ['Unknown-class diagnostics still enter requiring-frame peek and loading error reporting', 'Explicit super-constructor replacement compatibility path still executes the captured engine constructor',
        'Old SDK keeps its former addition/activation wrappers', 'Other public Component methods, Canvas and Graphics/Mask cleanup', 'Native Prefab, Scene/SceneGlobals',
        'Full current-source Windows cohort, startup stability, performance, DEBUG/Editor and other platforms'],
    fullCurrentSourceWindowsCohortAccepted: false, performanceAccepted: false, goalComplete: false, evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('NODE_ADD_COMPONENT_CHECKPOINT_VERIFIED ' + output);
