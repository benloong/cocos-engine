'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hashBytes = value => crypto.createHash('sha256').update(value).digest('hex');
const hash = file => hashBytes(fs.readFileSync(file)), read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const predecessor = 'df0f2d865f', baselineFile = 'docs/acceptance/native-2d-20261129/native-builtin-shadow.json';
const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
const player = (name, release = false) => path.join(directory, 'director-state-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const releasePlayers = Object.fromEntries(['ON', 'OFF'].map(name => [name, hash(player(name, true))]));
const scripts = record => record.scripts.filter(value => value.url !== 'main.js').map(value => ({ url: value.url,
    functions: value.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
const loading = {}, residuals = new Set(['state-load-busy', 'state-error-complete', 'state-load-missing', 'state-borrowed-busy']);
for (const name of ['ON', 'before', 'OFF', 'components-only', 'release-ON', 'release-OFF']) {
    const file = path.join(directory, 'director-state-loading-' + name + '.json'), value = read(path.basename(file));
    const native = name === 'ON' || name === 'release-ON', release = name.startsWith('release-');
    assert.equal(value.player, name === 'before' ? baseline.players.ON : release ? releasePlayers[name.slice(8)] : players[name]);
    assert.equal(value.engineJS, baseline.engineJS); assert.equal(value.fixture, hash(path.join(__dirname, 'director-state-fixture.js')));
    assert.equal(value.runner, hash(path.join(__dirname, 'run-director-state.cjs')));
    assert.equal(value.samples.length, native ? 2 : 1);
    for (const sample of value.samples) {
        assert.equal(sample.native, native); assert.equal(sample.behavior, true); assert.equal(sample.losslessNames, 8); assert.equal(sample.invalidWrites, native ? 5 : 0);
        assert.equal(sample.observations.length, native ? 21 : 16);
    }
    assert.equal(value.records.length, release ? 0 : value.samples[0].observations.length * value.samples.length);
    if (native && !release) for (const record of value.records) {
        if (!residuals.has(record.operation)) assert.deepEqual(scripts(record), [], record.operation);
        else assert.ok(scripts(record).length > 0, 'retain diagnostic-script calibration:' + record.operation);
    }
    loading[name] = { sha256: hash(file), ...value, records: value.records.map(record => ({ operation: record.operation, engineScripts: scripts(record) })) };
}
const ignored = new Set(['samples', 'records', 'player', 'runner', 'log', 'diagnosticOnly', 'performanceComparable']);
const inherited = {}, comparison = [], maintenanceFrames = {}, cameraFrames = {}, nativeSampleFrames = {};
function maintenanceExecution(value, label) {
    assert.equal(value.records.length, 28, label);
    maintenanceFrames[label] = [value.records[0].frame, value.records[14].frame];
    for (const [index, record] of value.records.entries()) {
        assert.ok(Number.isInteger(record.frame) && record.frame > 0, label);
        assert.equal(record.frame, value.records[index < 14 ? 0 : 14].frame, label + ':one synchronous interval per VM');
    }
    // Startup frame numbers depend on wall-clock loading; preserve every
    // operation, script identity, function range/count and per-VM grouping.
    return { ...value, records: value.records.map(({ frame, ...record }) => record) };
}
function maintenanceBatcherExecution(value, label) {
    assert.deepEqual(value.records.map(record => record.operation), ['query', 'sort', 'query', 'sort', 'destroy']);
    maintenanceFrames[label + 'Batcher'] = value.records.map(record => record.frame);
    const records = value.records.map((record, index) => ({ ...record, frame: record.frame - maintenanceFrames[label][index < 2 ? 0 : 1] }));
    assert.deepEqual(records.map(record => record.frame), [0, 0, 0, 0, 3], label + ':preserve GC delivery interval');
    return { ...value, records };
}
function cameraLayoutExecution(value, sessions, label) {
    assert.equal(value.records.length, sessions === 1 ? 0 : 8, label);
    cameraFrames[label] = value.records.filter((_, index) => index % 4 === 0).map(record => record.frame);
    for (const [index, record] of value.records.entries()) {
        assert.ok(Number.isInteger(record.frame) && record.frame > 0, label);
        assert.equal(record.frame, value.records[index < 4 ? 0 : 4].frame, label + ':one synchronous layout interval per VM');
    }
    return { ...value, records: value.records.map(({ frame, ...record }) => record) };
}
const files = fs.readdirSync(directory).filter(name => name.startsWith('builtin-shadow-') && name.endsWith('.json') && !['builtin-shadow-stack.json', 'builtin-shadow-release-rollback.json'].includes(name));
assert.equal(files.length, 165, 'complete previous cohort');
for (const previousName of files) {
    const name = previousName.slice('builtin-shadow-'.length, -5), currentName = 'director-state-' + name + '.json';
    const previous = read(previousName), value = read(currentName);
    if (name === 'native-frame-sample') for (const [label, observation] of [['current', value], ['previous', previous]]) {
        assert.equal(observation.samples.length, 60); assert.equal(observation.after.length, 10);
        assert.ok(Number.isInteger(observation.completedFrames) && observation.completedFrames >= 60);
        assert.ok(observation.calibration.id > observation.samples[59].id);
        for (const [index, frame] of observation.after.entries()) assert.equal(frame.id, observation.calibration.id + index + 1);
        nativeSampleFrames[label] = { completedFrames: observation.completedFrames, first: observation.samples[0].id,
            last: observation.samples[59].id, calibration: observation.calibration.id, after: observation.after.map(frame => frame.id) };
    }
    if (previous.samples) {
        const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
        assert.deepEqual(name === 'native-frame-sample' ? relative(value.samples) : value.samples,
            name === 'native-frame-sample' ? relative(previous.samples) : previous.samples, name + ':samples');
    }
    for (const key of Object.keys(previous)) if (!ignored.has(key)) {
        if (name === 'frame-maintenance' && key === 'execution') assert.deepEqual(maintenanceExecution(value[key], 'current'), maintenanceExecution(previous[key], 'previous'), name + ':' + key);
        else if (name === 'frame-maintenance' && key === 'batcherExecution') assert.deepEqual(maintenanceBatcherExecution(value[key], 'current'), maintenanceBatcherExecution(previous[key], 'previous'), name + ':' + key);
        else if (name.startsWith('camera-') && key === 'layoutExecution') assert.deepEqual(cameraLayoutExecution(value[key], value.executionObserverSessions, name + ':current'), cameraLayoutExecution(previous[key], previous.executionObserverSessions, name + ':previous'), name + ':' + key);
        else if (name === 'native-frame-sample' && key === 'completedFrames') { /* Wall-clock sampling window; minimum and raw counts checked above. */ }
        else if (name === 'native-frame-sample' && key === 'calibration') {
            const { id: currentId, ...current } = value[key], { id: previousId, ...prior } = previous[key];
            assert.deepEqual(current, prior, name + ':' + key);
        } else if (name === 'native-frame-sample' && key === 'after') {
            const relative = (frames, calibration) => frames.map(frame => ({ ...frame, id: frame.id - calibration }));
            assert.deepEqual(relative(value[key], value.calibration.id), relative(previous[key], previous.calibration.id), name + ':' + key);
        }
        else assert.deepEqual(value[key], previous[key], name + ':' + key);
    }
    assert.equal(value.records?.length, previous.records?.length, name + ':records');
    for (const [index, record] of (value.records || []).entries()) {
        const old = previous.records[index]; assert.equal(record.operation, old.operation, name);
        assert.deepEqual(scripts(record), scripts(old), name + ':' + record.operation);
    }
    const expected = name.startsWith('gpu-release-') ? releasePlayers[name.slice('gpu-release-'.length)]
        : ['camera-ON', 'camera-OFF', 'camera-components-only'].includes(name) ? players[name.slice('camera-'.length)]
        : ['OFF', 'components-only'].includes(name) ? players[name]
        : ['parent-OFF', 'parent-components-only'].includes(name) ? players[name.slice(7)]
        : ['before', 'parent-before'].includes(name) ? previous.player : players.ON;
    assert.equal(value.player, expected, name + ':binary');
    inherited[name] = { previousSHA256: hash(path.join(directory, previousName)), sha256: hash(path.join(directory, currentName)),
        player: value.player, engineJS: value.engineJS, samples: value.samples?.length ?? null, records: value.records?.length ?? null };
    comparison.push(name);
}
const rollback = read('director-state-release-rollback.json');
assert.deepEqual(rollback.launches, baseline.rollback.launches); assert.deepEqual(rollback.players, releasePlayers);
assert.equal(rollback.exportedDataSHA256, baseline.rollback.exportedDataSHA256);
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const name of ['ON', 'OFF']) assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/core/Director.cpp', 'native/cocos/core/Director.h'];
assert.deepEqual(git('diff', '--name-only', predecessor, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cpp.slice().sort());
assert.equal(git('diff', '--name-only', predecessor, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'editor', 'native/CMakeLists.txt'), '');
for (const file of cpp) {
    const additions = git('diff', '--unified=0', predecessor, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
    assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString\(|compileScript|setBorrowedNode|isManagedComponent|serialize\(|deserialize\(/);
}
const logs = {};
for (const [name, marker] of [['core', 'NATIVE_DIRECTOR_STATE_OK'], ['events-core', 'NATIVE_RUNTIME_EVENTS_OK'], ['format', 'NATIVE_FORMAT_OK files=4'], ['regressions', 'DIRECTOR_STATE_REGRESSIONS_OK']]) {
    const file = path.join(directory, 'director-state-' + name + '.log'); assert.ok(fs.readFileSync(file, 'utf8').includes(marker), name); logs[name] = hash(file);
}
const coreEvidence = { player: hash('native/tests/2d-poc/build/component-enable-release/cc2d_director_state.exe'),
    eventsPlayer: hash('native/tests/2d-poc/build/component-enable-release/cc2d_runtime_events.exe'),
    buildLog: hash(path.join(directory, 'director-state-core-rebuild.log')),
    initialEncodingFailure: hash(path.join(directory, 'director-state-core-build.log')),
    stackCommandFailure: hash(path.join(directory, 'director-state-stack-command-failed.log')) };
const stack = read('director-state-stack.json'); assert.equal(stack.source, hash(cpp[0]));
assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256);
for (const [name, frame] of Object.entries(stack.frames)) if (!['before', 'baseline', 'current'].includes(name)) assert.ok(frame.bytes < 16384, name);
const sourceHashes = Object.fromEntries([...new Set([...Object.keys(baseline.sourceHashes), ...cpp, 'native/tests/2d-poc/test-director-state.cpp', 'native/tests/2d-poc/native/CMakeLists.txt',
    'native/tests/2d-poc/director-state-fixture.js', 'native/tests/2d-poc/run-director-state.cjs', 'native/tests/2d-poc/run-director-state-regressions.cjs',
    'native/tests/2d-poc/run-builtin-shadow-regressions.cjs', 'native/tests/2d-poc/run-native-dispatch-stack.cjs', 'native/tests/2d-poc/verify-director-state.cjs'])].map(file => [file, hash(file)]));
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (!cpp.includes(file)) assert.equal(hash(file), expected, file);
const webEngineJS = hash('native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'); assert.equal(webEngineJS, baseline.webEngineJS);
const report = { batch: 85, scope: 'C++ Director loading-scene state authority; Windows MSVC x64/V8 Release', predecessor,
    implementation: 'b1b9996952', baseline: { file: baselineFile, sha256: hash(baselineFile) },
    gate: { loadingState: true, noVMShutdownReset: true, losslessUTF16: true, originalLoadingOrder: true, nativeFormat: true,
        sameWindowsCohort: true, releaseRollback: true, internalExportsAdded: false, jsbAlgorithmsAdded: false, webChanged: false,
        fullDirectorRootState: false, fullPipelineState: false, internalHidingComplete: false, wholeFrame: false, defaultPromotion: false },
    players, releasePlayers, loading, inherited, distinctConfigurations: comparison.length + Object.keys(loading).length,
    comparison, rollback, logs, stack, sourceHashes, webEngineJS, coreEvidence, maintenanceFrames, cameraFrames, nativeSampleFrames,
    inheritedBuildChecks: { ...baseline.inheritedBuildChecks, rerun: false, reason: 'TS/JSB/Web and resource artifacts unchanged; Native configurations, no-VM state/event tests, Windows cohort and release rollback rerun.' },
    remaining: ['Director Root ownership and pipeline state', 'Implementation class/export hiding', 'Loading diagnostic callbacks still execute engine scripts', 'Remaining supported module/platform and whole-frame/default gates'],
    limitations: 'UTF-16 runtime state only, no Native serialization. Private non-string state writes reject without mutation. Alternate shells/user accessors retain their boundary behavior. Release without coverage proves behavior/pixels only. No new full-frame claim.' };
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('DIRECTOR_STATE_ACCEPTED configurations=' + report.distinctConfigurations);
