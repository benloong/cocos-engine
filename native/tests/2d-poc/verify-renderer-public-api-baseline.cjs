'use strict';
// Records an intentionally failing execution gate; it does not accept the APIs.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), stage = path.dirname(directory);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const engine = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script =>
    script.functions.filter(fn => fn.ranges[0].count > 0).map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })));
const roles = {}, sources = {};
for (const name of ['renderer-public-api-fixture.js', 'run-renderer-public-api.cjs', 'verify-renderer-public-api-baseline.cjs']) sources[name] = hash(path.join(__dirname, name));
let current;
for (const [role, player] of [
    ['ON', 'renderer-restoration/signed-ON'], ['before', 'frame-runtime-cohort-after-color/frame-runtime-signed-ON'],
    ['components-only', 'renderer-restoration/components-only'], ['OFF', 'renderer-restoration/signed-OFF'],
]) {
    const file = path.join(directory, role + '.json'), value = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(value.player, hash(path.join(stage, player, 'native-2d-m6-gpu.exe')));
    assert.equal(value.engineJS, hash(path.join(stage, 'renderer-restoration/data/src/cocos-js/cc.js')));
    assert.equal(value.fixture, sources['renderer-public-api-fixture.js']); assert.equal(value.runner, sources['run-renderer-public-api.cjs']);
    assert.equal(value.coverageObserved, true); assert.equal(value.log, hash(value.logFile));
    assert.equal(value.samples.length, role === 'OFF' ? 1 : 2);
    assert.equal(value.records.length, role === 'OFF' ? 85 : 170);
    current ??= value;
    assert.deepEqual(value.samples[0].results, current.samples[0].results, role + ' behavior');
    assert.deepEqual(value.samples[0].observations, current.samples[0].observations, role + ' operation order');
    const residual = value.records.map(record => ({ operation: record.operation, functions: engine(record) })).filter(record => record.functions.length);
    roles[role] = { sha256: hash(file), player: value.player, engineJS: value.engineJS, rawLog: value.log,
        intervals: value.records.length, intervalsWithEngineExecution: residual.length,
        firstVMResidual: residual.filter(record => value.samples[0].observations.includes(record.operation)).slice(0, residual.length / value.samples.length) };
}
assert.equal(roles.ON.intervalsWithEngineExecution, 102);
const report = { date: '2026-11-30', status: 'Public renderer API baseline recorded; execution gate fails', goalComplete: false, allGatesAccepted: false,
    nativeSourceCommit: '9357765e80', fullWindowsCohortCommit: 'c8074eb079', zeroEngineExecutionGate: false,
    roles, sources, inventory: current.samples[0].inventory,
    next: ['Public Vec2/ValueType construction used inside measured Sprite and Label calls',
        'Sprite accessors, clamp semantics and atlas selection', 'Label font/cache/shadow and updateRenderData helpers',
        'Graphics path and impl acquisition helpers', 'Broaden real API coverage before accepting the whole public surface'],
    limitations: ['85 selected operations per VM; this is not the complete API surface.',
        'Prototype native-looking function inventory is diagnostic only; actual calls establish execution counts.',
        'User atlas overrides and raw exceptions remain inside measured calls. No engine function was exempted.'] };
fs.mkdirSync(path.dirname(path.resolve(outputArg)), { recursive: true });
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('RENDERER_PUBLIC_API_BASELINE_RECORDED gate=false engineIntervals=102/170');
