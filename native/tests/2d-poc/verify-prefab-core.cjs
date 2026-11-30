'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..'), phase = path.resolve(process.argv[2] || path.join(__dirname, 'build/native-director-stage3/prefab-core'));
const output = path.resolve(process.argv[3] || path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-core-checkpoint.json'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), evidence = new Map();
const retain = file => { file = path.resolve(file); evidence.set(file, { path: file, sha256: hash(file) }); return file; };
const text = file => fs.readFileSync(retain(file), 'utf8'), json = file => JSON.parse(text(file).replace(/^\uFEFF/, ''));
const read = name => json(path.join(phase, name + '.json'));
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const tests = ['cc2d_prefab_core', 'cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime'], definitions = [];
for (const folder of ['core-ON', 'core-OFF']) {
    const enabled = folder === 'core-ON', directory = path.join(phase, folder), build = json(path.join(directory, 'build-result.json'));
    assert.equal(build.exitCode, 0); assert.equal(build.player, hash(retain(path.join(directory, 'cc2d_prefab_core.exe'))));
    for (const source of build.sources) assert.equal(source.sha256, hash(retain(path.join(root, source.path))));
    const cache = text(path.join(directory, 'CMakeCache.txt'));
    for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(cache, new RegExp('^' + key + ':BOOL=' + (enabled ? 'ON' : 'OFF') + '$', 'm'));
    assert.match(text(path.join(phase, enabled ? 'core-ON-rebuild.log' : 'core-OFF-build.log')), /Linking CXX executable cc2d_prefab_core.exe/);
    const results = json(path.join(directory, 'results.json')); assert.equal(results.length, tests.length);
    for (const name of tests) {
        assert.equal(results.find(row => row.test === name)?.exitCode, 0);
        const log = text(path.join(directory, name + '.log')); assert.ok(log.length); assert.doesNotMatch(log, /FAILED|Assertion failed/);
        retain(path.join(directory, name + '.exe'));
    }
    assert.match(text(path.join(directory, 'cc2d_prefab_core.log')), /PREFAB_CORE_VERIFIED cycles=50 vm=false/);
    assert.match(text(path.join(directory, 'cc2d_node_clone_core.log')), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    assert.match(text(path.join(directory, 'cc2d_component_model.log')), new RegExp('COMPONENT_MODEL_VERIFIED cycles=100 mode=' + (enabled ? 'ON' : 'OFF') + ' vm=false'));
    const lines = text(path.join(directory, 'build.ninja')).split(/\r?\n/); let engineUnits = 0, consumerUnits = 0;
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i].replaceAll('\\', '/'); if (!line.startsWith('build ') || !line.includes(': CXX_COMPILER')) continue;
        const engine = line.includes('CMakeFiles/cocos_engine.dir/'), consumer = tests.includes(/CMakeFiles\/([^/]+)\.dir\//.exec(line)?.[1]);
        if (!engine && !consumer) continue;
        let block = ''; for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); ++j) block += lines[j] + '\n';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(/^  DEFINES = (.*)$/m.exec(block)?.[1] || ''), enabled, folder + ' ' + line);
        if (engine) ++engineUnits; else ++consumerUnits;
    }
    assert.ok(engineUnits > 400 && consumerUnits === tests.length); definitions.push({ folder, enabled, engineUnits, consumerUnits });
}
const player = hash(retain(path.join(phase, 'signed-ON/native-2d-m6-gpu.exe'))), playerBuild = json(path.join(phase, 'signed-ON/build-result.json'));
assert.equal(playerBuild.exitCode, 0); assert.equal(playerBuild.player, player);
const playerCache = text(path.join(phase, 'signed-ON/CMakeCache.txt'));
for (const key of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(playerCache, new RegExp('^' + key + ':BOOL=ON$', 'm'));
assert.match(playerCache, /^CMAKE_CXX_FLAGS_RELEASE:STRING=.*RECORD_JSB_INVOKING/m);
for (const source of playerBuild.sources) assert.equal(source.sha256, hash(retain(path.join(root, source.path))));
assert.match(text(path.join(phase, 'signed-ON/build.log')), /Linking CXX executable native-2d-m6-gpu.exe/);
const sdkFile = path.join(phase, '../component-public-api/data/src/cocos-js/cc.js'), sdk = hash(retain(sdkFile));
assert.equal(sdk, '6f26fc9caa29edbf8cf1e3ae5824ac4cf674bcc9404e0edec75ce774ca24cd1e');
const previous = json(path.join(root, 'docs/acceptance/native-2d-20261130/native-component-public-api-checkpoint.json'));
const engine = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
const regressions = [];
for (const [name, prior, count, zero] of [['prefab-script-ON', 'prefab-script-ON', 50, false], ['clone-ON', 'clone-ON', 36, true],
    ['component-api-ON', 'api-ON', 78, true], ['cleanup-ON', 'cleanup-ON', 52, true], ['constructor-ON', 'constructor-ON', 30, true], ['root-owner-ON', 'root-owner-ON', 20, true]]) {
    const report = read(name), before = json(path.join(phase, '../component-public-api', prior + '.json'));
    assert.equal(report.player, player); assert.equal(report.engineJS, sdk); assert.equal(report.records.length, count);
    assert.deepEqual(report.samples, before.samples);
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const logFile = report.logFile || /[A-Za-z]:\\[^\r\n]*\\player\.log/.exec(consoleText)?.[0]; assert.ok(logFile, name + ' player log');
    const log = text(logFile);
    if (/^[a-f0-9]{64}$/i.test(report.log || '')) assert.equal(hash(logFile), report.log);
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR|PREFAB_SCRIPT_FAILED|NODE_CLONE_BRIDGE_FAILED|COMPONENT_PUBLIC_API_FAILED|CANVAS_SHELL_CLEANUP_FAILED/);
    const raw = log.split(/\r?\n/).filter(line => line.startsWith('FRAME_COVERAGE ')).map(line => JSON.parse(line.slice(15)));
    assert.deepEqual(report.records.map(({ operation, ...row }) => row), raw.filter(row => row.kind === 'callback-after').map(row => ({ scripts: row.scripts })));
    const remaining = report.records.filter(row => engine(row).length).length;
    assert.equal(remaining, zero ? 0 : before.records.filter(row => engine(row).length).length);
    regressions.push({ name, intervals: count, engineIntervals: remaining });
}
for (const name of ['composite-ON', 'camera-canvas-ON']) {
    const report = read(name); assert.equal(report.player, player); assert.equal(report.engineJS, sdk);
    const consoleText = text(path.join(phase, 'runner-' + name + '.log'));
    const log = report.logFile || /[A-Za-z]:\\[^\r\n]*\\player\.log/.exec(consoleText)?.[0]; assert.ok(log); text(log);
}
const generated = text(path.join(phase, 'generated-assets.cpp'));
assert.doesNotMatch(generated, /\bjs_cc_Prefab_|registerClass<cc::Prefab/);
assert.match(text(path.join(phase, 'format.log')), /clang-format version 12\.0\.1[\s\S]*PASS:/);
text(path.join(phase, 'core-ON-build.log')); // Initial harness compile failure is retained alongside its successful rebuild.
const sources = ['native/cocos/core/assets/Prefab.cpp', 'native/cocos/core/assets/Prefab.h', 'native/cocos/core/assets/AssetsModuleHeader.h',
    'native/CMakeLists.txt', 'native/tests/2d-poc/native/CMakeLists.txt', 'native/tests/2d-poc/test-prefab-core.cpp', 'native/tests/2d-poc/verify-prefab-core.cjs'];
