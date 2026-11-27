'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
assert.ok(profile === undefined || profile === '--preinit-push'); const preinitPush = profile === '--preinit-push';
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = ['ON', 'OLD'].includes(mode), restart = ['ON', 'OLD'].includes(mode);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/callback-storage-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'callback-storage-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);'; let main = fs.readFileSync(entry, 'utf8');
if (preinitPush) {
    const early = "return System.import('cc').then((cc) => {"; assert.equal(main.split(early).length, 2);
    main = main.replace(early, () => `
        globalThis.__storageBootstrapPushCalls = 0;
        const storageOriginalPush = Array.prototype.push;
        Array.prototype.push = function (...values) {
            if (globalThis.__storageBootstrapCallback && values[0]?.callback === globalThis.__storageBootstrapCallback) ++globalThis.__storageBootstrapPushCalls;
            return Reflect.apply(storageOriginalPush, this, values);
        };
        ${early}`);
}
assert.equal(main.split(hook).length, 2); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installCallbackStorageFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Callback storage logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/CALLBACK_STORAGE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /CALLBACK_STORAGE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/CALLBACK_STORAGE (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'callback-storage-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8'))); assert.equal(samples.length, restart ? 2 : 1);
for (const sample of samples) { assert.equal(sample.mode, mode); if (preinitPush) assert.equal(sample.bootstrapPushCalls, 1); } if (restart) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    assert.equal(pending, false); const names = samples[0].observations; assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'callback storage ran TS: ' + record.operation);
        else if (mode === 'OFF' && record.operation === 'on') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy method calibration');
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture),
    runner: hash(__filename), preinitPush, probe: mode === 'BEFORE' ? JSON.parse(fs.readFileSync('docs/acceptance/native-2d-20261127/native-source-setup.json', 'utf8')).sourceHashes['native/tests/2d-poc/component-perf-probe.h'] : hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified callback storage', output);
