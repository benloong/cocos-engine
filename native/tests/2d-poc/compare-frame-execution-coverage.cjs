'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [onFile, offFile, output, restartFile, rollbackFile] = process.argv.slice(2);
assert.ok(onFile && offFile && output, 'expected ON.json OFF.json output.json');
const [on, off] = [onFile, offFile].map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
assert.equal(on.native, true);
assert.equal(off.native, false);
assert.equal(on.engineJS, off.engineJS);
assert.equal(on.fixture, off.fixture);
assert.deepEqual(on.callbacks, off.callbacks);
assert.deepEqual(on.probes, off.probes);
function compact(report) {
    const dictionary = [];
    const keys = new Map();
    function interval(value) {
        return { v8Entries: value.v8Entries, promiseReactions: value.promiseReactions,
            executions: value.executedFunctions.map(fn => {
                const key = JSON.stringify(fn);
                if (!keys.has(key)) { keys.set(key, dictionary.length); dictionary.push(fn); }
                return keys.get(key);
            }) };
    }
    function frame(value) { return { id: value.id, end: interval(value.end), gap: interval(value.gap) }; }
    return { player: report.player, apiEntries: report.entries, executionCoverage: report.executionCoverage,
        frames: report.samples.map(frame), calibration: frame(report.calibration), after: report.after.map(frame), dictionary };
}
const report = { date: '2026-11-26', platform: 'Windows MSVC x64 / V8 11.6 / diagnostic Release',
    parent: '0351b8deab', status: 'execution observer calibrated; whole-frame zero-JS gate remains pending',
    engineJS: on.engineJS, fixture: on.fixture,
    configuration: { CC_NATIVE_DIRECTOR: 'explicit ON; reference OFF', CC_NATIVE_COMPONENT_API: 'ON; reference OFF',
        RECORD_JSB_INVOKING: true, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: '1', USE_V8_DEBUGGER: 0 },
    interpretation: 'API entries and source-function executions are separate counts. Precise coverage changes optimization and adds collection cost; these are diagnostic inventories, not performance measurements.',
    calibration: { callbacks: on.callbacks, rawNativePropertyReads: on.probes,
        verified: ['getter body', 'Proxy get trap', 'Director once listener', 'Promise reaction',
            '60 consecutive steady frames plus following gaps', '10 post-calibration frames plus gaps',
            'no per-frame script observer', 'empty scene retains real input/UI/maintenance paths'] },
    ON: compact(on), OFF: compact(off) };
if (restartFile) {
    const restart = JSON.parse(fs.readFileSync(restartFile, 'utf8'));
    assert.equal(restart.player, on.player);
    assert.equal(restart.engineJS, on.engineJS);
    assert.equal(restart.executionObserverSessions, 2);
    report.vmRestart = restart;
}
if (rollbackFile) {
    const rollback = JSON.parse(fs.readFileSync(rollbackFile, 'utf8'));
    assert.deepEqual(rollback.launches.map(item => item.option), ['ON', 'OFF', 'ON']);
    report.ordinaryReleaseRollback = rollback;
}
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('Verified execution observer calibration and ON/OFF inventory', output);
