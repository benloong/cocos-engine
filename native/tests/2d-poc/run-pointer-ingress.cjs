'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/pointer-ingress-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'pointer-ingress-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installPointerIngressFixture(cc, ' + native + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Pointer ingress logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/POINTER_INGRESS_FAILED|FRAME_COVERAGE_ERROR/.test(log), /POINTER_INGRESS_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/POINTER_INGRESS (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, native ? 2 : 1); for (const sample of samples) assert.equal(sample.native, native);
if (native) assert.deepEqual(samples[0], samples[1], 'ingress state changed after VM restart');
const records = []; let pending;
const osRecords = []; let osPending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'os-pointer-before') { assert.equal(osPending, false); osPending = true; }
        if (value.kind === 'os-pointer-after') { assert.equal(osPending, true); osRecords.push(value.scripts); osPending = false; }
        if (['input-before', 'ingress-before'].includes(value.kind)) { assert.equal(pending, undefined); pending = value.kind.split('-')[0]; }
        if (['input-after', 'ingress-after'].includes(value.kind)) {
            assert.equal(value.kind, pending + '-after'); const { name, kind } = samples[0].observations[records.length % samples[0].observations.length];
            assert.equal(kind, pending); records.push({ name, kind, scripts: value.scripts }); pending = undefined;
        }
    }
    assert.equal(pending, undefined); assert.equal(records.length, samples[0].observations.length * samples.length);
    assert.equal(osPending, false); assert.equal(osRecords.length, samples.length);
    if (native) for (const scripts of osRecords) assert.deepEqual(scripts, []); else for (const scripts of osRecords) assert.ok(scripts.length);
    for (const record of records) {
        if (native && /^(cold|reentrant|view|projected|retained|afterOverrides|afterOverridePacket|cancel)/.test(record.name)) assert.deepEqual(record.scripts, [], record.name);
        if (native && record.name === 'selectedRaw') assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'selectedRawCallback'));
        if (!native && record.name === 'coldDown') assert.ok(record.scripts.length, 'missing raw producer calibration');
    }
}
const osCounts = [...log.matchAll(/NATIVE_OS_POINTER entries=(\d+) observed=(\d+)/g)].map(match => ({ entries: +match[1], observed: +match[2] }));
assert.equal(osCounts.length, samples.length); for (const sample of osCounts) { assert.equal(sample.observed, 1); if (native) assert.equal(sample.entries, 0); else assert.ok(sample.entries > 0); }
fs.writeFileSync(output, JSON.stringify({ samples, records, osRecords, osCounts, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false,
    ingress: 'real posted Windows WM_MOUSEMOVE through SDL, plus Engine Mouse/Touch/WindowEnter/WindowLeave event bus test injection' }, null, 2) + '\n');
console.log('Verified pointer ingress', output);
