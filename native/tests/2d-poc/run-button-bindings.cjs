'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, sdkArg, outputArg, mode] = process.argv.slice(2);
assert.ok(playerArg && dataArg && sdkArg && outputArg && ['ON', 'OFF'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), sdk = path.resolve(sdkArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/button-bindings-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
fs.cpSync(sdk, path.join(resources, 'src/cocos-js'), { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'button-bindings-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installButtonBindingsFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Button bindings log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8');
assert.ok(!/BUTTON_BINDINGS_FAILED|FRAME_COVERAGE_ERROR/.test(log), /BUTTON_BINDINGS_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/BUTTON_BINDINGS (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue;
    const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(sdk, 'cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('BUTTON_BINDINGS_VERIFIED mode=' + mode);
