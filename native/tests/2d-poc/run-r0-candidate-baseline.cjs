'use strict';
// Reuses existing test assertions. Failed tasks remain failures in the report.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
process.chdir(root);
const directory = path.resolve(process.argv[2] || 'native/tests/2d-poc/build/native-director-stage3/r0-candidate-baseline-20261201');
assert.ok(directory.startsWith(path.join(__dirname, 'build') + path.sep));
const cohort = path.join(directory, 'cohort');
assert.ok(!fs.existsSync(cohort), 'Preserve existing runs; use a fresh build destination.');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sourceCommit = git('rev-parse', 'HEAD');
const builds = JSON.parse(fs.readFileSync(path.join(directory, 'builds.json')));
assert.equal(builds.length, 7);
assert.ok(builds.every(row => row.exitCode === 0 && row.sourceCommit === sourceCommit));
assert.equal(git('diff', 'HEAD', '--name-only', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'cc.config.json'), '');
const report = { sourceCommit, nativeTree: git('rev-parse', 'HEAD:native/cocos'), candidate: 'bc6ce7775a',
    candidateProductDiff: git('diff', 'bc6ce7775a', 'HEAD', '--name-only', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'cc.config.json'),
    builds, directory, results: [], status: 'running', architectureAccepted: false, fullWindowsAccepted: false };
