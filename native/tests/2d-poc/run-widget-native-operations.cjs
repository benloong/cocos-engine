'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, probeArg] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg, 'expected instrumented-player.exe data output.json');
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/widget-native-operations-'));
const resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const file of fs.readdirSync(path.dirname(player))) if (file.endsWith('.dll') || file === path.basename(player))
    fs.copyFileSync(path.join(path.dirname(player), file), path.join(run, file));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'widget-native-operations-fixture.js');
const entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8');
const hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installWidgetNativeOperations(cc);', hook].join('\n')));
const logfile = path.join(run, 'player.log'); console.log('Native Widget operations log:', logfile);
const fd = fs.openSync(logfile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error;
assert.equal(result.status, 0, logfile);
const log = fs.readFileSync(logfile, 'utf8');
assert.ok(!/WIDGET_NATIVE_OPERATIONS_FAILED|FRAME_COVERAGE_ERROR|\[ERROR\]/.test(log), 'native Widget operations failed, see ' + logfile);
const runs = [...log.matchAll(/WIDGET_NATIVE_OPERATIONS (\{[^\r\n]+\})/g)].map(match => JSON.parse(match[1]));
assert.equal(runs.length, 2); assert.equal(runs[0].restarted, false); assert.equal(runs[1].restarted, true);
assert.deepEqual(runs[0].samples, runs[1].samples, 'native operation results changed after VM restart');
assert.deepEqual(runs[0].activation, runs[1].activation, 'activation callback order changed after VM restart');
assert.deepEqual(runs[0].input, runs[1].input, 'input state changed after VM restart');
assert.deepEqual(runs[0].shells, runs[1].shells, 'native shell graph changed after VM restart');
assert.deepEqual(runs[0].cleanup, runs[1].cleanup, 'native cleanup changed after VM restart');
assert.equal(runs[0].sibling, runs[1].sibling, 'sibling hook changed after VM restart');
const records = []; let pending;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue;
    const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    const match = /^widget-(.+)-(before|after)$/.exec(value.kind); if (!match) continue;
    if (match[2] === 'before') { assert.equal(pending, undefined); pending = { operation: match[1], frame: value.frame }; }
    else { assert.deepEqual(pending, { operation: match[1], frame: value.frame }); records.push({ ...pending, scripts: value.scripts }); pending = undefined; }
}
assert.equal(pending, undefined); assert.equal(records.length, 26);
for (let i = 0; i < records.length; ++i) assert.equal(records[i].operation, runs[Math.floor(i / 13)].samples[i % 13].operation);
const report = { player: hash(player), engineJS: hash(path.join(resources, 'src/cocos-js/cc.js')), fixture: hash(fixture),
    probe: runs[0].samples.every(sample => Number.isInteger(sample.entries)) ? hash(probeArg ? path.resolve(probeArg) : path.join(__dirname, 'widget-native-probe.h')) : undefined,
    apiCounter: runs[0].samples.every(sample => Number.isInteger(sample.entries)) ? 'scoped inside native operation' : 'legacy observer window only; not runtime API counts',
    runner: hash(__filename), log: logfile, runs,
    observer: 'V8 precise coverage before/after C++ operations, outside result construction', diagnosticOnly: true,
    performanceComparable: false, zeroJsGate: records.every(record => record.scripts.length === 0),
    zeroApiEntryGate: runs.every(run => run.samples.every(sample => sample.entries === 0)),
    objectOps: [...log.matchAll(/NATIVE_OBJECT_OPS (\{[^\r\n]+\})/g)].map(match => JSON.parse(match[1])), records };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('WIDGET_NATIVE_OPERATIONS_RECORDED', JSON.stringify({ zeroJsGate: report.zeroJsGate,
    calls: runs[0].samples.map(value => [value.operation, value.entries]) }));
