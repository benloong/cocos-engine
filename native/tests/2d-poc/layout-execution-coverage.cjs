'use strict';
const assert = require('node:assert/strict');

// These checkpoints surround a C++ setter sequence, inside the test-only
// native probe. No script runs between the two collection calls by design.
module.exports = function layoutExecutionCoverage(log, result) {
    const records = [];
    let pending;
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'layout-before') {
            assert.equal(pending, undefined, 'overlapping layout probes');
            pending = value.frame;
        } else if (value.kind === 'layout-after') {
            assert.equal(value.frame, pending, 'layout probe crossed a frame boundary');
            records.push({ frame: value.frame, scripts: value.scripts });
            pending = undefined;
        }
    }
    assert.equal(pending, undefined, 'unfinished native layout probe');
    const measured = result.ui.filter(sample => sample.layoutSignals.counters.empty !== undefined);
    assert.equal(records.length, measured.length * 4, 'missing layout execution observations');
    for (const [index, sample] of measured.entries()) {
        if (!sample.layoutSignals.direct) continue;
        for (const step of [0, 2, 3]) assert.deepEqual(records[index * 4 + step].scripts, [], 'unobserved native layout executed JS');
        const once = records[index * 4 + 1].scripts.flatMap(script => script.functions);
        for (const name of ['onSize', 'onAnchor']) {
            assert.equal(once.filter(fn => fn.functionName === name && fn.ranges[0].count === 1).length, 1, 'missing layout callback calibration: ' + name);
        }
    }
    return { observer: 'V8 precise coverage at native probe boundaries', diagnosticOnly: true, performanceComparable: false, records };
};
