'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
assert.ok(profile === undefined || ['--touch-profile', '--preexpose'].includes(profile)); const touchProfile = profile === '--touch-profile', preexpose = profile === '--preexpose';
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/event-target-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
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
const fixture = path.join(__dirname, 'event-target-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);'; let main = fs.readFileSync(entry, 'utf8');
if (preexpose) {
    const early = "return System.import('cc').then((cc) => {"; assert.equal(main.split(early).length, 2);
    main = main.replace(early, () => `
        const eventTargetSetup = jsb.Director._installPointerSources;
        jsb.Director._installPointerSources = function (...args) {
            if (args.length === 2 && (typeof args[1] === 'boolean' || args[1] === 'screen' || args[1] === 'screen-facade' || args[1] === 'view' || args[1] === 'eventify' || args[1] === 'callbacks-invoker')) return Reflect.apply(eventTargetSetup, this, args);
            const target = args[0]._mouseInput._ccprivate$_eventTarget, table = target._callbackTable;
            const list = table['mouse-move'], infos = list.callbackInfos, info = infos[0];
            globalThis.__eventTargetAliases = { target, table, list, infos, info, callback: info.callback };
            return Reflect.apply(eventTargetSetup, this, args);
        };
        Object.defineProperty(jsb.Director._installPointerSources, 'length', { value: eventTargetSetup.length });
        ${early}`);
}
assert.equal(main.split(hook).length, 2); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'), 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installEventTargetFixture(cc, ' + JSON.stringify(mode) + ', ' + touchProfile + ', ' + preexpose + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('EventTarget logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/EVENT_TARGET_FAILED|FRAME_COVERAGE_ERROR/.test(log), /EVENT_TARGET_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/EVENT_TARGET (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'event-target-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8'))); assert.equal(samples.length, restart ? 2 : 1);
for (const sample of samples) { assert.equal(sample.mode, mode); assert.equal(sample.touchProfile, touchProfile); } if (restart) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    assert.equal(pending, false); const names = samples[0].observations; assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (native) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), 'EventTarget ran TS: ' + record.operation);
        else if (record.operation === 'construct') assert.ok(record.scripts.some(script => script.url === 'src/cocos-js/cc.js'), 'legacy constructor calibration');
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture),
    runner: hash(__filename), touchProfile, preexpose, probe: mode === 'BEFORE' ? JSON.parse(fs.readFileSync('docs/acceptance/native-2d-20261127/native-callback-storage.json', 'utf8')).sourceHashes['native/tests/2d-poc/component-perf-probe.h'] : hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified EventTarget', output);
