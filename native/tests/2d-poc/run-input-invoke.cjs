'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = ['ON', 'OLD'].includes(mode);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/input-invoke-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'input-invoke-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const capture = `if (typeof jsb.Director?._installNativeEventContext === 'function') {
    const install = jsb.Director._installNativeEventContext;
    jsb.Director._installNativeEventContext = function(...args) {
        const result = install(...args); globalThis.__nativeInputCalls = result?.nativeCalls === true; return result;
    };
}\n`;
fs.writeFileSync(entry, capture + main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installInputInvokeFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Input invocation logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/INPUT_INVOKE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /INPUT_INVOKE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/INPUT_INVOKE (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, native ? 2 : 1); for (const sample of samples) assert.equal(sample.mode, mode);
if (native) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    const kinds = { callback: 'script', input: 'frame', 'input-dispatch': 'native' };
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        const match = /^(callback|input|input-dispatch)-(before|after)$/.exec(value.kind); if (!match) continue;
        if (match[2] === 'before') { assert.equal(pending, undefined); pending = match[1]; }
        else {
            assert.equal(pending, match[1]); const observation = samples[0].observations[records.length % samples[0].observations.length];
            assert.equal(observation.kind, kinds[pending]); records.push({ ...observation, scripts: value.scripts }); pending = undefined;
        }
    }
    assert.equal(pending, undefined); assert.equal(records.length, samples[0].observations.length * samples.length);
    for (const record of records) {
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), record.name + ' executed engine adapter');
        if (record.name === 'sourceAfter' && native) assert.deepEqual(record.scripts, []);
        if (record.name === 'return0') {
            if (native) assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'selectedInvokeLater'));
            else assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old adapter calibration');
        }
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified Input invocation', output);