for (const name of sources) retain(path.join(root, name));
const changed = git(['diff', '4db1825a64', '--name-only', '--', 'cocos', 'native/cocos']); assert.ok(!changed.split(/\r?\n/).some(name => name.startsWith('cocos/')));
const cpp = text(path.join(root, 'native/cocos/core/assets/Prefab.cpp')) + text(path.join(root, 'native/cocos/core/assets/Prefab.h'));
assert.doesNotMatch(cpp, /\b(unique_ptr|shared_ptr|IntrusivePtr|setBorrowedNode|serialize|deserialize)\b/);
assert.equal(hash(retain(path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js'))), '44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db');
fs.writeFileSync(output, JSON.stringify({ date: '2026-11-30', sourceCommit: git(['rev-parse', 'HEAD']), status: 'Native Prefab object and graph transaction verified; script binding and cache/nested semantics remain open',
    configurations: 2, testsPerConfiguration: tests.length, cloneCyclesPerConfiguration: 50, definitions, player, sdk, regressions,
    previousCheckpoint: previous.sourceCommit, publicPrefabStillScript: true, newScriptTypeExported: false, nativePrefabComplete: false,
    pending: ['Prefab JSB shell and canonical public identity', 'Template wrapper ownership, user fields and cyclic GC', 'Native cache policy and rootToRedirect',
        'Nested prefab expansion, mounted nodes/components and target overrides', 'Component._instantiate', 'Scene/SceneGlobals and full current-source frame/release gates'],
    goalComplete: false, evidence: [...evidence.values()] }, null, 2) + '\n');
console.log('PREFAB_CORE_CHECKPOINT_VERIFIED ' + output);
