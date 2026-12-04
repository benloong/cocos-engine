'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg);
assert.ok(profile === undefined || ['--allocation-gc', '--reference-root', '--builtin-prefab-root'].includes(profile));
const allocationGC = profile === '--allocation-gc' || profile === '--builtin-prefab-root';
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/component-ownership-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'component-ownership-fixture.js'), entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installComponentOwnershipFixture(cc, ' + JSON.stringify(profile ?? null) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Component ownership log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/COMPONENT_OWNERSHIP_FAILED|FRAME_COVERAGE_ERROR/.test(log), /COMPONENT_OWNERSHIP_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/COMPONENT_OWNERSHIP (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, 2);
assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const report = { samples, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), diagnosticOnly: true, performanceComparable: false };
if (allocationGC) {
    const expected = profile === '--builtin-prefab-root' ? ['prefab:synchronous-root', 'prefab:allocation-driven-gc'] : ['allocation-driven-gc'];
    assert.deepEqual(samples[0].results, expected);
    report.gcCounts = [...log.matchAll(/COMPONENT_OWNERSHIP_GC (\d+)/g)].map(match => Number(match[1]));
    assert.equal(report.gcCounts.length, 2);
    assert.ok(report.gcCounts.every(count => count > 0));
} else if (profile === '--reference-root') {
    assert.deepEqual(samples[0].results, ['script:synchronous-root', 'native:synchronous-root']);
} else assert.equal(samples[0].results.length, 11);
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('COMPONENT_OWNERSHIP_VERIFIED');
