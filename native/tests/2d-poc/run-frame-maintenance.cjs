'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode), 'expected player.exe data output.json ON|OFF');
assert.ok(profile === undefined || (mode === 'ON' && ['--registered', '--legacy-sdk'].includes(profile)));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const native = mode === 'ON';
const coverage = process.env.CC_NATIVE_FRAME_COVERAGE === '1';
const run = fs.mkdtempSync(path.join(__dirname, 'build/frame-maintenance-'));
const resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) {
    if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
}
const engine = path.join(resources, 'src/cocos-js/cc.js');
const source = fs.readFileSync(engine, 'utf8');
const singleton = 'const scalableContainerManager = new ScalableContainerManager();';
assert.equal(source.split(singleton).length, 2, 'cannot find original container manager');
// Diagnostic exposure is made only in the staged test resources, identically
// for both players. No test export is added to the shipping engine.
if (!profile) fs.writeFileSync(engine, source.replace(singleton, singleton + '\nglobalThis.__frameMaintenanceTestManager = scalableContainerManager;'));
const fixture = path.join(__dirname, 'frame-maintenance-fixture.js');
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const entry = path.join(resources, 'main.js');
let main = fs.readFileSync(entry, 'utf8');
const hook = 'return application.init(cc);';
if (profile) {
    const early = "return System.import('cc').then((cc) => {";
    assert.equal(main.split(early).length, 2);
    const method = profile === '--registered' ? '_registerFrameMaintenance' : '_installFrameMaintenance';
    main = main.replace(early, [
        '(function (name) {',
        '    const original = jsb.Director[name];',
        '    jsb.Director[name] = function (...args) {',
        '        globalThis.__frameMaintenanceTestManager = args[0];',
        '        globalThis.__frameMaintenanceTestProtocol = name;',
        '        return Reflect.apply(original, this, args);',
        '    };',
        '})(' + JSON.stringify(method) + ');',
        early,
    ].join('\n'));
}
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installFrameMaintenanceFixture(cc, ' + native + ', ' + JSON.stringify(profile) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log');
console.log('Frame maintenance logs:', logFile);
const fd = fs.openSync(logFile, 'w');
let processResult;
try {
    processResult = spawnSync(path.join(run, path.basename(player)), [], {
        cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000,
        env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' },
    });
} finally { fs.closeSync(fd); }
if (processResult.error) throw processResult.error;
assert.equal(processResult.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8');
assert.ok(!/FRAME_MAINTENANCE_FAILED|FRAME_COVERAGE_ERROR/.test(log), 'maintenance fixture failed: ' + logFile);
const samples = [...log.matchAll(/FRAME_MAINTENANCE (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, native ? 2 : 1, 'missing maintenance result or VM restart');
for (const sample of samples) assert.equal(sample.native, native);
if (native) assert.deepEqual(samples[0], samples[1], 'maintenance state changed after VM restart');
let batcherLifetime;
if (samples[0].directBatcher) {
    const matches = [...log.matchAll(/NATIVE_BATCHER_LIFETIME (\{.*\})/g)];
    assert.equal(matches.length, 1, 'missing native batcher teardown evidence');
    batcherLifetime = JSON.parse(matches[0][1]);
    assert.deepEqual(batcherLifetime, { invalidated: true, retainedWrapper: true, repeatedAccess: true, gc: true });
}
let execution;
let batcherExecution;
if (coverage && native) {
    const records = [];
    let pending;
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'maintenance-before') { assert.equal(pending, undefined); pending = value.frame; }
        if (value.kind === 'maintenance-after') {
            assert.equal(value.frame, pending); records.push({ frame: value.frame, scripts: value.scripts }); pending = undefined;
        }
    }
    assert.equal(pending, undefined);
    const names = Object.keys(samples[0].counts);
    assert.equal(records.length, names.length * 2);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (['emptyDue', 'boundary', 'builtinsDue', 'notDue', 'largeDelta', 'gcShrink'].includes(record.operation)) {
            assert.deepEqual(record.scripts, [], 'native maintenance executed unexpected JS: ' + record.operation);
        }
        if (record.operation === 'updateGetter') {
            assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'managerUpdateGetter' && fn.ranges[0].count === 1),
                'missing dynamic getter execution calibration');
        }
        if (['updateOverride', 'shrinkOverride'].includes(record.operation)) {
            const name = record.operation === 'updateOverride' ? 'customManagerUpdate' : 'customManagerShrink';
            const selected = record.scripts.flatMap(script => script.functions).filter(fn => fn.functionName === name);
            assert.equal(selected.length, 1, 'missing or duplicate override execution');
            assert.equal(selected[0].ranges[0].count, 1, 'override must execute once');
        }
        if (record.operation === 'poolDestructor') {
            assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'poolDestructor' && fn.ranges[0].count === 4),
                'missing destructor execution calibration');
        }
    }
    execution = { diagnosticOnly: true, performanceComparable: false, observer: 'V8 precise coverage at native maintenance boundaries', records };
    if (samples[0].directBatcher) {
        const records = [];
        let pending;
        for (const line of log.split(/\r?\n/)) {
            if (!line.startsWith('FRAME_COVERAGE ')) continue;
            const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
            const match = /^batcher-(query|sort|destroy)-(before|after)$/.exec(value.kind);
            if (!match) continue;
            if (match[2] === 'before') { assert.equal(pending, undefined); pending = [value.frame, match[1]]; }
            else {
                assert.deepEqual(pending, [value.frame, match[1]]);
                assert.deepEqual(value.scripts, [], 'native batcher operation executed JS');
                records.push({ frame: value.frame, operation: match[1], scripts: value.scripts }); pending = undefined;
            }
        }
        assert.equal(pending, undefined);
        assert.deepEqual(records.map(record => record.operation), ['query', 'sort', 'query', 'sort', 'destroy']);
        batcherExecution = { diagnosticOnly: true, performanceComparable: false, records };
    }
}
fs.writeFileSync(output, JSON.stringify({ platform: 'Windows x64 / V8 Release', samples, execution, batcherLifetime, batcherExecution,
    player: hash(player), fixture: hash(fixture), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    stagedEngineJS: hash(engine), profile, testExposure: profile ? 'intercepted bootstrap without editing the SDK' : 'existing singleton, staged resources only',
    probe: hash(path.join(__dirname, 'component-perf-probe.h')) }, null, 2) + '\n');
console.log('Verified frame maintenance', output);
