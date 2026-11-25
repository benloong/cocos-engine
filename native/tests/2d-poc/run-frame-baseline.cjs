// Usage: node run-frame-baseline.cjs <instrumented-player.exe> <exported-data> <output.json> [--component-lifecycle | --component-api | --component-activation]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

function summarize(log) {
    const frames = new Map();
    let current = 0;
    let start;
    let inventory;
    let result;
    for (const line of log.split(/\r?\n/)) {
        let m;
        if ((m = /^FRAME_TRACE begin (\d+)/.exec(line))) {
            current = Number(m[1]);
            frames.set(current, { id: current, targets: [], gapTargets: [], dispatch: [], gapDispatch: [] });
        } else if ((m = /^FRAME_TRACE (end|gap) (\d+) (\d+) (\d+)/.exec(line))) {
            const frame = frames.get(Number(m[2]));
            if (frame) frame[m[1]] = { v8Entries: Number(m[3]), promiseReactions: Number(m[4]) };
        } else if ((m = /^FRAME_TRACE dispatch (\d+) (frame|gap) (.*)/.exec(line))) {
            const frame = frames.get(Number(m[1]));
            if (frame) frame[m[2] === 'frame' ? 'dispatch' : 'gapDispatch'].push(m[3]);
        } else if ((m = /^FRAME_TRACE call (\d+) (frame|gap) (.*)/.exec(line))) {
            const frame = frames.get(Number(m[1]));
            if (frame) frame[m[2] === 'frame' ? 'targets' : 'gapTargets'].push(m[3]);
        } else if (line.includes('FRAME_BASELINE_ARMED')) {
            assert.equal(start, undefined, 'duplicate fixture start');
            start = current + 1;
        } else if ((m = /FRAME_BASELINE_INVENTORY (\{.*\})/.exec(line))) {
            inventory = JSON.parse(m[1]);
        } else if ((m = /FRAME_BASELINE_RESULT (\{.*\})/.exec(line))) {
            result = JSON.parse(m[1]);
        }
    }
    assert.ok(start && inventory && result, 'missing native frames or fixture markers');
    assert.deepEqual(inventory.components, [], 'expected empty running scene');
    assert.deepEqual(result.callbacks, [['director.once', 65], ['promise.then', 65]]);
    assert.equal(result.variants.length, 1, 'unstable stage order');
    const [{ order, count }] = result.variants;
    assert.equal(count, 71);
    const samples = Array.from({ length: count }, (_, i) => {
        const frame = frames.get(start + i);
        assert.ok(frame?.end && frame.gap, 'incomplete frame or following gap');
        assert.ok(frame.end.v8Entries > 0 && frame.targets.length > 0, 'missing native observation');
        assert.equal(frame.dispatch.filter(name => name === 'gameTick').length, 1, 'expected one legacy gameTick');
        return { ...frame, scenario: i < 60 ? 'empty' : i === 60 ? 'listener-and-promise' : 'empty-after' };
    });
    assert.ok(samples[60].end.promiseReactions + samples[60].gap.promiseReactions > 0, 'VM missed the calibration reaction');
    for (const marker of ['startPhase', 'updatePhase', 'lateUpdatePhase', 'Root.frameMove']) {
        assert.ok(order.includes(marker), 'missing ' + marker);
    }
    const betweenFrameEvents = [...frames.values()].filter(frame => frame.gapDispatch.length)
        .map(frame => ({ id: frame.id, dispatch: frame.gapDispatch, targets: frame.gapTargets, counters: frame.gap }));
    return { inventory, stageOrder: order, callbacks: result.callbacks, betweenFrameEvents, samples };
}

async function main() {
    const [player, data, output] = process.argv.slice(2, 5).map(p => path.resolve(p));
    assert.ok(player && data && output, 'expected player, exported data and output path');
    const scenario = process.argv.slice(5);
    const activation = scenario[0] === '--component-activation';
    const componentAPI = activation || scenario[0] === '--component-api';
    const lifecycle = componentAPI || scenario[0] === '--component-lifecycle';
    assert.ok(!scenario.length || (lifecycle && scenario.length === 1), 'unexpected fixture option');
    const build = path.join(__dirname, 'build');
    fs.mkdirSync(build, { recursive: true });
    const run = fs.mkdtempSync(path.join(build, 'frame-baseline-'));
    const resources = path.join(run, 'Resources');
    const sourceDir = path.dirname(player);
    const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    for (const name of fs.readdirSync(sourceDir)) {
        if (/\.dll$/i.test(name) || name === path.basename(player)) {
            fs.copyFileSync(path.join(sourceDir, name), path.join(run, name));
        }
    }
    fs.cpSync(data, resources, { recursive: true });
    const prefab = path.join(__dirname, 'fixtures/component-lifecycle.prefab');
    if (lifecycle) fs.copyFileSync(prefab, path.join(resources, path.basename(prefab)));
    const entry = path.join(resources, 'main.js');
    const hook = 'return application.init(cc);';
    const original = fs.readFileSync(entry, 'utf8');
    assert.equal(original.split(hook).length, 2, 'expected one application.init hook');
    const fixture = path.join(__dirname, lifecycle ? 'component-lifecycle-fixture.js' : 'frame-baseline-fixture.js');
    const install = lifecycle ? 'installComponentLifecycle' : 'installFrameBaseline';
    const writable = path.join(run, 'writable');
    fs.mkdirSync(writable);
    fs.writeFileSync(entry, original.replace(hook, () =>
        fs.readFileSync(fixture, 'utf8') + '\njsb.fileUtils.setWritablePath(' +
        JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');\napplication.showFPS = false;\n' + install + '(cc, ' + componentAPI + ', ' + activation + ');\n' + hook));
    const logfile = path.join(run, 'player.log');
    const fd = fs.openSync(logfile, 'w');
    console.log('Raw trace:', logfile);
    let code;
    try {
        const proc = spawn(path.join(run, path.basename(player)), [], {
            cwd: run, windowsHide: true, stdio: ['ignore', fd, fd],
            env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' },
        });
        const timeout = setTimeout(() => proc.kill(), 120000);
        try {
            code = await new Promise((resolve, reject) => {
                proc.once('error', reject);
                proc.once('exit', resolve);
            });
        } finally {
            clearTimeout(timeout);
        }
    } finally {
        fs.closeSync(fd);
    }
    assert.equal(code, 0, 'player did not exit normally, see ' + logfile);
    const log = fs.readFileSync(logfile, 'utf8');
    const report = lifecycle ? require('./verify-component-lifecycle.cjs')(log, componentAPI, activation) : summarize(log);
    const hashes = { player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture) };
    if (lifecycle) hashes.prefab = hash(prefab);
    fs.writeFileSync(output, JSON.stringify({ platform: 'Windows x64 / V8', hashes, ...report }, null, 2) + '\n');
    console.log('Verified', lifecycle ? 'component lifecycle' : report.samples.length + ' frames', output);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
