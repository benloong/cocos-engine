'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const fixtures = ['component-release-save', 'component-camera-canvas', 'component-composite',
    'component-renderer', 'component-ui', 'component-destruction'].map(name => name + '-fixture.js');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const fileHash = file => digest(fs.readFileSync(file));

// Include names and contents, so added, removed and renamed resources affect the fingerprint.
function treeHash(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).map(entry => {
        const file = path.join(dir, entry.name);
        return [entry.name, entry.isDirectory() ? treeHash(file) : fileHash(file)];
    }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return digest(JSON.stringify(entries));
}

function playerFiles(executable, option, trace = false) {
    const dir = path.dirname(executable);
    const cache = fs.readFileSync(path.join(dir, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
    assert.match(cache, /^CC_DEBUG_FORCE:BOOL=OFF\r?$/m);
    assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + option + '\\r?$', 'm'));
    assert.equal(/^CMAKE_CXX_FLAGS(?:_RELEASE)?:STRING=.*RECORD_JSB_INVOKING/m.test(cache), trace);
    return [executable, ...fs.readdirSync(dir).filter(name => name.toLowerCase().endsWith('.dll'))
        .map(name => path.join(dir, name))];
}

function records(log, name, count) {
    const samples = Array.from(log.matchAll(new RegExp(name + ' (\\{[^\\r\\n]*\\})', 'g')), hit => JSON.parse(hit[1]));
    assert.equal(samples.length, count, name + ' sample count');
    for (const sample of samples.slice(1)) assert.deepEqual(sample, samples[0], name + ' after VM restart');
    return samples[0];
}

