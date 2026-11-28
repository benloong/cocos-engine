'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'c4b246ffef', predecessorFile = 'docs/acceptance/native-2d-20261128/native-transition-dispatch.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'node-active-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'node-active-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'transition-dispatch-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'transition-dispatch-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(engineJS, predecessor.engineJS); assert.equal(probe, predecessor.probe);
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, engineJS, name);
    if (value.probe) assert.equal(value.probe, probe); return value;
}
const direct = {}, baseFixture = 'native/tests/2d-poc/transition-dispatch-fixture.js', observer = 'native/tests/2d-poc/node-active-observer.js', runner = 'native/tests/2d-poc/run-node-active.cjs';
const baseSource = fs.readFileSync(baseFixture, 'utf8'), hook = 'cases.behavior = true;'; assert.equal(baseSource.split(hook).length, 2);
const executionSource = baseSource.replace(hook, 'verifyNodeActiveObserver(); ' + hook) + '\n' + fs.readFileSync(observer, 'utf8');
const executionHash = crypto.createHash('sha256').update(executionSource).digest('hex');
for (const name of ['ON', 'getter', 'before', 'OFF', 'components-only']) {
    const portable = ['OFF', 'components-only'].includes(name), value = direct[name] = checked('api-' + name, name === 'before' ? previousPlayer : players[portable ? name : 'ON']);
    assert.equal(value.fixture, hash(baseFixture)); assert.equal(value.observer, hash(observer)); assert.equal(value.runner, hash(runner)); assert.equal(value.fixtureExecution, executionHash);
    assert.equal(value.getterOverride, name === 'getter'); assert.equal(value.samples.length, portable ? 1 : 2);
    for (const sample of value.samples) { assert.deepEqual(sample.cases, { native: !portable, behavior: true }); assert.equal(sample.collected, true); assert.equal(sample.observations.length, portable ? 13 : 20); }
    if (!portable) { assert.deepEqual(value.samples[0], value.samples[1]); for (const record of value.records) assert.deepEqual(scripts(record), [], name + ':' + record.operation); }
    assert.equal(value.records.length, value.samples[0].observations.length * value.samples.length);
    assert.deepEqual(value.samples, predecessor.direct[name === 'before' ? 'ON' : name].samples, 'unchanged transition behavior:' + name);
}
const touch = checked('touch-ON'), touchBefore = checked('touch-before', previousPlayer);
assert.deepEqual(touchBefore.samples, predecessor.inherited['node-touch'].samples);
assert.equal(touch.fixture, hash('native/tests/2d-poc/node-touch-fixture.js')); assert.equal(touchBefore.fixture, touch.fixture);
const normalized = JSON.parse(JSON.stringify(touch.samples)); assert.equal(normalized.length, 2);
for (const [index, sample] of normalized.entries()) {
    assert.equal(touchBefore.samples[index].counts.disable, 123); assert.equal(sample.counts.disable, 122); sample.counts.disable += 1;
}
assert.deepEqual(normalized, touchBefore.samples, 'only the additional native API entry disappears');
assert.equal(touch.records.length, touchBefore.records.length);
for (const [index, record] of touch.records.entries()) { assert.equal(record.operation, touchBefore.records[index].operation); assert.deepEqual(scripts(record), scripts(touchBefore.records[index]), record.operation); }
for (const record of touch.records.filter(record => record.operation === 'disable')) assert.deepEqual(scripts(record), []);
const focused = {};
for (const runnerName of ['component-state', 'node-runtime', 'scene-runtime']) for (const suffix of ['', '-getter']) {
    const name = runnerName + suffix, value = focused[name] = checked(name), baselineName = runnerName === 'scene-runtime' ? 'entry' : runnerName;
    const previous = predecessor.inherited[baselineName + (suffix || '-ON')]; assert.deepEqual(value.samples, previous.samples, name);
    assert.equal(value.records.length, previous.records.length);
    for (const [index, record] of value.records.entries()) { assert.equal(record.operation, previous.records[index].operation); assert.deepEqual(scripts(record), scripts(previous.records[index]), name + ':' + record.operation); }
}
const frame = focused['native-frame-sample'] = checked('native-frame-sample');
const previousFrame = predecessor.inherited['native-frame-sample'];
const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
assert.equal(frame.samples.length, 60); assert.deepEqual(relative(frame.samples), relative(previousFrame.samples)); assert.equal(frame.entries.max, 0);
for (const sample of frame.samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
for (const name of ['component-timers', 'widgets']) {
    const value = focused[name] = checked(name), previous = predecessor.inherited[name];
    for (const [field, expected] of Object.entries(previous)) if (!['player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(value[field], expected, name + ':' + field);
}
const driver = focused.driver = checked('driver');
assert.equal(driver.player, players.ON); assert.equal(driver.native, true);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], predecessor.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'transition-dispatch-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, predecessor.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const cppFile = 'native/cocos/bindings/manual/jsb_scene_manual.cpp';
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean), [cppFile]);
assert.equal(git('diff', '--name-only', parent, '--', 'cocos', 'pal', 'exports', 'cc.config.json', 'native/CMakeLists.txt', 'native/cocos/core'), '');
assert.equal(git('ls-files', '--others', '--exclude-standard', '--', 'cocos', 'pal', 'exports'), '');
const currentCPP = fs.readFileSync(cppFile, 'utf8').replace(/\r\n/g, '\n').trimEnd();
const callback = 'bool runtimeSetNodeActive(se::State &state) {\n    bool value;\n    if (state.args().size() != 1 || !sevalue_to_native(state.args()[0], &value)) return false;\n    static_cast<cc::Node *>(state.thisObject()->getPrivateData())->setActive(value);\n    return true;\n}\n';
const registration = ' || !register_native_node_runtime_method(__jsb_cc_Node_proto, "setActive", runtimeSetNodeActive, true)';
assert.ok(currentCPP.includes(callback) && currentCPP.includes(registration));
assert.equal(currentCPP.replace(callback, '').replace(registration, ''), git('show', parent + ':' + cppFile).replace(/\r\n/g, '\n').trimEnd());
for (const [file, expected] of Object.entries(predecessor.sourceHashes)) if (file !== cppFile) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', cppFile).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n'); assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const formatFile = path.join(directory, 'node-active-format.log'), format = fs.readFileSync(formatFile, 'utf8'); assert.ok(format.includes('clang-format version 12.0.1') && format.includes('NATIVE_FORMAT_OK files=1'));
const logFile = path.join(directory, 'node-active-regressions.log'), log = fs.readFileSync(logFile, 'utf8'); assert.ok(log.includes('NODE_ACTIVE_REGRESSIONS_OK')); assert.doesNotMatch(log, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...log.matchAll(/^NODE_ACTIVE_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), ['touch-before', ...Object.keys(focused), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const inheritedChecks = { evidence: hash(predecessorFile), file: predecessorFile, rerun: false, reason: 'Only one binding-private canonical call registration changed. JSB/Web/build configuration/core and inherited test sources unchanged. Focused activation/input/frame/render/rollback checks rerun below', inheritedProfiles: 111, checks: {} };
for (const name of ['tsc', 'jest', 'web']) { const file = path.join(directory, 'transition-dispatch-' + name + '.log'); assert.equal(hash(file), predecessor.logs[name]); inheritedChecks.checks[name] = { hash: hash(file), rerun: false }; }
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const sourceFiles = [cppFile, 'native/.clang-format', baseFixture, observer, runner, 'native/tests/2d-poc/run-node-active-regressions.cjs', 'native/tests/2d-poc/verify-node-active.cjs', probeFile];
const report = { date: '2026-11-28', phase: 65, parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    canonicalNodeActiveBindingDirectGate: true, actualGetterAndOverrideGate: true, componentActivationOrderAndErrorGate: true, scopedEngineJSZeroGate: true, wrapperCollectionGate: true,
    vmRestartGate: true, componentOnlyAndOFFGate: true, releaseRollbackGate: true, nativeCPPFormatGate: true, jsbUnchangedGate: true, webUnchangedGate: true,
    noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noSmartPointerAddedGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    logs: { format: hash(formatFile), regressions: hash(logFile) }, direct, touch, touchBefore, focused, cameras, rollback, inheritedChecks,
    limitations: ['Canonical Node/Scene setActive uses the existing binding-private method table and C++ Node::setActive. Actual method/getter replacement and borrowed receivers keep the original fallback',
        'Touch disable BeforeCallEntered falls from 123 to 122 in both VMs; every other observed touch count, behavior and executed-script range is unchanged. Both versions execute no engine script in this scope',
        '20 scoped transition/API cases run in two VMs for normal/getter/previous-player, plus 13 portable OFF/component-only cases. Getter observer checks actual Node.setActive lookup; lifecycle errors and wrapper collection remain covered',
        '14 focused regression profiles (including three camera configurations), fresh touch ON and ordinary Release ON/OFF/ON are rerun. The wider 111-profile baseline and TSC/Jest/HTML5/core/startup-negative evidence are explicitly inherited, not rerun',
        'No claim about CPU/allocation/GC performance, complete constructor/pipeline/state ownership/internal hiding, Editor/non-JIT/other platforms/backends/physical touch. Historical 0xC0000008 startup risk remains open; whole-frame and default promotion remain false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_NODE_ACTIVE_VERIFIED', output);
