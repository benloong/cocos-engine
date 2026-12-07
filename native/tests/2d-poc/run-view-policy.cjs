'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, ...profiles] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
assert.ok(profiles.every(profile => ['--prototype-getter', '--without-policy-installer'].includes(profile)));
const getterOverride = profiles.includes('--prototype-getter');
const withoutInstaller = profiles.includes('--without-policy-installer');
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), restart = ['ON', 'OLD'].includes(mode);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/view-policy-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const bundle = path.join(resources, 'src/cocos-js/cc.js'), source = fs.readFileSync(bundle, 'utf8'), anchor = 'const screenAdapter = new ScreenAdapter();';
assert.equal(source.split(anchor).length, 2); const legacyAnchor = 'legacyCC.screen = screen;'; assert.equal(source.split(legacyAnchor).length, 2); fs.writeFileSync(bundle, source.replace(anchor, anchor + '\n globalThis.__policyAdapter = screenAdapter;').replace(legacyAnchor, legacyAnchor + '\n globalThis.__policyLegacy = legacyCC;'));
const fixture = path.join(__dirname, 'view-policy-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);'; let main = fs.readFileSync(entry, 'utf8');
const early = "return System.import('cc').then((cc) => {"; assert.equal(main.split(early).length, 2);
main = main.replace(early, () => [fs.readFileSync(fixture, 'utf8'), 'installViewPolicyObserver(' + getterOverride + ');', early].join('\n'));
assert.equal(main.split(hook).length, 2); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installViewPolicyFixture(cc, ' + JSON.stringify(mode) + ', ' + getterOverride + ', ' + withoutInstaller + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('View policy logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/VIEW_POLICY_FAILED|FRAME_COVERAGE_ERROR/.test(log), /VIEW_POLICY_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/VIEW_POLICY (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'view-policy-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8'))); assert.equal(samples.length, restart ? 2 : 1);
for (const sample of samples) assert.equal(sample.mode, mode); if (restart) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    assert.equal(pending, false); const names = samples[0].observations; assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) record.operation = names[index % names.length];
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), observedEngineJS: hash(bundle), fixture: hash(fixture),
    runner: hash(__filename), getterOverride, probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified View policy', output);
