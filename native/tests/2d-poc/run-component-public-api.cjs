'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
assert.ok(profile === undefined || ['--no-coverage', '--baseline', '--legacy-cleanup'].includes(profile));
const legacyCleanup = profile === '--legacy-cleanup';
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/component-public-api-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'component-public-api-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
let instrumented = main;
if (legacyCleanup) {
    const beforeImport = "return System.import('cc').then((cc) => {";
    assert.equal(main.split(beforeImport).length, 2);
    instrumented = main.replace(beforeImport, () => [fs.readFileSync(fixture, 'utf8'), 'observeLegacyComponentCleanup();', beforeImport].join('\n'));
}
fs.writeFileSync(entry, instrumented.replace(hook, () => [legacyCleanup ? '' : fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installComponentPublicAPIFixture(cc, ' + JSON.stringify(mode) + ', ' + JSON.stringify(legacyCleanup) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Component public API log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/COMPONENT_PUBLIC_API_FAILED|FRAME_COVERAGE_ERROR/.test(log), /COMPONENT_PUBLIC_API_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/COMPONENT_PUBLIC_API (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, profile === '--no-coverage' ? 0 : samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
if (mode === 'ON' && (profile === undefined || legacyCleanup)) {
    for (const operation of samples[0].observations) {
        const rows = records.filter(record => record.operation === operation);
        assert.equal(rows.length, 2, operation);
        for (const row of rows) assert.equal(row.scripts.filter(script => script.url !== 'main.js')
            .flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0))).length, 0, operation);
    }
}
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), coverageObserved: profile !== '--no-coverage',
    ...(legacyCleanup ? { legacyCleanup: true } : {}), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('COMPONENT_PUBLIC_API_VERIFIED mode=' + mode);
