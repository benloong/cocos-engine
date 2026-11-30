'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/component-public-api'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-component-public-api-checkpoint.json'));
const evidence = new Map(), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const text = file => fs.readFileSync(retain(file), 'utf8');
const json = file => JSON.parse(text(file).replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sdk = hash(retain(path.join(phase, 'data/src/cocos-js/cc.js')));
const oldSDK = 'ea12a566a8c1c6bc9829f1920870bff1c66a021df7d4b8a3209f3157609bcaef';
assert.notEqual(sdk, oldSDK);
assert.equal(hash(retain(path.join(phase, '../canvas-shell-cleanup/data/src/cocos-js/cc.js'))), oldSDK);
assert.match(text(path.join(phase, 'sdk-build.log')), /M6_GPU_ENGINE_READY/);
const previous = json(path.join(root, 'docs/acceptance/native-2d-20261130/native-canvas-shell-cleanup-checkpoint.json'));
const configurations = [['signed-ON', 'ON', 'ON', true], ['release-ON', 'ON', 'ON', false],
    ['signed-OFF', 'OFF', 'OFF', true], ['release-OFF', 'OFF', 'OFF', false],
    ['components-only', 'ON', 'OFF', true], ['release-ON-return', 'ON', 'ON', false], ['signed-ON-restored', 'ON', 'ON', true]];
const players = {}, definitions = [];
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
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|COMPONENT_PUBLIC_API_FAILED|NODE_ADD_COMPONENT_FAILED|NODE_CLONE_BRIDGE_FAILED|RICHTEXT_INPUT_FAILED|RICHTEXT_OWNERSHIP_FAILED/);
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
const api = measured('api-ON', 'signed-ON', 78), before = read('api-before');
assert.equal(before.player, previous.players['signed-ON'].sha256); assert.equal(before.engineJS, sdk); raw('api-before', before);
assert.equal(api.fixture, hash(retain(path.join(__dirname, 'component-public-api-fixture.js'))));
assert.equal(api.runner, hash(retain(path.join(__dirname, 'run-component-public-api.cjs'))));
assert.equal(before.fixture, api.fixture); assert.equal(before.runner, api.runner);
assert.deepEqual(api.samples, before.samples);
assert.equal(before.records.filter(row => engine(row).length).length, 76);
assert.equal(api.records.filter(row => engine(row).length).length, 0);
for (const [name, player, count, sdkHash] of [['api-release-ON', 'release-ON', 0, sdk],
    ['api-release-ON-return', 'release-ON-return', 0, sdk], ['api-ON-restored', 'signed-ON-restored', 78, sdk],
    ['api-old-sdk', 'signed-ON', 78, oldSDK], ['api-components-only', 'components-only', 78, sdk]]) {
    const report = measured(name, player, count, sdkHash);
    assert.equal(report.fixture, api.fixture); assert.equal(report.runner, api.runner);
    assert.deepEqual(api.samples, report.samples, name);
    if (count) assert.equal(report.records.filter(row => engine(row).length).length,
        name === 'api-ON-restored' ? 0 : name === 'api-components-only' ? 78 : 76, name);
}
const cleanup = measured('cleanup-ON', 'signed-ON', 52);
assert.deepEqual(cleanup.samples, json(path.join(phase, '../canvas-shell-cleanup/cleanup-ON.json')).samples);
assert.equal(cleanup.records.filter(row => engine(row).length).length, 0);
const regressions = [];
for (const [name, count] of [['input', 64], ['ownership', 32], ['renderer-public-api', 170], ['sprite-public-api', 320], ['label-public-api', 398],
    ['color-views', 68], ['color-views-getter', 68], ['vec2-constructor', 140], ['renderer-restoration', 186], ['root-owner', 20],
    ['widget-operations', 26], ['button-pointer', 38], ['button-bindings', 40]]) {
    const report = measured(name + '-ON', 'signed-ON', count);
    assert.equal(report.records.filter(row => engine(row).length).length, 0, name);
    if (report.samples) assert.deepEqual(report.samples, json(path.join(phase, '../canvas-shell-cleanup', name + '-ON.json')).samples, name);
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
    assert.deepEqual(report.samples, json(path.join(phase, '../canvas-shell-cleanup', name + '-ON.json')).samples);
    if (name !== 'prefab-script') assert.equal(report.records.filter(row => engine(row).length).length, name === 'add' ? 4 : 0, name);
}
const stack = read('stack'); assert.equal(stack.source, hash(retain(path.join(root, 'native/cocos/bindings/manual/NativeNodeRuntime.cpp'))));
assert.equal(stack.runner, hash(retain(path.join(__dirname, 'run-native-dispatch-stack.cjs'))));
assert.equal(stack.frames.current.bytes, 64); assert.ok(stack.frames.body.bytes < 32768);
assert.ok(stack.frames.componentPublic.bytes < 16384);
assert.match(text(path.join(phase, 'jest.log')), /Tests:\s+47 passed, 47 total/); assert.equal(read('jest-result').exitCode, 0);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
assert.equal(read('tsc-result').exitCode, 0); assert.equal(text(path.join(phase, 'tsc.log')), '');
for (const name of ['generated-scene.cpp', 'generated-2d.cpp']) {
    const exports = file => [...text(file).matchAll(/\bbool\s+(js_cc_\w+)\(se::State/g)].map(match => match[1]).sort();
    assert.deepEqual(exports(path.join(phase, name)), exports(path.join(phase, '../canvas-shell-cleanup', name)), name + ' public binding method list');
    assert.doesNotMatch(text(path.join(phase, name)), /isViewListening|setViewListening|invoke_native_canvas_view/);
}
const base = 'b72bba1d76', changed = git(['diff', base, '--name-only', '--', 'cocos', 'native/cocos']).split(/\r?\n/).filter(Boolean);
assert.ok(changed.every(file => file.startsWith('native/cocos/') || file.endsWith('.jsb.ts')));
assert.deepEqual(changed.filter(file => file.startsWith('native/cocos/')), ['native/cocos/bindings/manual/NativeNodeRuntime.cpp']);
const added = git(['diff', base, '--unified=0', '--', 'native/cocos']).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(added, /\b(unique_ptr|shared_ptr|IntrusivePtr|make_unique|make_shared|setBorrowedNode)\b|\bserialize\(|\bdeserialize\(/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
const sources = [...changed, 'native/tests/2d-poc/component-public-api-fixture.js', 'native/tests/2d-poc/run-component-public-api.cjs',
    'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-component-public-api.cjs'];
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', sourceCommit: git(['rev-parse', 'HEAD']),
    status: 'Native Component public access and Node delegation verified; final frame gates remain open',
    productSources: sources.map(file => ({ path: file, sha256: hash(path.join(root, file)) })), sdk, oldSDK, players, definitions,
    componentAPI: { intervals: 78, beforeEngineIntervals: 76, engineIntervals: 0, behaviorIdentical: true },
    controls: { oldPlayerEngineIntervals: 76, oldSDKEngineIntervals: 76, directorOFFEngineIntervals: 78,
        ordinaryRelease: 'No execution probe; behavioral comparison only' },
    nativeCore: { unchanged: true, inheritedCheckpoint: 'native-canvas-shell-cleanup-checkpoint.json', newRunClaimed: false },
    regressions, zeroEngineIntervals: 1570, pointerPackets: 8, cloneIntervals: 36, prefabConstructionIntervals: 50,
    pending: ['Unknown-class diagnostics still enter requiring-frame peek and loading error reporting', 'Component._instantiate and explicit super-constructor compatibility',
        'Old SDK and Director OFF keep their former shell algorithms', 'Native Prefab, Scene/SceneGlobals',
        'Private binding surface audit and removal of residual implementation exports',
        'Full current-source Windows cohort, startup stability, performance, DEBUG/Editor and other platforms'],
    fullCurrentSourceWindowsCohortAccepted: false, performanceAccepted: false, goalComplete: false, evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('COMPONENT_PUBLIC_API_CHECKPOINT_VERIFIED ' + output);