const save = () => fs.writeFileSync(path.join(directory, 'r0-results.json'), JSON.stringify(report, null, 2) + '\n');
fs.mkdirSync(path.join(directory, 'logs'));
function run(name, executable, args, coverage = false, timeout = 180000) {
    const log = path.join(directory, 'logs', name + '.log');
    const fd = fs.openSync(log, 'w');
    const started = new Date().toISOString();
    let value;
    try {
        value = spawnSync(executable, args, { cwd: root, stdio: ['ignore', fd, fd], windowsHide: true, timeout,
            env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: coverage ? '1' : '0' } });
    } finally { fs.closeSync(fd); }
    const row = { name, executable, arguments: args, coverage, startedUTC: started, finishedUTC: new Date().toISOString(),
        exitCode: value.status, signal: value.signal, error: value.error?.message || null, log, logSHA256: hash(log) };
    report.results.push(row);
    save();
    console.log(`R0_RESULT ${name} exit=${row.exitCode} error=${row.error || 'none'}`);
    return row;
}
function node(name, runner, args, coverage = false, timeout) {
    return run(name, process.execPath, [path.join(__dirname, runner), ...args], coverage, timeout);
}
function required(row) { assert.equal(row.exitCode, 0, row.name + ': see ' + row.log); }
const artifact = name => path.join(directory, name + '.json');
save();
try {
    const sdk = path.join(directory, 'engine', 'cc.js');
    const noJitSDK = path.join(directory, 'no-jit-engine', 'cc.js');
    const fingerprint = require('./verify-native-sdk-fingerprint.cjs');
    report.sdk = [sdk, noJitSDK].map(file => ({ file, sha256: hash(file), fingerprint: fingerprint.verify(file) }));
    const bytes = fs.readFileSync(sdk);
    report.sdkCalibration = [];
    for (const [name, content] of [['appended', Buffer.concat([bytes, Buffer.from('\n// R0 calibration\n')])],
        ['same-length', Buffer.concat([bytes.subarray(0, bytes.length - 1), Buffer.from(bytes.at(-1) === 32 ? '\n' : ' ')])]]) {
        const file = path.join(directory, name + '.js');
        fs.writeFileSync(file, content);
        assert.notDeepEqual(content, bytes);
        assert.throws(() => fingerprint.verify(file), /unregistered/);
        report.sdkCalibration.push({ file, sha256: hash(file), fingerprint: fingerprint.fingerprint(content), accepted: false });
    }
    required(node('stage-cohort', 'stage-frame-runtime-cohort.cjs', [cohort, path.basename(directory), path.basename(directory) + '/engine/cc.js']));
    for (const name of ['signed-components-only', 'release-ON', 'release-OFF']) {
        fs.cpSync(path.join(directory, name), path.join(cohort, 'frame-runtime-' + name), { recursive: true });
    }
    const noJitData = path.join(directory, 'no-jit-data');
    fs.cpSync(path.join(cohort, 'builtin-shadow-data'), noJitData, { recursive: true });
    fs.copyFileSync(noJitSDK, path.join(noJitData, 'src/cocos-js/cc.js'));
    const oldData = path.join(directory, 'old-sdk-data');
    fs.cpSync(path.join(cohort, 'builtin-shadow-data'), oldData, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'build/native-director-stage3/graphics-public-api/engine/cc.js'), path.join(oldData, 'src/cocos-js/cc.js'));
    // The unmodified queue writes its exact task manifest before running.
    const queue = node('cohort-initial', 'run-frame-runtime-cohort.cjs', [cohort], false, 7200000);
    const tasks = JSON.parse(fs.readFileSync(path.join(cohort, 'tasks.json'))).tasks;
    assert.equal(tasks.length, 178);
    const priorTranscript = fs.readFileSync(queue.log, 'utf8');
    let combined = priorTranscript;
    // Continue tasks that have no result after the first failure; never mark
    // missing tasks as successes or edit their assertions to complete a queue.
    for (const task of tasks) {
        if (fs.existsSync(task.output)) continue;
        const row = run('cohort-remaining-' + task.name, process.execPath, [task.runner, ...task.args], task.coverage);
        combined += '\nFRAME_RUNTIME_COHORT ' + task.name + '\n' + fs.readFileSync(row.log, 'utf8');
    }
    fs.writeFileSync(path.join(cohort, 'regressions.log'), combined);
    report.cohort = { expectedTasks: tasks.length, outputTasks: tasks.filter(task => fs.existsSync(task.output)).length,
        missing: tasks.filter(task => !fs.existsSync(task.output)).map(task => task.name),
        transcript: { path: path.join(cohort, 'regressions.log'), sha256: hash(path.join(cohort, 'regressions.log')) } };
    node('cohort-audit', 'audit-frame-runtime-cohort.cjs', [cohort]);
    const player = name => path.join(directory, name, 'native-2d-m6-gpu.exe');
    const data = path.join(cohort, 'builtin-shadow-data');
    node('shadow-no-jit', 'run-builtin-shadow.cjs', [player('signed-ON'), noJitData, artifact('shadow-no-jit'), 'ON', 'normal'], true);
    node('shadow-old-sdk', 'run-builtin-shadow.cjs', [player('signed-ON'), oldData, artifact('shadow-old-sdk'), 'ON', 'normal'], true);
    node('vector-identity', 'run-geometry-sdk-identity.cjs', [player('signed-ON'), data, artifact('vector-identity')], true);
    for (const name of ['constructor', 'static', 'values', 'interpolation', 'cache-owner']) {
        node('vec3-' + name, 'run-vec3-' + name + '.cjs', [player('signed-ON'), data, artifact('vec3-' + name), 'ON'], true);
    }
    const onCore = builds.find(row => row.component === 'ON' && row.cache.endsWith('/core')).cache;
    const offCore = builds.find(row => row.component === 'OFF' && row.cache.endsWith('component-enable-release')).cache;
    report.core = [];
    for (const name of ['root_object_pools', 'director_state', 'runtime_events', 'pointer_dispatcher', 'node_pointer', 'touch', 'touch_claims',
        'pointer_input', 'widget_core', 'button_core', 'button_input', 'toggle_core', 'richtext_component_core', 'richtext_input_core',
        'label_component_core', 'mask_component_core', 'node_lifetime', 'component_model', 'node_clone_core', 'prefab_core', 'native_poc']) {
        const file = path.resolve(onCore, 'cc2d_' + name + '.exe');
        const row = run('core-ON-' + name, file, name === 'native_poc' ? ['--component-object-model'] : []);
        report.core.push({ name, path: file, sha256: hash(file), exitCode: row.exitCode, startsVM: name === 'native_poc' });
    }
    const off = path.resolve(offCore, 'cc2d_native_poc.exe');
    const row = run('core-OFF-integration', off, []);
    report.core.push({ name: 'OFF-integration', path: off, sha256: hash(off), exitCode: row.exitCode, startsVM: true });
    node('cohort-verifier', 'verify-frame-runtime-cohort.cjs', [cohort, artifact('cohort-verification'), '--partial']);
    report.status = 'finished; review failures and differences before acceptance';
} catch (error) {
    report.status = 'stopped by precondition or infrastructure failure';
    report.error = error.stack;
    process.exitCode = 1;
} finally {
    report.productDiffAfter = git('diff', 'HEAD', '--name-only', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'cc.config.json');
    save();
    console.log('R0_BASELINE_RECORDED ' + path.join(directory, 'r0-results.json'));
}
