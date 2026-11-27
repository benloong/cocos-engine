'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/pointer-cache-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'pointer-cache-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installPointerCacheFixture(cc, ' + native + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Pointer cache logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8');
assert.ok(!/POINTER_CACHE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /POINTER_CACHE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/POINTER_CACHE (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, native ? 2 : 1); for (const sample of samples) assert.equal(sample.native, native);
if (native) assert.deepEqual(samples[0], samples[1], 'cache pool state changed after VM restart');
const records = []; let pending;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1' && samples[0].observations.length) {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (['input-before', 'cache-before'].includes(value.kind)) { assert.equal(pending, undefined); pending = value.kind.split('-')[0]; }
        if (['input-after', 'cache-after'].includes(value.kind)) {
            assert.equal(value.kind, pending + '-after'); const { name, kind } = samples[0].observations[records.length % samples[0].observations.length];
            assert.equal(kind, pending); records.push({ name, kind, scripts: value.scripts }); pending = undefined;
        }
    }
    assert.equal(pending, undefined); assert.equal(records.length, samples[0].observations.length * samples.length);
    for (const record of records) if (native && ['directMouse', 'directTouch', 'directPackets', 'pushMouse', 'pushTouch', 'copiedPackets', 'viewMousePush', 'viewTouchPush', 'viewMouseGrowth', 'viewTouchGrowth', 'afterView', 'cleanupTouch'].includes(record.name)) assert.deepEqual(record.scripts, [], record.name + ' executed JS');
    if (!native) for (const name of ['pushMouse', 'pushTouch', 'viewMousePush', 'viewTouchPush', 'viewMouseGrowth', 'viewTouchGrowth']) assert.ok(records.find(record => record.name === name)?.scripts.length, 'missing script execution calibration: ' + name);
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified pointer cache', output);
