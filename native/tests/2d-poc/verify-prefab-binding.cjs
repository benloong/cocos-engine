'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/prefab-binding'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-binding-checkpoint.json'));
const evidence = new Map(), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const text = file => fs.readFileSync(retain(file), 'utf8');
const json = file => JSON.parse(text(file).replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sdk = hash(retain(path.join(phase, 'data/src/cocos-js/cc.js')));
const oldSDK = '6f26fc9caa29edbf8cf1e3ae5824ac4cf674bcc9404e0edec75ce774ca24cd1e';
assert.notEqual(sdk, oldSDK);
assert.equal(hash(retain(path.join(phase, '../component-public-api/data/src/cocos-js/cc.js'))), oldSDK);
assert.match(text(path.join(phase, 'sdk-build.log')), /M6_GPU_ENGINE_READY/);
const previous = json(path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-core-checkpoint.json'));
const configurations = [['signed-ON', 'ON', 'ON', true], ['release-ON', 'ON', 'ON', false],
    ['signed-OFF', 'OFF', 'OFF', true], ['release-OFF', 'OFF', 'OFF', false],
    ['components-only', 'ON', 'OFF', true], ['release-ON-return', 'ON', 'ON', false], ['signed-ON-restored', 'ON', 'ON', true]];
const players = {}, definitions = [];
const coreTests = ['cc2d_prefab_core', 'cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime'];
for (const folder of ['core-ON', 'core-OFF']) {
    const enabled = folder === 'core-ON', directory = path.join(phase, folder), cache = text(path.join(directory, 'CMakeCache.txt'));
    const build = json(path.join(directory, 'build-result.json')); assert.equal(build.exitCode, 0);
    assert.equal(build.player, hash(retain(path.join(directory, 'cc2d_prefab_core.exe'))));
    assert.match(text(path.join(phase, folder + '-build.log')), /Linking CXX executable cc2d_prefab_core.exe/);
    for (const option of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + option + ':BOOL=' + (enabled ? 'ON' : 'OFF') + '$', 'm'));
    const results = json(path.join(directory, 'results.json')); assert.equal(results.length, coreTests.length);
    for (const name of coreTests) {
        assert.equal(results.find(row => row.test === name)?.exitCode, 0);
        retain(path.join(directory, name + '.exe'));
        const log = text(path.join(directory, name + '.log')); assert.ok(log.length); assert.doesNotMatch(log, /FAILED|Assertion failed/);
    }
    assert.match(text(path.join(directory, 'cc2d_prefab_core.log')), /PREFAB_CORE_VERIFIED cycles=50 vm=false/);
    const lines = text(path.join(directory, 'build.ninja')).split(/\r?\n/); let units = 0;
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i].replaceAll('\\', '/'); if (!line.startsWith('build ') || !line.includes(': CXX_COMPILER')) continue;
        if (!line.includes('CMakeFiles/cocos_engine.dir/') && !coreTests.includes(/CMakeFiles\/([^/]+)\.dir\//.exec(line)?.[1])) continue;
        let block = ''; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block += lines[j] + '\n';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(/^  DEFINES = (.*)$/m.exec(block)?.[1] || ''), enabled, folder + ' ' + line); ++units;
    }
    assert.ok(units > 400);
}
const cmake = text(path.join(root, 'native/CMakeLists.txt'));
const directorBlock = /if\(CC_NATIVE_DIRECTOR\)\s+set_property\(SOURCE ([\s\S]*?)APPEND PROPERTY COMPILE_DEFINITIONS CC_NATIVE_DIRECTOR=1\)/.exec(cmake);
assert.ok(directorBlock, 'source-scoped Director configuration');
const directorSources = [...directorBlock[1].matchAll(/\$\{CWD\}\/([^\s]+)/g)].map(match => match[1]);
assert.ok(directorSources.length > 20);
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
for (const [folder, enabled] of configurations.map(([name, api]) => [name, api === 'ON'])) {
    const lines = text(path.join(phase, folder, 'build.ninja')).split(/\r?\n/);
    const consumers = new Set(lines.filter(line => line.includes(': CXX_EXECUTABLE_LINKER') && line.includes('cocos_engine.lib'))
        .map(line => /(?:^|[\\/])?([^\\/ ]+)\.exe:/.exec(line.replace(/^build /, ''))?.[1]).filter(Boolean));
    let engineUnits = 0, consumerUnits = 0, directorUnits = 0;
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i].replaceAll('\\', '/');
        if (!line.startsWith('build ') || !line.includes(': CXX_COMPILER')) continue;
        const engine = line.includes('CMakeFiles/cocos_engine.dir/');
        const consumer = consumers.has(/CMakeFiles\/([^/]+)\.dir\//.exec(line)?.[1]);
        if (!engine && !consumer) continue;
        let block = ''; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block += lines[j] + '\n';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(/^  DEFINES = (.*)$/m.exec(block)?.[1] || ''), enabled, folder + ' ' + line);
        const director = /(?:^|\s)-DCC_NATIVE_DIRECTOR=1(?:\s|$)/.test(/^  DEFINES = (.*)$/m.exec(block)?.[1] || '');
        assert.equal(director, players[folder].director === 'ON' && directorSources.some(source => line.includes('/' + source + '.obj:')),
            folder + ' source-scoped Director ' + line);
        if (director) ++directorUnits;
        if (engine) ++engineUnits; else ++consumerUnits;
    }
    assert.ok(engineUnits > 400 && consumerUnits > 0);
    assert.equal(directorUnits, players[folder].director === 'ON' ? directorSources.length : 0);
    definitions.push({ folder, enabled, engineUnits, consumerUnits, directorUnits });
}
const engine = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
function raw(name, report) {
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const file = report.logFile || /[A-Za-z]:\\[^\r\n]*\\player\.log/.exec(consoleText)?.[0];
    assert.ok(file, name + ' player log'); const log = text(file);
    if (/^[a-f0-9]{64}$/i.test(report.log || '')) assert.equal(hash(file), report.log);
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|PREFAB_BINDING_FAILED|NODE_ADD_COMPONENT_FAILED|NODE_CLONE_BRIDGE_FAILED|RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED/);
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
const normalize = report => report.samples.map(({ diagnostics, ...sample }) => sample);
const api = measured('binding-ON', 'signed-ON', 30), before = read('binding-before');
assert.equal(before.player, previous.player); assert.equal(before.engineJS, sdk); raw('binding-before', before);
assert.equal(api.fixture, hash(retain(path.join(__dirname, 'prefab-binding-fixture.js'))));
assert.equal(api.runner, hash(retain(path.join(__dirname, 'run-prefab-binding.cjs'))));
assert.equal(before.fixture, api.fixture); assert.equal(before.runner, api.runner);
assert.deepEqual(normalize(api), normalize(before));
assert.equal(before.records.filter(row => engine(row).length).length, 26);
assert.equal(api.records.filter(row => engine(row).length).length, 6);
assert.deepEqual([...new Set(api.records.filter(row => engine(row).length).map(row => row.operation))], ['init-default', 'on-loaded', 'deserialize']);
for (const sample of api.samples) assert.deepEqual(sample.diagnostics, { bound: true, scriptedCycleRetained: true });
for (const sample of before.samples) assert.deepEqual(sample.diagnostics, { bound: false, scriptedCycleRetained: true });
for (const [name, player, count, sdkHash, bound] of [['binding-release-ON', 'release-ON', 0, sdk, true],
    ['binding-release-ON-return', 'release-ON-return', 0, sdk, true], ['binding-ON-restored', 'signed-ON-restored', 30, sdk, true],
    ['binding-old-sdk', 'signed-ON', 30, oldSDK, false], ['binding-components-only', 'components-only', 30, sdk, false]]) {
    const report = measured(name, player, count, sdkHash);
    assert.equal(report.fixture, api.fixture); assert.equal(report.runner, api.runner);
    assert.deepEqual(normalize(api), normalize(report), name);
    for (const sample of report.samples) assert.deepEqual(sample.diagnostics, { bound, scriptedCycleRetained: true });
}
const cleanup = measured('cleanup-ON', 'signed-ON', 52);
assert.deepEqual(cleanup.samples, json(path.join(phase, '../component-public-api/cleanup-ON.json')).samples);
assert.equal(cleanup.records.filter(row => engine(row).length).length, 0);
const componentAPI = measured('component-api-ON', 'signed-ON', 78);
assert.deepEqual(componentAPI.samples, json(path.join(phase, '../component-public-api/api-ON.json')).samples);
assert.equal(componentAPI.records.filter(row => engine(row).length).length, 0);
const regressions = [];
for (const [name, count] of [['input', 64], ['ownership', 32], ['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186], ['root-owner', 20],
    ['widget-operations', 26], ['button-pointer', 38], ['button-bindings', 40]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    if (report.samples) assert.deepEqual(report.samples, json(path.join(phase, '../component-public-api', name + '-ON.json')).samples, name);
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
    assert.deepEqual(report.samples, json(path.join(phase, '../component-public-api', name + '-ON.json')).samples);
    if (name !== 'prefab-script') assert.equal(report.records.filter(row => engine(row).length).length, name === 'add' ? 4 : 0, name);
}
const stack = read('stack'); assert.equal(stack.source, hash(retain(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))));
const startup = read('startup-failure'); assert.equal(startup.exitCode, '0xc0000008'); assert.equal(startup.playerLogBytes, 0);
assert.equal(startup.player.toLowerCase(), players['signed-ON'].sha256); retain(startup.playerLog); text(path.join(phase, 'startup-debug.log'));
assert.equal(stack.runner, hash(retain(path.join(__dirname, 'run-native-dispatch-stack.cjs'))));
assert.equal(stack.frames.current.bytes, 64); assert.ok(stack.frames.body.bytes < 32768);
assert.ok(stack.frames.prefab.bytes < 16384);
assert.match(text(path.join(phase, 'jest.log')), /Tests:\s+47 passed, 47 total/); assert.equal(read('jest-result').exitCode, 0);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
assert.equal(read('tsc-result').exitCode, 0); assert.equal(text(path.join(phase, 'tsc.log')), '');
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    const exports = file => [...text(file).matchAll(/\bbool\s+(js_cc_\w+)\(se::State/g)].map(match => match[1]).sort();
    assert.deepEqual(exports(path.join(phase, name)), exports(path.join(phase, '../component-public-api', name)), name + ' public binding method list');
    assert.doesNotMatch(text(path.join(phase, name)), /isViewListening|setViewListening|invoke_native_canvas_view/);
}
const assets = text(path.join(phase, 'generated-assets.cpp'));
const assetExports = value => [...value.matchAll(/\bbool\s+(js_cc_\w+)\(se::State/g)].map(match => match[1]).sort();
const previousAssets = text(path.join(phase, '../prefab-core/generated-assets.cpp'));
assert.deepEqual(assetExports(assets).filter(name => !name.startsWith('js_cc_Prefab_')), assetExports(previousAssets));
assert.doesNotMatch(assets, /NodeCloneContext|DataChangedCallback|getInstantiationCount|setInstantiationCount/);
assert.ok(assets.includes('Class::create("Prefab"'));
const base = '394a5639d6', changed = git(['diff', base, '--name-only', '--', 'cocos', 'native/cocos']).split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.startsWith('native/cocos/') || file.endsWith('.jsb.ts') || file === 'cocos/scene-graph/prefab/prefab.legacy.ts'));
assert.equal(text(path.join(root, 'cocos/scene-graph/prefab/prefab.legacy.ts')), text(path.join(root, 'cocos/scene-graph/prefab/prefab.ts')));
const config = json(path.join(root, 'cc.config.json')), originalConfig = JSON.parse(git(['show', base + ':cc.config.json']));
const mapping = config.moduleOverrides.find(row => row.overrides?.['cocos/scene-graph/prefab/prefab.ts']);
assert.ok(mapping.test.includes('NATIVE')); assert.equal(mapping.overrides['cocos/scene-graph/prefab/prefab.ts'], 'cocos/scene-graph/prefab/prefab.jsb.ts');
delete mapping.overrides['cocos/scene-graph/prefab/prefab.ts']; assert.deepEqual(config, originalConfig);
const added = git(['diff', base, '--unified=0', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sources = [...changed, 'native/tests/2d-poc/prefab-binding-fixture.js', 'native/tests/2d-poc/run-prefab-binding.cjs',
    'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-prefab-binding.cjs'];
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', sourceCommit: git(['rev-parse', 'HEAD']),
    status: 'Native Prefab identity, shell and control verified; script ownership cycles, cache and nested algorithms remain open',
    productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })), sdk, oldSDK, players, definitions,
    prefabBinding: { intervals: 30, beforeEngineIntervals: 26, engineIntervals: 6, behaviorIdentical: true },
    controls: { oldPlayerEngineIntervals: 26,
        ordinaryRelease: 'No execution probe; behavioral comparison only' },
    nativeCore: { configurations: 2, testsPerConfiguration: 4, newRunClaimed: true },
    regressions, zeroEngineIntervals: 1570, pointerPackets: 8, cloneIntervals: 36, prefabConstructionIntervals: 50,
    scriptPeerCycleGCClosed: false, nativePrefabComplete: false, startupStabilityAccepted: false, startupFailure: startup,
    pending: ['Pre-existing mounted component roots retain template peer cycles', 'Pure C++ Asset ownership and wrapper tracing', 'Native JIT/cache and nested prefab semantics', 'Unknown-class diagnostics still enter requiring-frame peek and loading error reporting', 'Component._instantiate and explicit super-constructor compatibility',
        'Old SDK and Director OFF keep their former shell algorithms', 'Native Prefab, Scene/SceneGlobals',
        'Private binding surface audit and removal of residual implementation exports',
        'Full current-source Windows cohort, startup stability, performance, DEBUG/Editor and other platforms'],
    fullCurrentSourceWindowsCohortAccepted: false, performanceAccepted: false, goalComplete: false, evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('PREFAB_BINDING_CHECKPOINT_VERIFIED ' + output);
