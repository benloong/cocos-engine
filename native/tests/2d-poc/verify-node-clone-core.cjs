'use strict';
// This checkpoint covers the C++ graph-copy core. JSB/Scene/Prefab integration
// and the full current-source Windows cohort remain separate acceptance gates.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/node-clone-core'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-node-clone-core-checkpoint.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const evidence = new Map();
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const json = file => JSON.parse(fs.readFileSync(retain(file), 'utf8').replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const text = file => fs.readFileSync(retain(file), 'utf8');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sdkHash = 'ad0a66f2beb363e590936ff8d455a7311e5163fd10d476f3580ddd4dc7cad45f';
const oldHash = 'd478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08';
for (const [folder, expected] of [['richtext-component-ownership', sdkHash], ['pointer-source-proxy', oldHash]]) {
    assert.equal(hash(retain(path.join(phase, '..', folder, 'data/src/cocos-js/cc.js'))), expected);
}
const players = {};
for (const [folder, probe] of [['signed-ON', true], ['release-ON', false]]) {
    const file = path.join(phase, folder, 'native-2d-m6-gpu.exe');
    const cache = text(path.join(phase, folder, 'CMakeCache.txt'));
    assert.match(cache, /^CC_NATIVE_COMPONENT_API:BOOL=ON$/m);
    assert.match(cache, /^CC_NATIVE_DIRECTOR:BOOL=ON$/m);
    assert.equal(/^CMAKE_CXX_FLAGS_RELEASE:STRING=(.*)$/m.exec(cache)[1].includes('RECORD_JSB_INVOKING'), probe);
    assert.match(text(path.join(phase, folder, 'build.log')), /Linking CXX executable native-2d-m6-gpu.exe/);
    players[folder] = { path: retain(file), sha256: hash(file), probe };
}
const core = ['cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime', 'cc2d_mask_component_core', 'cc2d_label_component_core',
    'cc2d_richtext_component_core', 'cc2d_richtext_input_core', 'cc2d_root_object_pools', 'cc2d_director_state', 'cc2d_runtime_events',
    'cc2d_pointer_dispatcher', 'cc2d_node_pointer', 'cc2d_touch', 'cc2d_touch_claims', 'cc2d_pointer_input', 'cc2d_widget_core',
    'cc2d_button_core', 'cc2d_button_input', 'cc2d_toggle_core'];
for (const folder of ['core', 'core-OFF']) {
    const results = json(path.join(phase, folder, 'results.json'));
    assert.equal(results.length, core.length + 1);
    for (const name of core) {
        assert.equal(results.find(item => item.test === name)?.exitCode, 0);
        const log = text(path.join(phase, folder, name + '.log'));
        assert.ok(log.length); assert.doesNotMatch(log, /FAILED|FAIL:|Assertion failed/);
        retain(path.join(phase, folder, name + '.exe'));
    }
    assert.match(text(path.join(phase, folder, 'cc2d_node_clone_core.log')), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    const log = text(path.join(phase, folder, folder === 'core' ? 'ownership-test.log' : 'full-core.log'));
    assert.match(log, folder === 'core' ? /component object model: PASS/ : /native 2D PoC: PASS/);
    assert.match(log, /rich text retained wrappers: PASS \(100 cycles, 12800 Nodes, 12800 layouts, 10 GC checkpoints\)/);
    assert.doesNotMatch(log, /FAIL:/); retain(path.join(phase, folder, 'cc2d_native_poc.exe'));
}
const definitions = [];
for (const [folder, enabled] of [['core', true], ['core-OFF', false], ['signed-ON', true], ['release-ON', true]]) {
    const cache = text(path.join(phase, folder, 'CMakeCache.txt'));
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + (enabled ? 'ON' : 'OFF') + '$', 'm'));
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
        const block = []; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block.push(lines[j]);
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(block.find(row => row.startsWith('  DEFINES = ')) || ''), enabled, folder + ' ' + line);
        if (engine) ++engineUnits; else ++consumerUnits;
    }
    assert.ok(engineUnits > 400 && consumerUnits > 0); definitions.push({ folder, enabled, engineUnits, consumerUnits });
}
function raw(name, report) {
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const file = report.logFile || (consoleText.match(/[A-Za-z]:\\[^\r\n]*\\player\.log/) || [])[0];
    assert.ok(file, name + ' raw player log');
    const log = text(file);
    if (/^[a-f0-9]{64}$/i.test(report.log || '')) assert.equal(hash(file), report.log);
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED|COLOR_VIEWS_FAILED/);
    return log;
}
const engineFunctions = row => row.scripts.filter(script => script.url !== 'main.js')
    .flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
