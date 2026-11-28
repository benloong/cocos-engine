'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile = 'normal'] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE'].includes(mode)); assert.ok(['normal', 'copied', 'override', 'metadata', 'loader', 'sdk', 'unknown', 'bloom-override', 'shadow-override'].includes(profile));
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/builtin-shadow-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'builtin-shadow-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);'; let source = fs.readFileSync(entry, 'utf8'); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const early = "return System.import('cc').then((cc) => {"; assert.equal(source.split(early).length, 2);
source = source.replace(early, () => [fs.readFileSync(fixture, 'utf8'), 'installBuiltinShadowObserver(' + JSON.stringify(profile) + ');', early].join('\n'));
assert.equal(source.split(hook).length, 2);
fs.writeFileSync(entry, source.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'application.showFPS = false;', 'installBuiltinShadowFixture(cc, ' + JSON.stringify(mode) + ', ' + JSON.stringify(profile) + ');', hook].join('\n')));
const bundle = path.join(resources, 'src/cocos-js/cc.js');
if (profile === 'sdk') fs.appendFileSync(bundle, '\n// native geometry view SDK calibration\n');
if (profile === 'unknown') { const file = path.join(resources, 'src/chunks/bundle.js'), original = fs.readFileSync(file, 'utf8'); assert.ok(original.includes('// Setup camera configs')); fs.writeFileSync(file, original.replace('// Setup camera configs', '// Setup camera configs changed module')); }
const logFile = path.join(run, 'player.log'); console.log('Post GPU logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/BUILTIN_SHADOW_FAILED|FRAME_COVERAGE_ERROR/.test(log), /BUILTIN_SHADOW_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/BUILTIN_SHADOW (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'builtin-shadow-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8')));
assert.equal(samples.length, mode === 'ON' ? 2 : 1); if (mode === 'ON') assert.deepEqual(samples[0], samples[1]);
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
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), observedEngineJS: hash(bundle), observedProjectJS: hash(path.join(resources, 'src/chunks/bundle.js')), fixture: hash(fixture), runner: hash(__filename), log: hash(logFile), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('SHADOW_VERIFIED', output);
