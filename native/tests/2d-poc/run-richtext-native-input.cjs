'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, ...flags] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
assert.ok(flags.every(flag => ['--no-coverage', '--legacy-input'].includes(flag)));
const coverage = !flags.includes('--no-coverage'), nativePackets = !flags.includes('--legacy-input');
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/richtext-native-input-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'richtext-native-input-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installRichTextNativeInputFixture(cc, ' + JSON.stringify(mode) + ', ' + nativePackets + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('RichText native input log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/RICHTEXT_INPUT_FAILED|FRAME_COVERAGE_ERROR/.test(log), /RICHTEXT_INPUT_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/RICHTEXT_INPUT (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = [], packetRecords = []; let pending = false, packetPending = false;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    if (value.kind === 'pointer-input-before') { assert.equal(packetPending, false); packetPending = true; }
    if (value.kind === 'pointer-input-after') { assert.equal(packetPending, true); packetRecords.push({ scripts: value.scripts }); packetPending = false; }
}
assert.equal(pending, false); assert.equal(packetPending, false);
assert.equal(records.length, coverage ? samples.length * samples[0].observations.length : 0);
assert.equal(packetRecords.length, coverage ? samples.length * samples[0].packets.length : 0);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, packetRecords, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), coverageObserved: coverage, nativePackets, diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('RICHTEXT_INPUT_VERIFIED mode=' + mode);
