'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { gzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { fileHash, treeHash, playerFiles } = require('./run-component-release-rollback.cjs');

const scenarios = ['builtins', 'scripts', 'mixed'];
const warmup = 32, frames = 96, nodes = 256, toggleEvery = 8;
const round = n => Number(n.toFixed(4));
const median = xs => {
    const sorted = xs.slice().sort((a, b) => a - b);
    return (sorted[Math.floor((xs.length - 1) / 2)] + sorted[Math.floor(xs.length / 2)]) / 2;
};

function launch(dir, files, name, config, native, trace) {
    for (const file of files) fs.copyFileSync(file, path.join(dir, path.basename(file)));
    fs.writeFileSync(path.join(dir, 'Resources/component-perf-config.json'), JSON.stringify(config));
    const logPath = path.join(dir, name + '.log');
    console.log('Measuring', name, config.order.join(','));
    const fd = fs.openSync(logPath, 'w');
    try {
        const env = { ...process.env };
        delete env.CC_NATIVE_FRAME_BASELINE;
        const result = spawnSync(path.join(dir, path.basename(files[0])), [], {
            cwd: dir, env, windowsHide: true, stdio: ['ignore', fd, fd], timeout: 120000,
        });
        if (result.error) throw result.error;
        assert.equal(result.status, 0, logPath);
    } finally {
        fs.closeSync(fd);
    }
    const log = fs.readFileSync(logPath, 'utf8');
    assert.doesNotMatch(log, /COMPONENT_PERF_FAILED|\[ERROR\]/, logPath);
    assert.match(log, /COMPONENT_PERF_DONE/, logPath);
    const results = [];
    const samples = [];
    let invocations;
    for (const line of log.split(/\r?\n/)) {
        const count = /Start print JSB function record info\.+ (\d+) times/.exec(line);
        if (count) {
            assert.equal(invocations, undefined);
            invocations = Number(count[1]);
        }
        const marker = /COMPONENT_PERF (\{.*\})/.exec(line);
        if (!marker) continue;
        const r = JSON.parse(marker[1]);
        samples.push({ ...r, jsbInvocations: invocations });
        assert.equal(r.native, native);
        assert.equal(r.trace, trace);
        assert.equal(r.scenario, config.order[Math.floor(results.length / 2)]);
        assert.equal(r.phase, results.length % 2 ? 'toggle' : 'steady');
        assert.equal(r.elapsedMs.length, frames);
        assert.equal(invocations !== undefined, trace);
        const sorted = r.elapsedMs.slice().sort((a, b) => a - b);
        const metrics = trace ? {
            jsbPerFrame: invocations / frames, v8EntriesPerFrame: r.v8Entries / frames,
        } : {
            frameP50Ms: median(sorted), frameP95Ms: sorted[Math.ceil(frames * 0.95) - 1],
            cpuMsPerFrame: r.cpuMs / frames, mainThreadKCyclesPerFrame: r.threadCycles / frames / 1000,
            privateMiB: r.privateBytes / 1048576,
            usedV8MiB: r.usedV8Bytes / 1048576, estimatedV8BytesPerFrame: r.estimatedV8AllocatedBytes / frames,
            gcCount: r.gc,
        };
        if (!trace && r.phase === 'toggle') {
            metrics.toggleFrameP50Ms = median(r.elapsedMs.filter((_, index) => index % config.toggleEvery === 0));
        }
        for (const [metric, value] of Object.entries(metrics)) {
            assert.ok(Number.isFinite(value) && value >= 0, metric);
            metrics[metric] = round(value);
        }
        if (trace) assert.ok(invocations > 0 && r.v8Entries > 0);
        results.push({ key: r.scenario + '/' + r.phase, metrics });
        invocations = undefined;
    }
    assert.equal(results.length, 6);
    return { renderer: /RENDERER: ([^\r\n]+)/.exec(log)[1], results, samples };
}

