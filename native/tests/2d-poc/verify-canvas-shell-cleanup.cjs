'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/canvas-shell-cleanup'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-canvas-shell-cleanup-checkpoint.json'));
const evidence = new Map(), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const text = file => fs.readFileSync(retain(file), 'utf8');
const json = file => JSON.parse(text(file).replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sdk = hash(retain(path.join(phase, 'data/src/cocos-js/cc.js')));
const oldSDK = '1877c06df027089162ef70c128094205ccdc74ead3b6bc3a73f25d31ee6730ea';
assert.notEqual(sdk, oldSDK);
assert.equal(hash(retain(path.join(phase, '../node-add-component/data/src/cocos-js/cc.js'))), oldSDK);
assert.match(text(path.join(phase, 'sdk-build.log')), /M6_GPU_ENGINE_READY/);
const previous = json(path.join(root, 'docs/acceptance/native-2d-20261130/native-node-add-component-checkpoint.json'));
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
    const log = text(path.join(folder, 'build.log'));
    const build = json(path.join(folder, 'build-result.json'));
    assert.equal(build.exitCode, 0); assert.equal(build.player, hash(file));
    assert.equal(build.source, hash(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp')));
    assert.match(log, /Linking CXX executable native-2d-m6-gpu.exe|Copying resources done!/);
    players[name] = { path: file, sha256: hash(file), api, director, probe };
}
const core = ['cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime', 'cc2d_mask_component_core', 'cc2d_label_component_core',
    'cc2d_richtext_component_core', 'cc2d_richtext_input_core', 'cc2d_root_object_pools', 'cc2d_director_state', 'cc2d_runtime_events',
    'cc2d_pointer_dispatcher', 'cc2d_node_pointer', 'cc2d_touch', 'cc2d_touch_claims', 'cc2d_pointer_input', 'cc2d_widget_core',
    'cc2d_button_core', 'cc2d_button_input', 'cc2d_toggle_core'];
for (const folder of ['core', 'core-OFF']) {
    const cache = text(path.join(phase, folder, 'CMakeCache.txt'));
    for (const option of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR'])
        assert.match(cache, new RegExp('^' + option + ':BOOL=' + (folder === 'core' ? 'ON' : 'OFF') + '$', 'm'));
    assert.match(text(path.join(phase, folder === 'core' ? 'core-ON-build.log' : 'core-OFF-build.log')), /Linking CXX executable cc2d_node_clone_core.exe/);
    const results = json(path.join(phase, folder, 'results.json')); assert.equal(results.length, core.length + 1);
    for (const name of [...core, 'cc2d_native_poc']) {
        assert.equal(results.find(item => item.test === name)?.exitCode, 0, folder + ' ' + name);
        retain(path.join(phase, folder, name + '.exe'));
    }
    for (const name of core) {
        const log = text(path.join(phase, folder, name + '.log'));
        assert.ok(log.length); assert.doesNotMatch(log, /FAILED|FAIL:|Assertion failed/);
    }
    assert.match(text(path.join(phase, folder, 'cc2d_node_clone_core.log')), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    const log = text(path.join(phase, folder, folder === 'core' ? 'ownership-test.log' : 'full-core.log'));
    assert.match(log, folder === 'core' ? /component object model: PASS/ : /native 2D PoC: PASS/);
    assert.match(log, /rich text retained wrappers: PASS \(100 cycles, 12800 Nodes, 12800 layouts, 10 GC checkpoints\)/);
    assert.doesNotMatch(log, /FAIL:/);
}
for (const [folder, enabled] of [['core', true], ['core-OFF', false], ...configurations.map(([name, api]) => [name, api === 'ON'])]) {
    const lines = text(path.join(phase, folder, 'build.ninja')).split(/\r?\n/);
    const consumers = new Set(lines.filter(line => line.includes(': CXX_EXECUTABLE_LINKER') && line.includes('cocos_engine.lib'))
        .map(line => /(?:^|[\\/])?([^\\/ ]+)\.exe:/.exec(line.replace(/^build /, ''))?.[1]).filter(Boolean));
    let engineUnits = 0, consumerUnits = 0;
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i].replaceAll('\\', '/');
        if (!line.startsWith('build ') || !line.includes(': CXX_COMPILER')) continue;
        const engine = line.includes('CMakeFiles/cocos_engine.dir/');
        const consumer = consumers.has(/CMakeFiles\/([^/]+)\.dir\//.exec(line)?.[1]);
        if (!engine && !consumer) continue;
        let block = ''; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block += lines[j] + '\n';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(/^  DEFINES = (.*)$/m.exec(block)?.[1] || ''), enabled, folder + ' ' + line);
        if (engine) ++engineUnits; else ++consumerUnits;
    }
    assert.ok(engineUnits > 400 && consumerUnits > 0); definitions.push({ folder, enabled, engineUnits, consumerUnits });
}
const engine = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
function raw(name, report) {
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const file = report.logFile || /[A-Za-z]:\\[^\r\n]*\\player\.log/.exec(consoleText)?.[0];
    assert.ok(file, name + ' player log'); const log = text(file);
    if (/^[a-f0-9]{64}$/i.test(report.log || '')) assert.equal(hash(file), report.log);
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|CANVAS_SHELL_CLEANUP_FAILED|NODE_ADD_COMPONENT_FAILED|NODE_CLONE_BRIDGE_FAILED|RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED/);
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
const cleanup = measured('cleanup-ON', 'signed-ON', 52), before = read('cleanup-before');
assert.equal(before.player, previous.players['signed-ON'].sha256); assert.equal(before.engineJS, sdk); raw('cleanup-before', before);
assert.equal(cleanup.fixture, hash(retain(path.join(__dirname, 'canvas-shell-cleanup-fixture.js'))));
assert.equal(cleanup.runner, hash(retain(path.join(__dirname, 'run-canvas-shell-cleanup.cjs'))));
assert.deepEqual(cleanup.samples, before.samples);
assert.equal(before.records.filter(row => engine(row).length).length, 48);
assert.equal(cleanup.records.filter(row => engine(row).length).length, 0);
for (const [name, player, count, sdkHash] of [['cleanup-release-ON', 'release-ON', 0, sdk],
    ['cleanup-release-ON-return', 'release-ON-return', 0, sdk], ['cleanup-ON-restored', 'signed-ON-restored', 52, sdk],
    ['cleanup-old-sdk', 'signed-ON', 52, oldSDK], ['cleanup-components-only', 'components-only', 52, sdk]]) {
    const report = measured(name, player, count, sdkHash);
    assert.deepEqual(cleanup.samples, report.samples, name);
    if (count) assert.equal(report.records.filter(row => engine(row).length).length,
        name === 'cleanup-ON-restored' ? 0 : name === 'cleanup-components-only' ? 52 : 48, name);
}
const regressions = [];
for (const [name, count] of [['input', 64], ['ownership', 32], ['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186], ['root-owner', 20],
    ['widget-operations', 26], ['button-pointer', 38], ['button-bindings', 40]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    if (report.samples) assert.deepEqual(report.samples, json(path.join(phase, '../node-add-component', name + '-ON.json')).samples, name);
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
for (const name of ['composite-ON', 'composite-OFF', 'camera-canvas-ON', 'widgets-ON', 'composite-ON-restored']) {
    const report = read(name); assert.equal(report.player, players[name === 'composite-OFF' ? 'signed-OFF' : name === 'composite-ON-restored' ? 'signed-ON-restored' : 'signed-ON'].sha256); assert.equal(report.engineJS, sdk); raw(name, report);
    if (name === 'widgets-ON') assert.equal(report.vmRuns, 2);
}
const restoredClone = measured('clone-ON-restored', 'signed-ON-restored', 36);
assert.deepEqual(restoredClone.samples, read('clone-ON').samples);
assert.equal(restoredClone.records.filter(row => engine(row).length).length, 0);
for (const [name, count] of [['constructor', 30], ['clone', 36], ['prefab-script', 50], ['add', 52]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.deepEqual(report.samples, json(path.join(phase, '../node-add-component', name + '-ON.json')).samples);
    if (name !== 'prefab-script') assert.equal(report.records.filter(row => engine(row).length).length, name === 'add' ? 4 : 0, name);
}
const stack = read('stack'); assert.equal(stack.source, hash(retain(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))));
assert.equal(stack.runner, hash(retain(path.join(__dirname, 'run-native-dispatch-stack.cjs'))));
assert.equal(stack.frames.current.bytes, 64); assert.ok(stack.frames.body.bytes < 32768);
assert.ok(stack.frames.canvasView.bytes < 16384 && stack.frames.rendererCleanup.bytes < 16384);
assert.match(text(path.join(phase, 'jest.log')), /Tests:\s+47 passed, 47 total/); assert.equal(read('jest-result').exitCode, 0);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
assert.equal(read('tsc-result').exitCode, 0); assert.equal(text(path.join(phase, 'tsc.log')), '');
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    const exports = file => [...text(file).matchAll(/\bbool\s+(js_cc_\w+)\(se::State/g)].map(match => match[1]).sort();
    assert.deepEqual(exports(path.join(phase, name)), exports(path.join(phase, '../node-add-component', name)), name + ' public binding method list');
    assert.doesNotMatch(text(path.join(phase, name)), /isViewListening|setViewListening|invoke_native_canvas_view/);
}
const base = 'f5578cde51', changed = git(['diff', base, '--name-only', '--', 'cocos', 'native/cocos']).split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.startsWith('native/cocos/') || file.endsWith('.jsb.ts')));
const added = git(['diff', base, '--unified=0', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sources = [...changed, 'native/tests/2d-poc/canvas-shell-cleanup-fixture.js', 'native/tests/2d-poc/run-canvas-shell-cleanup.cjs',
    'native/tests/2d-poc/test-node-clone-core.cpp', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-canvas-shell-cleanup.cjs'];
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', sourceCommit: git(['rev-parse', 'HEAD']),
    status: 'Native Canvas view synchronization and Graphics/Mask shell cleanup verified; final frame gates remain open',
    productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })), sdk, oldSDK, players, definitions,
    cleanup: { intervals: 52, beforeEngineIntervals: 48, engineIntervals: 0, behaviorIdentical: true },
    controls: { oldPlayerEngineIntervals: 48, oldSDKEngineIntervals: 48, directorOFFEngineIntervals: 52,
        ordinaryRelease: 'No execution probe; behavioral comparison only' },
    nativeCore: { configurations: 2, testsPerConfiguration: 19, pocPerConfiguration: 1, cloneCyclesPerConfiguration: 50 },
    regressions, zeroEngineIntervals: 1570, pointerPackets: 8, cloneIntervals: 36, prefabConstructionIntervals: 50,
    pending: ['Unknown-class diagnostics still enter requiring-frame peek and loading error reporting', 'Other public Component methods and explicit super-constructor compatibility',
        'Old SDK and Director OFF keep their former shell algorithms', 'Native Prefab, Scene/SceneGlobals',
        'Full current-source Windows cohort, startup stability, performance, DEBUG/Editor and other platforms'],
    fullCurrentSourceWindowsCohortAccepted: false, performanceAccepted: false, goalComplete: false, evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('CANVAS_SHELL_CLEANUP_CHECKPOINT_VERIFIED ' + output);
