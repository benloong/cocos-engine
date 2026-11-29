'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'BEFORE'].includes(mode), 'GC view fixture requires a native Root pool');
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/root-pool-gc-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const fixture = path.join(__dirname, 'root-pool-gc-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);', writable = path.join(run, 'writable'); fs.mkdirSync(writable);
let source = fs.readFileSync(entry, 'utf8'); assert.equal(source.split(hook).length, 2);
const early = "return System.import('cc').then((cc) => {"; assert.equal(source.split(early).length, 2);
source = source.replace(early, () => `const installMaintenance = jsb.Director._installFrameMaintenance;
jsb.Director._installFrameMaintenance = function (...args) {
    globalThis.__rootPoolGCManager = args[0];
    jsb.Director._installFrameMaintenance = installMaintenance;
    return Reflect.apply(installMaintenance, this, args);
};
` + early);
fs.writeFileSync(entry, source.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');', 'installRootPoolGCFixture(cc, ' + JSON.stringify(mode) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Root pool GC log:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/ROOT_POOL_GC_FAILED|FRAME_COVERAGE_ERROR/.test(log), /ROOT_POOL_GC_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/ROOT_POOL_GC (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, 1); assert.equal(samples[0].collected, true);
fs.writeFileSync(output, JSON.stringify({ samples, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture), runner: hash(__filename), log: hash(logFile), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('ROOT_POOL_GC_VERIFIED', output);
