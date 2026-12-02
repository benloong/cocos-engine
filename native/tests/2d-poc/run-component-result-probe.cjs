'use strict';
// Exercise raw lifecycle adapters before loading the TS shell, in fresh VMs.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, probeArg] = process.argv.slice(2);
assert.ok(playerArg && dataArg && outputArg && probeArg, 'expected player.exe data output.json local-probe.js');
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), probe = path.resolve(__dirname, probeArg);
assert.equal(path.dirname(probe), __dirname, 'Use a local contract probe');
assert.ok(!fs.existsSync(output), 'Preserve prior evidence');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/component-result-')), resources = path.join(run, 'Resources');
fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
fs.writeFileSync(path.join(resources, 'main.js'), fs.readFileSync(probe, 'utf8') + '\nconsole.log("COMPONENT_CONTRACT_PROBE_DONE"); __exit();\n');
const samples = [];
for (let index = 0; index < 2; ++index) {
    const logFile = path.join(run, 'player-' + index + '.log'), fd = fs.openSync(logFile, 'w');
    let result;
    try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 30000 }); }
    finally { fs.closeSync(fd); }
    if (result.error) throw result.error;
    const log = fs.readFileSync(logFile, 'utf8');
    assert.equal(result.status, 0, logFile);
    assert.ok(log.includes('COMPONENT_CONTRACT_PROBE_DONE') && !/COMPONENT_\w+_FAILED/.test(log), logFile);
    samples.push({ exitCode: result.status, log: logFile, sha256: hash(logFile), markers: log.split(/\r?\n/).filter(line => /COMPONENT_.*(?:OK|CASES)/.test(line)).map(line => line.replace(/^.*JS: /, '')) });
}
assert.deepEqual(samples[0].markers, samples[1].markers, 'Same contract results in both fresh VMs');
fs.writeFileSync(output, JSON.stringify({ player: hash(player), probe: { file: probeArg, sha256: hash(probe) }, runner: hash(__filename), samples, freshProcesses: true, sameProcessVMRestart: false }, null, 2) + '\n');
console.log('COMPONENT_RESULT_PROBE_VERIFIED ' + output);
