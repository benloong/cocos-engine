'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
assert.ok(profile === undefined || ['--no-coverage', '--baseline', '--setter-identity'].includes(profile));
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/prefab-component-fields-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'prefab-component-fields-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installPrefabComponentFieldsFixture(cc, ' + (profile === '--setter-identity') + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Prefab patch reference log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/PREFAB_COMPONENT_FIELDS_FAILED|FRAME_COVERAGE_ERROR/.test(log), /PREFAB_COMPONENT_FIELDS_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/PREFAB_COMPONENT_FIELDS (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false, nativeWrites = [];
for (const line of log.split(/\r?\n/)) {
    const write = /PREFAB_CACHE_WRITE (\d+)/.exec(line);
    if (write && pending) nativeWrites.push(Number(write[1]));
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; nativeWrites = []; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts, nativeWrites }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, profile === '--no-coverage' ? 0 : samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
if (profile !== '--no-coverage' && profile !== '--baseline') {
    for (const row of records) {
        const expected = row.operation === 'compile' || row.operation === 'constructor-error' || row.operation === 'flags-error' ? [] : row.operation === 'native-types' ? Array(14).fill([7,8]).flat().sort((a,b)=>a-b) : ['normal','gc','recover','mounted','mounted-error','mounted-report'].includes(row.operation) ? [7,8] : ['own-flags', 'proxy-flags', 'bound-flags'].includes(row.operation) ? [7] : [8];
        assert.deepEqual(row.nativeWrites.slice().sort((a,b)=>a-b), expected, row.operation + ' actual core writes');
    }
}
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), coverageObserved: profile !== '--no-coverage', diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('PREFAB_COMPONENT_FIELDS_VERIFIED mode=' + mode);
