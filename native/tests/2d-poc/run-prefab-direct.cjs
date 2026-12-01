'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, suite, profile = 'default', jit = 'ON'] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode)); assert.ok(['default', '--no-coverage', '--unknown-helper'].includes(profile));
const suites = { operations: ['prefab-operations', 'Operations'], expansion: ['prefab-expansion', 'Expansion'], targets: ['prefab-target-overrides', 'TargetOverrides'], create: ['prefab-create', 'Create'], entrypoints: ['prefab-entrypoints', 'Entrypoints'] };
assert.ok(suites[suite]); const [stem, install] = suites[suite];
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), digest = value => crypto.createHash('sha256').update(value).digest('hex');
const player = path.resolve(playerArg), data = path.resolve(dataArg), run = fs.mkdtempSync(path.join(__dirname, 'build/prefab-direct-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, stem + '-fixture.js'); let injected = fs.readFileSync(fixture, 'utf8');
const replace = (before, after) => { assert.ok(injected.includes(before), before); injected = injected.replaceAll(before, after); };
if (suite === 'operations') replace('emitter.emit(kind, null, records, map)', "Reflect.apply(({ children: U.applyMountedChildren, components: U.applyMountedComponents, remove: U.applyRemovedComponents, properties: U.applyPropertyOverrides })[kind], undefined, [null, records, map])");
if (suite === 'expansion') replace("emitter.emit('expand-instance', node, recursively)", 'U.expandPrefabInstanceNode(node, recursively)');
if (suite === 'create') replace("emitter.emit('create', ", 'U.createNodeWithPrefab(');
if (suite === 'targets') replace('asset.onLoaded()', 'cc.Prefab._utils.applyTargetOverrides(asset.data)');
const entry = path.join(resources, 'main.js'), main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);'; assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [injected, 'application.showFPS = false;', 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installPrefab' + install + 'Fixture(cc, ' + JSON.stringify(mode) + ', ' + JSON.stringify(jit === 'ON') + ');', hook].join('\n')));
const bundle = path.join(resources, 'src/cocos-js/cc.js');
if (profile === '--unknown-helper') { const source = fs.readFileSync(bundle, 'utf8'), anchor = 'function generateTargetMap(node, targetMap, isRoot) {'; assert.equal(source.split(anchor).length, 2); fs.writeFileSync(bundle, source.replace(anchor, anchor + '/* unknown direct helper calibration */')); }
const logFile = path.join(run, 'player.log'), fd = fs.openSync(logFile, 'w'); let result;
console.log('Prefab direct log:', logFile);
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000, stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'), marker = 'PREFAB_' + stem.replace('prefab-', '').replaceAll('-', '_').toUpperCase();
assert.ok(!/PREFAB_\w+_FAILED|FRAME_COVERAGE_ERROR/.test(log), /PREFAB_\w+_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(new RegExp(marker + ' (\\{.*\\})', 'g'))].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false;
for (const line of log.split(/\r?\n/)) { if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, profile === '--no-coverage' ? 0 : samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ suite, mode, jit, profile, samples, records, player: hash(player), engineJS: hash(bundle), sourceEngineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture), injectedFixture: digest(injected), injectedMain: hash(entry), runner: hash(__filename), logFile, log: hash(logFile), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('PREFAB_DIRECT_VERIFIED suite=' + suite + ' mode=' + mode);
