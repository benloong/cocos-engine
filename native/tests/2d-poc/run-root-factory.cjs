'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE'].includes(mode));
assert.ok(profile === undefined || (mode === 'ON' && ['--registered', '--registered-custom-ctor', '--generated-root'].includes(profile)));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/root-factory-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'root-factory-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);', writable = path.join(run, 'writable'); fs.mkdirSync(writable);
let source = fs.readFileSync(entry, 'utf8');
if (profile === '--registered-custom-ctor') {
    const early = "return System.import('cc').then((cc) => {";
    assert.equal(source.split(early).length, 2);
    source = source.replace(early, `const registerModel = jsb._registerModelConstructor;
jsb._registerModelConstructor = function (type, method, devices) {
    Reflect.apply(registerModel, this, [type, method, devices]);
    globalThis.__modelCtorCalls = 0;
    type.prototype._ctor = function projectModelConstructor() {
        this._device = devices.gfxDevice;
        this.projectModel = ++globalThis.__modelCtorCalls;
    };
};
` + early);
}
assert.equal(source.split(hook).length, 2);
fs.writeFileSync(entry, source.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'installRootFactoryFixture(cc, ' + JSON.stringify(mode) + ', ' + JSON.stringify(profile) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Root factory log:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/ROOT_FACTORY_FAILED|FRAME_COVERAGE_ERROR/.test(log), /ROOT_FACTORY_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/ROOT_FACTORY (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'root-factory-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8')));
assert.equal(samples.length, mode === 'ON' ? 2 : 1); if (mode === 'ON') assert.deepEqual(samples[0], samples[1]);
for (const sample of samples) { assert.equal(sample.native, mode === 'ON'); assert.equal(sample.behavior, true); }
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    assert.equal(pending, false); assert.equal(records.length, samples[0].observations.length * samples.length);
    for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
}
if (mode === 'ON' && profile !== '--generated-root' && records.length) {
    for (const record of records) {
        const engine = record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
        assert.deepEqual(engine, [], 'native factory executed engine JS: ' + record.operation);
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, profile, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture), runner: hash(__filename), log: hash(logFile), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('ROOT_FACTORY_VERIFIED', output);
