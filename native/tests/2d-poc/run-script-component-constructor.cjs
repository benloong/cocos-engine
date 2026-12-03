'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode));
assert.ok(profile === undefined || ['--no-coverage', '--baseline', '--verify-generated', '--verify-legacy-constructor'].includes(profile));
const legacyConstructor = profile === '--verify-legacy-constructor';
const player = path.resolve(playerArg), data = path.resolve(dataArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/script-component-constructor-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
const fixture = path.join(__dirname, 'script-component-constructor-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);';
let main = fs.readFileSync(entry, 'utf8');
if (profile === '--verify-generated' || legacyConstructor) {
    const preImport = "return System.import('cc').then((cc) => {";
    assert.equal(main.split(preImport).length, 2);
    main = main.replace(preImport, () => `{
        const seen = new Set();
        jsb.Node._createScriptComponent = new Proxy(jsb.Node._createScriptComponent, {
            apply(target, receiver, args) {
                if (!seen.has(args.length)) {
                    seen.add(args.length);
                    console.log('R3_SCRIPT_FACTORY_ARITY ' + args.length);
                }
                return Reflect.apply(target, receiver, args);
            },
        });
        ${legacyConstructor ? `
        const install = jsb.Node._installNativeShell;
        const observe = function (...args) {
            const metadata = args[1];
            if (metadata?.componentClasses?.excluded) {
                globalThis.__scriptConstructorExcluded = metadata.componentClasses.excluded;
            }
            if (metadata?.componentState?.construction?.operations) {
                const { operations, ...construction } = metadata.componentState.construction;
                args[1] = { ...metadata, componentState: { ...metadata.componentState, construction } };
                globalThis.__scriptConstructorOperationsRemoved = !!operations;
            }
            return Reflect.apply(install, this, args);
        };
        Object.defineProperty(observe, 'length', { value: install.length });
        jsb.Node._installNativeShell = observe;
        ` : ''}
    }
    ` + preImport);
}
assert.equal(main.split(hook).length, 2);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'application.showFPS = false;',
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'installScriptComponentConstructorFixture(cc, ' + JSON.stringify(mode) + ', ' + JSON.stringify(legacyConstructor) + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Script component constructor log:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, windowsHide: true, timeout: 120000,
    stdio: ['ignore', fd, fd], env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1' } }); }
finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/SCRIPT_COMPONENT_CONSTRUCTOR_FAILED|FRAME_COVERAGE_ERROR/.test(log), /SCRIPT_COMPONENT_CONSTRUCTOR_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/SCRIPT_COMPONENT_CONSTRUCTOR (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(JSON.parse(match[1]).sampleFile, 'utf8'))); assert.equal(samples.length, mode === 'ON' ? 2 : 1);
if (samples.length === 2) assert.deepEqual({ ...samples[0], restarted: true }, samples[1]);
const records = []; let pending = false;
for (const line of log.split(/\r?\n/)) {
    if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
    if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
    if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
}
assert.equal(pending, false); assert.equal(records.length, profile === '--no-coverage' ? 0 : samples.length * samples[0].observations.length);
for (const [index, record] of records.entries()) record.operation = samples[0].observations[index % samples[0].observations.length];
const factoryCalls = [...log.matchAll(/R3_SCRIPT_FACTORY_ARITY (\d+)/g)].map(match => Number(match[1]));
if (profile === '--verify-generated') assert.deepEqual(factoryCalls, [6, 2, 6, 2]);
if (legacyConstructor) assert.deepEqual(factoryCalls, [2, 2]);
if (mode === 'ON' && (profile === undefined || profile === '--verify-generated' || legacyConstructor)) {
    for (const operation of ['base', 'registered', 'derived', 'anonymous', 'anonymous-again', 'new-target', 'id-setter', 'execution-order', 'prototype-error', 'order-error', 'constructor-error', 'recovery', 'default-fields', 'no-new']) {
        const rows = records.filter(record => record.operation === operation);
        assert.equal(rows.length, 2, operation);
        for (const row of rows) assert.equal(row.scripts.filter(script => script.url !== 'main.js')
            .flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0))).length, 0, operation);
    }
}
fs.writeFileSync(path.resolve(outputArg), JSON.stringify({ samples, records, factoryCalls, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')),
    fixture: hash(fixture), runner: hash(__filename), logFile, log: hash(logFile), coverageObserved: profile !== '--no-coverage', diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('SCRIPT_COMPONENT_CONSTRUCTOR_VERIFIED mode=' + mode);
