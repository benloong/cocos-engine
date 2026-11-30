'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/component-default-model'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-component-default-model-checkpoint.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const evidence = new Map(), retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); };
const read = name => { const file = path.join(phase, name + '.json'); retain(file); return json(file); };
const aux = read('auxiliary-logs');
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const players = {};
for (const [name, api, director, probe] of [['signed-ON', 'ON', 'ON', true], ['signed-OFF', 'OFF', 'OFF', true],
    ['components-only', 'ON', 'OFF', true], ['release-ON', 'ON', 'ON', false], ['release-OFF', 'OFF', 'OFF', false], ['release-ON-return', 'ON', 'ON', false]]) {
    const folder = path.join(phase, name), exe = path.join(folder, 'native-2d-m6-gpu.exe'), cache = path.join(folder, 'CMakeCache.txt');
    const text = fs.readFileSync(cache, 'utf8');
    assert.match(text, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + api + '$', 'm'));
    assert.match(text, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    assert.equal(/^CMAKE_CXX_FLAGS_RELEASE:STRING=(.*)$/m.exec(text)[1].includes('RECORD_JSB_INVOKING'), probe);
    assert.match(fs.readFileSync(path.join(folder, 'build.log'), 'utf8'), /Linking CXX executable native-2d-m6-gpu.exe/);
    players[name] = { path: exe, sha256: hash(exe), api, director, probe };
    for (const file of [exe, cache, path.join(folder, 'build.log')]) retain(file);
}
const sdkHash = 'ad0a66f2beb363e590936ff8d455a7311e5163fd10d476f3580ddd4dc7cad45f';
const oldHash = 'd478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08';
for (const [folder, expected] of [['richtext-component-ownership', sdkHash], ['pointer-source-proxy', oldHash]]) {
    const file = path.join(phase, '..', folder, 'data/src/cocos-js/cc.js'); assert.equal(hash(file), expected); retain(file);
}
function raw(name, report) {
    const item = aux.find(item => item.name === name), file = report.logFile || item?.logFile;
    const expected = /^[0-9a-f]{64}$/i.test(report.log || '') ? report.log : item?.sha256;
    assert.equal(hash(file), expected.toLowerCase()); retain(file);
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED|FRAME_COVERAGE_ERROR|COLOR_VIEWS_FAILED/);
    return text;
}
function measured(name, player, count, sdk = sdkHash) {
    const report = read(name);
    assert.equal(report.player, players[player].sha256, name); assert.equal(report.engineJS, sdk, name);
    assert.equal(report.records.length, count, name);
    const text = raw(name, report);
    const coverage = text.split(/\r?\n/).filter(line => line.startsWith('FRAME_COVERAGE ')).map(line => JSON.parse(line.slice(15)));
    if (name === 'widget-operations-ON') {
        const rows = coverage.filter(row => /^widget-.+-after$/.test(row.kind)).map(row => ({ operation: /^widget-(.+)-after$/.exec(row.kind)[1], frame: row.frame, scripts: row.scripts }));
        assert.deepEqual(report.records, rows, name);
        assert.equal(report.zeroJsGate, true); assert.equal(report.zeroApiEntryGate, true);
    } else {
        const kind = name === 'button-pointer-ON' ? 'node-touch-after' : 'callback-after';
        const rows = coverage.filter(row => row.kind === kind).map(row => ({ scripts: row.scripts }));
        assert.deepEqual(report.records.map(({ operation, ...row }) => row), rows, name);
    }
    return report;
}
const input = measured('input-ON', 'signed-ON', 64), owner = measured('ownership-ON', 'signed-ON', 32);
assert.equal(input.packetRecords.length, 8);
for (const report of [input, owner]) assert.equal(report.records.filter(row => engine(row).length).length, 0);
assert.equal(input.packetRecords.filter(row => engine(row).length).length, 0);
const comparable = (report, packets = true) => report.samples.map(sample => ({ ...sample,
    results: sample.results.filter(row => packets || row.name !== 'native-packet'),
    packets: packets ? sample.packets.map(({ entries, ...row }) => row) : [] }));
