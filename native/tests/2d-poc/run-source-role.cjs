'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
assert.ok(profile === undefined || profile === '--touch-profile'); const touchProfile = profile === '--touch-profile', native = ['ON', 'OLD'].includes(mode);
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/source-role-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
const engineFile = path.join(resources, 'src/cocos-js/cc.js'); let bundle = fs.readFileSync(engineFile, 'utf8');
if (touchProfile) {
    for (const [from, to] of [
        ['if (sys.hasFeature(sys.Feature.INPUT_TOUCH))', 'if (true)'],
        ['const shouldSimulateTouch = !sys.hasFeature(sys.Feature.INPUT_TOUCH);', 'const shouldSimulateTouch = false;'],
        ['simulate: !sys.hasFeature(sys.Feature.INPUT_TOUCH)', 'simulate: false'],
    ]) { assert.equal(bundle.split(from).length, 2); bundle = bundle.replace(from, to); }
    const feature = 'inputTouch: sys.hasFeature(sys.Feature.INPUT_TOUCH)';
    if (bundle.includes(feature)) { assert.equal(bundle.split(feature).length, 2); bundle = bundle.replace(feature, 'inputTouch: true'); }
    fs.writeFileSync(engineFile, bundle);
}
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'source-role-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'application.showFPS = false;',
    'installSourceRoleFixture(cc, ' + JSON.stringify(mode) + ', ' + touchProfile + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Source role logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/SOURCE_ROLE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /SOURCE_ROLE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/SOURCE_ROLE (\{.*\})/g)].map(match => JSON.parse(match[1])); assert.equal(samples.length, native ? 2 : 1);
for (const sample of samples) { assert.equal(sample.mode, mode); assert.equal(sample.touchProfile, touchProfile); }
if (native) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1' && Object.keys(samples[0].counts).length) {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'input-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'input-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    const names = Object.keys(samples[0].counts); assert.equal(pending, false); assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'source role ran TS: ' + record.operation);
        else if (record.operation === 'beforeDefault') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy source calibration');
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), testBundle: hash(engineFile),
    fixture: hash(fixture), runner: hash(__filename), probe: hash(path.join(__dirname, 'component-perf-probe.h')),
    diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified source role', output);
