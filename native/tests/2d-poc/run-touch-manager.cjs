'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode), 'expected player.exe data output.json ON|OFF');
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/touch-manager-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
// Expose the existing private singleton only in this copied test bundle. The
// production bundle exports no additional user-facing manager interface.
const bundle = path.join(resources, 'src/cocos-js/cc.js');
const source = fs.readFileSync(bundle, 'utf8'), anchor = 'const touchManager = new TouchManager();';
assert.equal(source.split(anchor).length, 2);
fs.writeFileSync(bundle, source.replace(anchor, anchor + '\n globalThis.__touchManager = touchManager;'));
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'touch-manager-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installTouchManagerFixture(cc, ' + native + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Touch manager logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error;
assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/TOUCH_MANAGER_FAILED|FRAME_COVERAGE_ERROR/.test(log), /TOUCH_MANAGER_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/TOUCH_MANAGER (\{.*\})/g)].map(match => JSON.parse(match[1])); assert.equal(samples.length, native ? 2 : 1);
if (native) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1' && native) {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'pointer-input-before') { assert.equal(pending, undefined); pending = value.frame; }
        if (value.kind === 'pointer-input-after') { assert.equal(value.frame, pending); records.push({ frame: value.frame, scripts: value.scripts }); pending = undefined; }
    }
    const names = Object.keys(samples[0].counts); assert.equal(records.length, names.length * 2); assert.equal(pending, undefined);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (['coldStart', 'heldMove', 'heldEnd', 'viewStart', 'viewSecondStart', 'viewEnd'].includes(record.operation)) assert.deepEqual(record.scripts, [], record.operation + ' executed JS');
        if (['coldStart', 'heldMove', 'heldEnd', 'viewStart', 'viewSecondStart', 'viewEnd'].includes(record.operation)) {
            const names = record.scripts.flatMap(script => script.functions.map(fn => fn.functionName));
            assert.ok(!names.some(name => /_handleTouch|_handleEventTouch|EventTouch|hitTest/.test(name)), record.operation + ' executed a default TS handler');
        }
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), testBundle: hash(bundle),
    testBundleTransform: 'expose existing TouchManager singleton once', fixture: hash(fixture),
    probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified touch manager', output);