function main() {
    assert.equal(process.argv.length, 8, 'expected ON.exe OFF.exe trace-ON.exe trace-OFF.exe data output.json');
    const [on, off, traceOn, traceOff, data, output] = process.argv.slice(2).map(p => path.resolve(p));
    const players = {
        ON: playerFiles(on, 'ON'), OFF: playerFiles(off, 'OFF'),
        'trace-ON': playerFiles(traceOn, 'ON', true), 'trace-OFF': playerFiles(traceOff, 'OFF', true),
    };
    const libraries = files => Object.fromEntries(files.slice(1).map(f => [path.basename(f), fileHash(f)]));
    const expected = libraries(players.ON);
    for (const files of Object.values(players)) assert.deepEqual(libraries(files), expected);
    const root = path.join(__dirname, 'build');
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, 'component-perf-'));
    console.log('Raw player samples:', dir);
    fs.cpSync(data, path.join(dir, 'Resources'), { recursive: true });
    const entry = path.join(dir, 'Resources/main.js');
    const mainJS = fs.readFileSync(entry, 'utf8');
    const hook = 'return application.init(cc);';
    assert.equal(mainJS.split(hook).length, 2);
    const fixture = path.join(__dirname, 'component-perf-fixture.js');
    const writable = path.join(dir, 'writable');
    fs.mkdirSync(writable);
    fs.writeFileSync(entry, mainJS.replace(hook, () => [fs.readFileSync(fixture, 'utf8'),
        'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
        'application.showFPS = false;',
        "installComponentPerf(cc, JSON.parse(jsb.fileUtils.getStringFromFile('component-perf-config.json')));", hook].join('\n')));
    const report = {
        platform: 'Windows x64 / V8 Release', cpu: os.cpus()[0].model, osRelease: os.release(),
        exportedDataSHA256: treeHash(data),
        fixtureSHA256: fileHash(fixture), probeSHA256: fileHash(path.join(__dirname, 'component-perf-probe.h')),
        players: Object.fromEntries(Object.entries(players).map(([name, files]) => [name, fileHash(files[0])])),
        nodes, frames, warmup, toggleEvery, rounds: [], comparison: {},
    };
    const samples = [];
    for (let pair = 0; pair < 5; ++pair) {
        const trace = pair === 0;
        const rotation = Math.max(0, pair - 1) % scenarios.length;
        const order = [...scenarios.slice(rotation), ...scenarios.slice(0, rotation)];
        const modes = pair % 2 === 0 ? ['ON', 'OFF'] : ['OFF', 'ON'];
        const runs = {};
        for (const mode of modes) {
            const name = trace ? 'trace-' + mode : mode;
            const run = launch(dir, players[name], pair + '-' + name,
                { order, warmup, frames, nodes, toggleEvery }, mode === 'ON', trace);
            if (report.renderer) assert.equal(run.renderer, report.renderer);
            report.renderer = run.renderer;
            runs[mode] = Object.fromEntries(run.results.map(({ key, metrics }) => [key, metrics]));
            samples.push({ pair, mode, samples: run.samples });
        }
        report.rounds.push({ trace, order, modes, runs });
    }
    for (const key of Object.keys(report.rounds[0].runs.ON)) {
        const row = {};
        for (const trace of [false, true]) {
            const rounds = report.rounds.filter(s => s.trace === trace);
            for (const metric of Object.keys(rounds[0].runs.ON[key])) {
                const values = mode => rounds.map(s => s.runs[mode][key][metric]);
                const on = values('ON'), off = values('OFF');
                row[metric] = { OFF: round(median(off)), ON: round(median(on)) };
                if (off.every(n => n > 0)) row[metric].pairedDeltaPct = round(median(on.map((n, i) => 100 * (n / off[i] - 1))));
            }
        }
        report.comparison[key] = row;
    }
    const archive = path.join(path.dirname(output), path.parse(output).name + '.samples.json.gz');
    fs.writeFileSync(archive, gzipSync(JSON.stringify(samples)));
    report.rawSamples = { file: path.basename(archive), sha256: fileHash(archive) };
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    console.log('Verified', output);
}
main();