assert.deepEqual(comparable(input, false), comparable(measured('input-components-only', 'components-only', 64), false));
assert.deepEqual(owner.samples, measured('ownership-components-only', 'components-only', 32).samples);
for (const [suffix, player, count, sdk] of [['old-sdk', 'signed-ON', 64, oldHash], ['release-ON', 'release-ON', 0, sdkHash], ['release-ON-return', 'release-ON-return', 0, sdkHash]]) {
    const report = measured('input-' + suffix, player, count, sdk);
    assert.deepEqual(comparable(input), comparable(report));
    assert.deepEqual(owner.samples, measured('ownership-' + suffix, player, count ? 32 : 0, sdk).samples);
}
const regressions = [];
for (const [name, count] of [['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398], ['color-views', 68],
    ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    const previous = path.join(phase, '../node-lifetime-observers', name + '-ON.json');
    assert.deepEqual(report.samples, json(previous).samples, name + ' previous milestone behavior'); retain(previous);
    regressions.push({ name, intervals: count, engineScriptIntervals: 0 });
}
assert.deepEqual(measured('public-signed-OFF', 'signed-OFF', 85).samples, measured('public-release-OFF', 'release-OFF', 0).samples);
for (const [name, player] of [['composite-ON', 'signed-ON'], ['composite-OFF', 'signed-OFF'], ['camera-canvas-ON', 'signed-ON'], ['widgets-ON', 'signed-ON']]) {
    const report = read(name); assert.equal(report.player, players[player].sha256); assert.equal(report.engineJS, sdkHash);
    const log = raw(name, report);
    if (name.startsWith('composite')) assert.deepEqual([...log.matchAll(/COMPONENT_COMPOSITE (\{.*\})/g)].map(match => JSON.parse(match[1])), report.composite);
    if (name === 'widgets-ON') { assert.equal(report.vmRuns, 2); assert.match(log, /WIDGET/); }
}
const core = ['cc2d_component_model', 'cc2d_node_lifetime', 'cc2d_mask_component_core', 'cc2d_label_component_core', 'cc2d_richtext_component_core', 'cc2d_richtext_input_core', 'cc2d_root_object_pools',
    'cc2d_director_state', 'cc2d_runtime_events', 'cc2d_pointer_dispatcher', 'cc2d_node_pointer', 'cc2d_touch', 'cc2d_touch_claims',
    'cc2d_pointer_input', 'cc2d_widget_core', 'cc2d_button_core', 'cc2d_button_input', 'cc2d_toggle_core'];
for (const name of core) {
    const log = path.join(phase, 'core', name + '.log'); assert.ok(fs.statSync(log).size);
    assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /FAILED|FAIL:|Assertion failed/); retain(log); retain(path.join(phase, 'core', name + '.exe'));
}
for (const folder of ['core', 'core-OFF']) {
    for (const [name, marker] of [['cc2d_component_model', new RegExp('COMPONENT_MODEL_VERIFIED cycles=100 mode=' + (folder === 'core' ? 'ON' : 'OFF') + ' vm=false')], ['cc2d_node_lifetime', /NODE_LIFETIME_VERIFIED cycles=100 vm=false/], ['cc2d_mask_component_core', /MASK_COMPONENT_CORE_VERIFIED cycles=50 vm=false/], ['cc2d_label_component_core', /LABEL_COMPONENT_CORE_VERIFIED cycles=50 vm=false/],
        ['cc2d_richtext_component_core', /RICHTEXT_COMPONENT_CORE_VERIFIED cycles=50 vm=false/], ['cc2d_richtext_input_core', /RICHTEXT_INPUT_CORE_VERIFIED vm=false/]]) {
        const log = path.join(phase, folder, name + '.log'); assert.match(fs.readFileSync(log, 'utf8'), marker); retain(log); retain(path.join(phase, folder, name + '.exe'));
    }
    const log = path.join(phase, folder, folder === 'core' ? 'ownership-test.log' : 'full-core.log');
    const text = fs.readFileSync(log, 'utf8');
    assert.match(text, folder === 'core' ? /component object model: PASS/ : /native 2D PoC: PASS/); assert.doesNotMatch(text, /FAIL:/);
    assert.match(text, /rich text retained wrappers: PASS \(100 cycles, 12800 Nodes, 12800 layouts, 10 GC checkpoints\)/);
    retain(log); retain(path.join(phase, folder, 'cc2d_native_poc.exe')); retain(path.join(phase, folder, 'CMakeCache.txt'));
}
assert.match(fs.readFileSync(path.join(phase, 'jest.log'), 'utf8'), /Tests:\s+47 passed, 47 total/);
assert.match(fs.readFileSync(path.join(phase, 'format.log'), 'utf8'), /clang-format version 12\.0\.1[\s\S]*PASS:/);
const stack = read('stack'); assert.equal(stack.source, hash(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))); assert.equal(stack.frames.current.bytes, 72);
for (const name of ['jest.log', 'format.log', 'core-build.log', 'core-legacy-build.log']) retain(path.join(phase, name));
const web = path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js');
assert.equal(hash(web), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db'); retain(web);
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const product = git(['diff', 'a2555f1335', '--name-only', '--', 'cocos', 'native/cocos']).trim().split(/\r?\n/).filter(Boolean);
assert.equal(product.filter(file => file.startsWith('cocos/')).length, 0);
const added = git(['diff', '--unified=0', 'a2555f1335', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
for (const [file, type] of [['native/cocos/2d/framework/Widget.h', 'TargetLink'], ['native/cocos/2d/framework/Button.h', 'TargetLink'], ['native/cocos/2d/renderer/Batcher2d.cpp', 'RootNodeEntry']]) {
    assert.match(fs.readFileSync(path.join(root, file), 'utf8'), new RegExp(type + ' final : NodeLifetimeObserver'));
}
const observer = fs.readFileSync(path.join(root, 'native/cocos/core/scene-graph/NodeLifetimeObserver.h'), 'utf8');
assert.doesNotMatch(observer, /class NodeLifetimeObserver\s*:/);
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    const file = path.join(phase, name); assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /NodeLifetimeObserver|RootNodeEntry|TargetLink/); retain(file);
}
const extra = [];
for (const [name, count] of [['root-owner-ON', 20], ['widget-operations-ON', 26], ['button-pointer-ON', 38], ['button-bindings-ON', 40]]) {
    const report = measured(name, 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    extra.push({ name, intervals: count, engineScriptIntervals: 0 });
}
const sources = [...new Set(product), 'native/CMakeLists.txt', 'native/tests/2d-poc/native/CMakeLists.txt',
    'native/tests/2d-poc/test-node-lifetime.cpp', 'native/tests/2d-poc/test-component-model.cpp', 'native/tests/2d-poc/test-runtime-events.cpp', 'native/tests/2d-poc/native/main.cpp',
    'native/cocos/core/scene-graph/NodeLifetimeObserver.h', 'native/tests/2d-poc/verify-component-default-model.cjs'];
const definitions = [];
for (const [folder, enabled] of [['core', true], ['core-OFF', false], ['signed-ON', true], ['signed-OFF', false], ['components-only', true], ['release-ON', true], ['release-OFF', false], ['release-ON-return', true]]) {
    const file = path.join(phase, folder, 'build.ninja'), lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    const consumers = new Set(lines.filter(line => line.includes(': CXX_EXECUTABLE_LINKER') && line.includes('cocos_engine.lib'))
        .map(line => /(?:^|[\\/])?([^\\/ ]+)\.exe:/.exec(line.replace(/^build /, ''))?.[1]).filter(Boolean));
    assert.ok(consumers.size, folder + ' engine consumers');
    let engineUnits = 0, consumerUnits = 0;
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i].replaceAll('\\', '/');
        if (!line.startsWith('build ') || !line.includes(': CXX_COMPILER')) continue;
        const isEngine = line.includes('CMakeFiles/cocos_engine.dir/');
        const consumer = /CMakeFiles\/([^/]+)\.dir\//.exec(line)?.[1];
        const isConsumer = consumers.has(consumer);
        if (!isEngine && !isConsumer) continue;
        const block = []; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block.push(lines[j]);
        const define = block.find(row => row.startsWith('  DEFINES = ')) || '';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(define), enabled, folder + ' ' + line);
        if (isEngine) ++engineUnits; else ++consumerUnits;
    }
    assert.ok(engineUnits > 400 && consumerUnits > 0, folder);
    definitions.push({ folder, enabled, engineUnits, consumerUnits }); retain(file);
}
for (const name of ['component-ON', 'node-ON', 'binding-ON']) {
    const file = path.join(phase, name + '.i'), text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /isManagedComponent|_uiComponents|component->_componentId\s*=/);
    if (name === 'component-ON') assert.match(text, /Component::Component\(\)\s*:\s*_componentId\(nextComponentId\(\)\)/);
    retain(file); retain(path.join(phase, name + '.rsp'));
}
for (const name of ['component-OFF', 'node-OFF']) {
    const file = path.join(phase, name + '.i'), text = fs.readFileSync(file, 'utf8');
    assert.match(text, /isManagedComponent/); assert.match(text, /_uiComponents/); retain(file); retain(path.join(phase, name + '.rsp'));
}
const transient = read('startup-replays');
for (const name of transient.replays) {
    assert.deepEqual(owner.samples, measured(name, 'components-only', 32).samples);
}
assert.equal(fs.statSync(transient.failedLog).size, 0); retain(transient.failedLog); retain(transient.failedRunnerLog);
assert.match(fs.readFileSync(transient.failedRunnerLog, 'utf8'), /3221225480/);
const control = json(transient.controlReport);
assert.equal(control.player, hash(path.join(phase, '../node-lifetime-observers/components-only/native-2d-m6-gpu.exe')));
assert.deepEqual(control.samples, owner.samples); retain(transient.controlReport); raw('startup-control', control);
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', status: 'Default Native Component identity, Node ownership and lifecycle verified; full-frame gates remain open',
    sourceCommit: git(['rev-parse', 'HEAD']).trim(), productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })),
    compilerDefinitions: definitions, startupReplays: transient, players, sdkSHA256: sdkHash, oldSDK: oldHash, nativeIntervals: { input: 64, ownership: 32, regressions: 1350, observerRelated: 124, packets: 8, engineScriptIntervals: 0 },
    nativeTests: core, regressions, observerRegressions: extra,
    scope: ['Native Component identity is assigned in the C++ base constructor, independent of factory construction',
        'The enabled Component API has no managed predicate or borrowed Node component index',
        'Node admits retained complete objects into one strong raw-pointer component array',
        'Native activation, frame scheduling, remount and logical destruction use the same object model',
        'OFF rollback keeps its legacy backend implementation only at the compile-time boundary',
        'The CMake definition is PUBLIC so engine and consuming translation units share the same layout',
        'UITransform releases callbacks at logical retirement despite external retention',
        'Native RichText fixtures configure before first activation and exercise owned remounts, original layout assertions and retained wrappers',
        'No TS product changes, new script exports, smart pointers or native serialization'],
    validationOrdering: 'GL tests run serially. The final stack check runs only after restoring ON and observing a successful terminal build; no cache switch overlaps it.',
    limitations: ['Instrumented Windows x64/V8 and ordinary Release behavior only', 'Injected touch packets do not replace real platform input', 'This checkpoint does not claim a new performance baseline'],
    pending: ['Investigate the recorded empty-log components-only startup exit', 'Run complete current-source Windows cohort',
        'Native clone/Prefab and ScriptComponent engine base construction', 'Native state authority and implementation hiding', 'Debug/Editor, physical platform input/pixels and other supported platforms'],
    evidence: [...evidence.values()], goalComplete: false }, null, 2) + '\n');
console.log('COMPONENT_DEFAULT_MODEL_CHECKPOINT_VERIFIED ' + output);