function measured(name, player, count, sdk = sdkHash) {
    const report = read(name); assert.equal(report.player, players[player].sha256, name); assert.equal(report.engineJS, sdk, name);
    assert.equal(report.records.length, count, name);
    const coverage = raw(name, report).split(/\r?\n/).filter(line => line.startsWith('FRAME_COVERAGE ')).map(line => JSON.parse(line.slice(15)));
    if (name === 'widget-operations-ON') {
        assert.equal(report.zeroJsGate, true); assert.equal(report.zeroApiEntryGate, true);
        const rows = coverage.filter(row => /^widget-.+-after$/.test(row.kind))
            .map(row => ({ operation: /^widget-(.+)-after$/.exec(row.kind)[1], frame: row.frame, scripts: row.scripts }));
        assert.deepEqual(report.records, rows);
    } else {
        const rows = coverage.filter(row => row.kind === (name === 'button-pointer-ON' ? 'node-touch-after' : 'callback-after')).map(row => ({ scripts: row.scripts }));
        assert.deepEqual(report.records.map(({ operation, ...row }) => row), rows);
    }
    return report;
}
const regressions = [];
for (const [name, count] of [['input', 64], ['ownership', 32], ['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186], ['root-owner', 20],
    ['widget-operations', 26], ['button-pointer', 38], ['button-bindings', 40]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engineFunctions(row).length).length, 0, name);
    const previous = path.join(phase, '../component-default-model', name + '-ON.json');
    if (report.samples) assert.deepEqual(report.samples, json(previous).samples, name + ' previous milestone behavior');
    regressions.push({ name, intervals: count, engineScriptIntervals: 0 });
}
const input = read('input-ON'), owner = read('ownership-ON');
assert.equal(input.packetRecords.length, 8); assert.equal(input.packetRecords.filter(row => engineFunctions(row).length).length, 0);
for (const [suffix, player, count, sdk] of [['old-sdk', 'signed-ON', 64, oldHash], ['release-ON', 'release-ON', 0, sdkHash]]) {
    assert.deepEqual(input.samples, measured('input-' + suffix, player, count, sdk).samples);
    assert.deepEqual(owner.samples, measured('ownership-' + suffix, player, count ? 32 : 0, sdk).samples);
}
for (const name of ['composite-ON', 'camera-canvas-ON', 'widgets-ON']) {
    const report = read(name); assert.equal(report.player, players['signed-ON'].sha256); assert.equal(report.engineJS, sdkHash);
    const log = raw(name, report);
    if (name === 'composite-ON') assert.deepEqual([...log.matchAll(/COMPONENT_COMPOSITE (\{.*\})/g)].map(match => JSON.parse(match[1])), report.composite);
    if (name === 'widgets-ON') assert.equal(report.vmRuns, 2);
}
assert.match(text(path.join(phase, 'jest.log')), /Tests:\s+47 passed, 47 total/);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
const stack = read('stack'); assert.equal(stack.source, hash(retain(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))));
assert.equal(stack.frames.current.bytes, 72);
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    assert.doesNotMatch(text(path.join(phase, name)), /NodeCloneContext|createCloneInstance|copyCloneState|collectCloneDependencies|ownsCloneRuntimeChild/);
}
const base = 'b8d8d087a8';
const changed = git(['diff', base, '--name-only', '--', 'cocos', 'native/cocos']).split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.startsWith('native/cocos/')));
const newFiles = ['native/cocos/core/scene-graph/NodeCloneContext.h', 'native/cocos/core/scene-graph/NodeCloneContext.cpp'];
const added = git(['diff', base, '--unified=0', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n')
    + newFiles.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sources = [...new Set([...changed, ...newFiles, 'native/CMakeLists.txt', 'native/tests/2d-poc/native/CMakeLists.txt',
    'native/tests/2d-poc/test-node-clone-core.cpp', 'native/tests/2d-poc/verify-node-clone-core.cjs'])];
for (const name of ['core-final-build.log', 'core-all-final-build.log', 'core-OFF-final-build.log', 'core-ON-restored-build.log']) retain(path.join(phase, name));
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', status: 'C++ Node and builtin component clone core verified; integration gates remain open',
    sourceCommit: git(['rev-parse', 'HEAD']), productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })),
    players, compilerDefinitions: definitions, sdkSHA256: sdkHash, oldSDK: oldHash, nativeTests: core, cloneCyclesPerConfiguration: 50,
    regressions, nativeIntervals: { total: 1570, engineScriptIntervals: 0, pointerPackets: 8 },
    scope: ['Native Node graph and 15 builtin component types are allocated and configured in C++ without a VM',
        'Node owns each cloned component and the graph remains inactive until explicitly activated',
        'References inside the copied graph are remapped; asset and external references preserve identity',
        'RichText runtime children are rebuilt by ownership, while authored children are retained',
        'ScriptComponent payload requires an explicit private adapter; missing adapters and unsupported subclasses fail explicitly',
        'No C++ serialization, additional script exports, smart pointers or Web product changes'],
    pending: ['Connect real user constructors and user fields through the private JSB adapter', 'Switch the public JSB clone path to the C++ core',
        'SceneGlobals and Scene clone support', 'Native Prefab and ScriptComponent engine-base construction',
        'Full current-source Windows cohort, startup stability, performance, DEBUG/Editor and other platform gates'],
    performanceAccepted: false, fullCurrentSourceWindowsCohortAccepted: false, goalComplete: false,
    evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('NODE_CLONE_CORE_CHECKPOINT_VERIFIED ' + output);
