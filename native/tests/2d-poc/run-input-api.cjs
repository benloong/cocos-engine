'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/input-api-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'input-api-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const capture = `if (typeof jsb.Director?._installInputDispatch === 'function') {
    const install = jsb.Director._installInputDispatch;
    jsb.Director._installInputDispatch = function(...args) {
        if (args[2]?.original && !globalThis.__inputAPISeed) {
            const seed = { calls: 0, owner: {} }; globalThis.__inputAPISeed = seed;
            args[1].on('input-api-bootstrap', function selectedBootstrapAPI() {
                if (this !== seed.owner || arguments.length !== 5) throw Error('bootstrap receiver/arity'); ++seed.calls;
            }, seed.owner);
        }
        const oldOn = args[1].on;
        const result = install(...args);
        globalThis.__nativeInputAPI = args.length === 3 ? args[1].on !== oldOn : result?.nativeAPI === true;
        return result;
    };
}\n`;
fs.writeFileSync(entry, capture + main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installInputAPIFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Input API logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/INPUT_API_FAILED|FRAME_COVERAGE_ERROR/.test(log), /INPUT_API_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/INPUT_API (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, ['ON', 'OLD'].includes(mode) ? 2 : 1); for (const sample of samples) assert.equal(sample.mode, mode);
if (samples.length === 2) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') {
            assert.equal(pending, true); const name = samples[0].observations[records.length % samples[0].observations.length];
            records.push({ name, scripts: value.scripts }); pending = false;
        }
    }
    assert.equal(pending, false); assert.equal(records.length, samples[0].observations.length * samples.length);
    for (const record of records) {
        if (native) {
            if (record.name !== 'originalCallOverride') assert.ok(!record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), record.name + ' executed engine JS');
            else assert.ok(record.scripts.flatMap(script => script.functions).some(fn => fn.functionName === 'selectedOriginalOffCall'), 'actual original.call override was skipped');
            if (['on', 'duplicate', 'has', 'off', 'emitEmpty', 'offCallback', 'afterOnce', 'inputEmitEmpty', 'targetOff', 'clear', 'afterClear'].includes(record.name)) assert.deepEqual(record.scripts, [], record.name);
        } else if (record.name === 'on') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'old API execution calibration');
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified Input API', output);
