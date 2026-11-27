'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF'].includes(mode), 'expected player.exe data output.json ON|OFF');
assert.ok(profile === undefined || profile === '--touch-profile'); const touchProfile = profile === '--touch-profile';
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), native = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/pointer-source-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
const engineFile = path.join(resources, 'src/cocos-js/cc.js');
const bundle = fs.readFileSync(engineFile, 'utf8');
let testBundle = bundle;
if (touchProfile) {
    // Exercise the existing touch-capable constructor path without claiming
    // that this Windows player has a physical touch device or OS frontend.
    for (const [from, to] of [
        ['if (sys.hasFeature(sys.Feature.INPUT_TOUCH))', 'if (true)'],
        ['const shouldSimulateTouch = !sys.hasFeature(sys.Feature.INPUT_TOUCH);', 'const shouldSimulateTouch = false;'],
        ['simulate: !sys.hasFeature(sys.Feature.INPUT_TOUCH)', 'simulate: false'],
    ]) { assert.equal(testBundle.split(from).length, 2); testBundle = testBundle.replace(from, to); }
    const feature = 'inputTouch: sys.hasFeature(sys.Feature.INPUT_TOUCH)';
    if (testBundle.includes(feature)) { assert.equal(testBundle.split(feature).length, 2); testBundle = testBundle.replace(feature, 'inputTouch: true'); }
    fs.writeFileSync(engineFile, testBundle);
}
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) {
    fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
}
const fixture = path.join(__dirname, 'pointer-source-fixture.js'), entry = path.join(resources, 'main.js');
const main = fs.readFileSync(entry, 'utf8'), hook = 'return application.init(cc);';
assert.equal(main.split(hook).length, 2);
const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
    'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installPointerSourceFixture(cc, ' + native + ', ' + touchProfile + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('Pointer source logs:', logFile);
const fd = fs.openSync(logFile, 'w'); let result;
try {
    result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
        timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } });
} finally { fs.closeSync(fd); }
if (result.error) throw result.error;
assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8');
assert.ok(!/POINTER_SOURCE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /POINTER_SOURCE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/POINTER_SOURCE (\{.*\})/g)].map(match => JSON.parse(match[1]));
assert.equal(samples.length, native ? 2 : 1);
for (const sample of samples) assert.equal(sample.native, native);
if (native) assert.deepEqual(samples[0], samples[1], 'input state changed after VM restart');
const records = []; let pending;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1' && Object.keys(samples[0].counts).length) {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'input-before') { assert.equal(pending, undefined); pending = value.frame; }
        if (value.kind === 'input-after') {
            assert.equal(value.frame, pending); records.push({ frame: value.frame, scripts: value.scripts }); pending = undefined;
        }
    }
    const names = Object.keys(samples[0].counts);
    assert.equal(pending, undefined); assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) {
        record.operation = names[index % names.length];
        if (native && ['coldMouse', 'idleMove', 'afterSourceOff', 'emptyTouch', 'afterOverride', 'afterEventPrototype', 'afterCapacity', 'afterDrain'].includes(record.operation)) assert.deepEqual(record.scripts, [], 'default pointer source executed JS');
        if (native && ['selected', 'selectedTouch'].includes(record.operation)) for (const script of record.scripts) if (script.url === 'src/cocos-js/cc.js') {
            for (const fn of script.functions) assert.ok(!['EventMouse', 'EventTouch', '_ccprivate$_dispatchEvent', '_ccprivate$_getLocation', '_simulateEventTouch', '_dispatchEventTouch', '_dispatchEventMouse'].includes(fn.functionName), 'default script source executed: ' + fn.functionName);
        }
        if (record.operation === 'getterFailure') assert.ok(record.scripts.flatMap(script => script.functions)
            .some(fn => fn.functionName === 'sourceLocationFailure' && fn.ranges[0].count === 1), 'missing actual override execution calibration');
    }
}
fs.writeFileSync(output, JSON.stringify({ samples, records, touchProfile, testBundle: hash(engineFile),
    testBundleTransform: touchProfile ? 'enable constructor touch registration and disable mouse simulation at three anchors' : null,
    diagnosticOnly: true, performanceComparable: false,
    player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture),
    probe: hash(path.join(__dirname, 'component-perf-probe.h')) }, null, 2) + '\n');
console.log('Verified pointer source', output);
