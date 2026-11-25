// Usage: node run-frame-baseline.cjs <instrumented-player.exe> <exported-data> <output.json> [scenario]
// For P4 use --component-scheduler (ON) or --component-scheduler-reference (OFF).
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
    const destruction = ['--component-destruction', '--component-destruction-reference'].includes(scenario[0]);
    const frames = ['--component-scheduler', '--component-scheduler-reference'].includes(scenario[0]);
    const activation = scenario[0] === '--component-activation' || scenario[0] === '--component-scheduler';
    const componentAPI = activation || scenario[0] === '--component-api';
    const lifecycle = frames || componentAPI || scenario[0] === '--component-lifecycle';
    assert.ok(!scenario.length || ((lifecycle || destruction) && scenario.length === 1), 'unexpected fixture option');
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
    const fixture = path.join(__dirname, destruction ? 'component-destruction-fixture.js' : lifecycle ? 'component-lifecycle-fixture.js' : 'frame-baseline-fixture.js');
    const frameFixture = path.join(__dirname, 'component-frame-fixture.js');
    const install = destruction ? 'installComponentDestruction' : lifecycle ? 'installComponentLifecycle' : 'installFrameBaseline';
    const writable = path.join(run, 'writable');
    fs.mkdirSync(writable);
    fs.writeFileSync(entry, original.replace(hook, () =>
        (frames ? fs.readFileSync(frameFixture, 'utf8') + '\n' : '') + fs.readFileSync(fixture, 'utf8') + '\njsb.fileUtils.setWritablePath(' +
        JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');\napplication.showFPS = false;\n' + install + '(cc, ' + (componentAPI || scenario[0] === '--component-destruction') + ', ' + activation + ', ' + frames + ');\n' + hook));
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
    if (destruction) {
        assert.ok(!log.includes('P5_STALE_RECEIVER'), 'old VM receiver invoked on shutdown');
        const result = JSON.parse(/COMPONENT_DESTRUCTION (\{.*\})/.exec(log)?.[1] || 'null');
        assert.ok(result, /COMPONENT_DESTRUCTION_FAILED [^\n]+/.exec(log)?.[0] || 'missing destruction result');
        assert.equal(result.restarted, scenario[0] === '--component-destruction');
        const errors = [...log.matchAll(/\[ERROR\]: JS: ([^\r\n]+)/g)].map(match => match[1]);
        assert.deepEqual(errors, result.restarted ? Array(2).fill('Error: intentional P5 destroy exception') : []);
        fs.writeFileSync(output, JSON.stringify({ ...result, fixture: hash(fixture), player: hash(player),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        console.log('Verified destruction', output);
        return;
    }
    const report = lifecycle ? require('./verify-component-lifecycle.cjs')(log, componentAPI, activation) : summarize(log);
    const hashes = { player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture) };
    if (frames) {
        const checks = JSON.parse(/COMPONENT_FRAMES (\{.*\})/.exec(log)?.[1] || 'null');
        assert.ok(checks, 'missing frame scheduler results');
        for (const name of ['paused', 'orderedPhases', 'deltaAndReceiver', 'replacedAndContinued', 'reset', 'startOnce',
            'deferredStart', 'nextUpdate', 'directorReset']) {
            assert.equal(checks[name], true, name);
        }
        report.frames = checks;
        hashes.frameFixture = hash(frameFixture);
    }
    if (lifecycle) hashes.prefab = hash(prefab);
    fs.writeFileSync(output, JSON.stringify({ platform: 'Windows x64 / V8', hashes, ...report }, null, 2) + '\n');
    console.log('Verified', lifecycle ? 'component lifecycle' : report.samples.length + ' frames', output);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
