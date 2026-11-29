'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/button-pointer-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'button-pointer-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'installButtonPointerFixture(cc, ' + native + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Button pointer log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/BUTTON_POINTER_FAILED|FRAME_COVERAGE_ERROR/.test(log), /BUTTON_POINTER_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/BUTTON_POINTER (\{.*\})/g)].map(match => JSON.parse(match[1])); assert.equal(samples.length, native ? 2 : 1);
if (native) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending;
if (native) for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'node-touch-before') { assert.equal(pending, undefined); pending = value.frame; }
    if (value.kind === 'node-touch-after') { assert.equal(pending, value.frame); records.push({ scripts: value.scripts }); pending = undefined; }
}
assert.equal(pending, undefined);
if (native) {
    assert.equal(records.length, samples[0].operations.length * 2);
    for (const [index, record] of records.entries()) record.operation = samples[0].operations[index % samples[0].operations.length];
}
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), probe: hash(path.join(__dirname, 'component-perf-probe.h')), logFile, log: hash(logFile), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('BUTTON_POINTER_VERIFIED mode=' + mode);