function main() {
    assert.equal(process.argv.length, 6, 'expected ON.exe OFF.exe exported-data output.json');
    const [on, off, data, output] = process.argv.slice(2).map(arg => path.resolve(arg));
    const direct = playerFiles(on, 'ON');
    const reference = playerFiles(off, 'OFF');
    assert.deepEqual(direct.map(file => path.basename(file)).sort(), reference.map(file => path.basename(file)).sort());
    assert.notEqual(fileHash(on), fileHash(off));
    const build = path.join(__dirname, 'build');
    fs.mkdirSync(build, { recursive: true });
    const run = fs.mkdtempSync(path.join(build, 'component-release-'));
    console.log('Release rollback logs:', run);
    const resources = path.join(run, 'Resources');
    fs.cpSync(data, resources, { recursive: true });
    const writable = path.join(run, 'writable');
    fs.mkdirSync(writable);
    const entry = path.join(resources, 'main.js');
    const original = fs.readFileSync(entry, 'utf8');
    const hook = 'return application.init(cc);';
    assert.equal(original.split(hook).length, 2);
    const sources = fixtures.map(file => fs.readFileSync(path.join(__dirname, file), 'utf8'));
    // Keep exactly the same script on disk for all three process launches.
    fs.writeFileSync(entry, original.replace(hook, () => [...sources,
        'if (globalThis.CC_DEBUG !== false) throw Error("Expected a release JS bundle");',
        'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
        'application.showFPS = false;', 'installReleaseSave(cc);',
        'installComponentDestruction(cc, typeof jsb.Node._installDestruction === "function");', hook].join('\n')));
    const stagedHash = treeHash(resources);
    const report = {
        platform: 'Windows x64 / V8 Release', feature: 'CC_NATIVE_COMPONENT_API',
        exportedDataSHA256: treeHash(data),
        fixtures: Object.fromEntries(fixtures.map((name, i) => [name, digest(sources[i])])),
        players: { ON: fileHash(on), OFF: fileHash(off) }, launches: [],
    };
    const marker = path.join(writable, 'restart-pending');
    const save = path.join(writable, 'component-save.json');
    let previous = null;
    for (const [index, option] of ['ON', 'OFF', 'ON'].entries()) {
        const native = option === 'ON';
        const binaries = native ? direct : reference;
        for (const file of binaries) fs.copyFileSync(file, path.join(run, path.basename(file)));
        if (fs.existsSync(marker)) fs.renameSync(marker, path.join(run, 'vm-restart-' + index));
        if (previous) assert.deepEqual(JSON.parse(fs.readFileSync(save, 'utf8')), previous);
        assert.equal(treeHash(resources), stagedHash, 'installed resources changed between launches');
        const logPath = path.join(run, index + '-' + option + '.log');
        const fd = fs.openSync(logPath, 'w');
        try {
            const env = { ...process.env };
            delete env.CC_NATIVE_FRAME_BASELINE;
            const proc = spawnSync(path.join(run, path.basename(binaries[0])), [], {
                cwd: run, env, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 120000,
            });
            if (proc.error) throw proc.error;
            assert.equal(proc.status, 0, logPath);
        } finally {
            fs.closeSync(fd);
        }
        const log = fs.readFileSync(logPath, 'utf8');
        assert.doesNotMatch(log, /COMPONENT_DESTRUCTION_FAILED|P5_STALE_RECEIVER|FRAME_TRACE begin/);
        const result = records(log, 'COMPONENT_DESTRUCTION', 1);
        const checkpoint = records(log, 'COMPONENT_RELEASE_SAVE', 1);
        const restored = previous || { opacity: 255, enabled: true };
        assert.deepEqual(checkpoint.previous, previous);
        assert.deepEqual(checkpoint.restored, restored);
        previous = { opacity: (restored.opacity + 1) % 256, enabled: !restored.enabled };
        assert.deepEqual(checkpoint.saved, previous);
        assert.deepEqual(JSON.parse(fs.readFileSync(save, 'utf8')), previous);
        assert.equal(result.restarted, native);
        assert.equal(fs.existsSync(marker), native);
        const runs = native ? 2 : 1;
        const { native: observed, ...ui } = records(log, 'COMPONENT_UI', runs);
        assert.equal(observed, native);
        const { direct: directSignals, counters: layoutCounters, ...layoutBehavior } = ui.layoutSignals;
        const nativeDirector = /^CC_NATIVE_DIRECTOR:BOOL=ON\r?$/m.test(fs.readFileSync(
            path.join(path.dirname(native ? on : off), 'CMakeCache.txt'), 'utf8'));
        assert.equal(directSignals, nativeDirector && native, 'layout signal capability differs from build');
        if (layoutCounters.empty !== undefined && directSignals) {
            const { once, ...idle } = layoutCounters;
            assert.deepEqual(idle, { empty: 0, after: 0, invalid: 0 });
            // New native identity/invocation helpers add API entries inside
            // selected once callbacks; keep raw counts in the release record.
            // Native CallbacksInvoker.emit adds one call per removed signal
            // from the existing JSB wrapper without adding user callbacks.
            assert.ok([2, 4, 6, 8].includes(once), 'unexpected selected layout API entries');
        }
        ui.layoutSignals = layoutBehavior;
        const measurements = { prefab: result.prefab, before: result.before, after: result.after, ui,
            renderers: records(log, 'COMPONENT_RENDERERS', runs), composite: records(log, 'COMPONENT_COMPOSITE', runs),
            cameraCanvas: records(log, 'COMPONENT_CAMERA_CANVAS', runs) };
        if (index === 0) report.measurements = measurements;
        else assert.deepEqual(measurements, report.measurements, 'release path changed fixture output');
        const errors = Array.from(log.matchAll(/\[ERROR\]: JS: ([^\r\n]+)/g), hit => hit[1]);
        assert.deepEqual(errors, native ? Array(2).fill('Error: intentional P5 destroy exception') : []);
        report.launches.push({ option, vmRuns: runs, calls: result.calls, checkpoint,
            layoutSignals: { direct: directSignals, counters: layoutCounters } });
    }
    assert.equal(treeHash(resources), stagedHash);
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    console.log('Verified component release rollback:', output);
}

module.exports = { fileHash, treeHash, playerFiles };
if (require.main === module) main();
