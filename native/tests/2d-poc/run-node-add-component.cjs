'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
assert.ok(profile === undefined || ['--no-coverage', '--baseline'].includes(profile));
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/node-add-component-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'node-add-component-fixture.js'), entry = path.join(resources, 'main.js'), originalMain = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
const early = "return System.import('cc').then((cc) => {";
assert.equal(originalMain.split(early).length, 2);
const main = originalMain.replace(early, () => [fs.readFileSync(fixture, 'utf8'), 'observeNodeAddComponent();', early].join('\n'));
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installNodeAddComponentFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Node addComponent log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/NODE_ADD_COMPONENT_FAILED|FRAME_COVERAGE_ERROR/.test(log), /NODE_ADD_COMPONENT_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/NODE_ADD_COMPONENT (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, profile === '--no-coverage' ? 0 : samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
if (mode === 'ON' && profile === undefined) {
    for (const operation of ['registered', 'registered-name', 'anonymous', 'derived', 'required-single', 'required-existing', 'required-array', 'required-override', 'retained-required-callback', 'constructor-error', 'requirement-getter-error', 'partial-requirements', 'active-and-reentrant', 'builtin-transform', 'builtin-sprite', 'builtin-canvas', 'nil', 'undefined', 'zero', 'not-constructor', 'unrelated', 'prototype-error', 'wrong-return', 'error-factory']) {
        const rows = records.filter(record => record.operation === operation);
        assert.equal(rows.length, 2, operation);
        for (const row of rows) assert.equal(row.scripts.filter(script => script.url !== 'main.js')
            .flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0))).length, 0, operation);
    }
}
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), coverageObserved: profile !== '--no-coverage', diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('NODE_ADD_COMPONENT_VERIFIED mode=' + mode);
