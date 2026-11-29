'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE'].includes(mode));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/pool-shrink-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'pool-shrink-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);', writable = path.join(run, 'writable'); fs.mkdirSync(writable);
let source = fs.readFileSync(entry, 'utf8'); assert.equal(source.split(hook).length, 2);
const early = "return System.import('cc').then((cc) => {"; assert.equal(source.split(early).length, 2);
const managerSetup = require('./stage-root-pool-manager.cjs')(resources, mode, '__poolShrinkManager');
if (mode === 'OFF') require('./stage-pool-fallback.cjs')(resources, 'diagnostics', '__poolShrinkDiagnostics');
source = source.replace(early, () => managerSetup + (mode === 'OFF' ? '' : `const originalShell = jsb.Node._installNativeShell;
if (typeof originalShell !== 'function' || originalShell.length !== 5) throw Error('Native diagnostic hook required');
jsb.Node._installNativeShell = function (a, b, c, d, e) {
    const result = Reflect.apply(originalShell, this, arguments);
    if (b?.diagnosticsState && result?.state) globalThis.__poolShrinkDiagnostics = result.state;
    if (b?.rootAssetView) jsb.Node._installNativeShell = originalShell;
    return result;
};
`) + early);
fs.writeFileSync(entry, source.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'installPoolShrinkFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Pool shrink log:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/POOL_SHRINK_FAILED|FRAME_COVERAGE_ERROR/.test(log), /POOL_SHRINK_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/POOL_SHRINK (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'pool-shrink-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8')));
assert.equal(samples.length, mode === 'ON' ? 2 : 1); if (mode === 'ON') assert.deepEqual(samples[0], samples[1]);
for (const sample of samples) { assert.equal(sample.behavior, true); }
const records = [], maintenance = []; let pending = false, maintenancePending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
        if (value.kind === 'maintenance-before') { assert.equal(maintenancePending, false); maintenancePending = true; }
        if (value.kind === 'maintenance-after') { assert.equal(maintenancePending, true); maintenance.push({ scripts: value.scripts }); maintenancePending = false; }
    }
    assert.equal(pending, false); assert.equal(records.length, samples[0].observations.length * samples.length);
    for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
    assert.equal(maintenancePending, false); assert.equal(maintenance.length, mode === 'OFF' ? 0 : samples.length * 2);
}
fs.writeFileSync(output, JSON.stringify({ samples, records, maintenance, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), stagedEngineJS: hash(path.join(resources, 'src/cocos-js/cc.js')), fallbackStaging: hash(path.join(__dirname, 'stage-pool-fallback.cjs')), fixture: hash(fixture), runner: hash(__filename), log: hash(logFile), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('POOL_SHRINK_VERIFIED', output);
