'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Native Inspector protocol observations, never a per-frame script listener.
module.exports = function summarizeExecutionCoverage(log, result, data, mainSource) {
    assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR/);
    assert.deepEqual(result.probes, ['getter', ['getter-api-entries', 0], 'proxy', ['proxy-api-entries', 0]]);
    const intervals = new Map();
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue;
        const sample = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (sample.kind !== 'end' && sample.kind !== 'gap') continue;
        const key = sample.frame + ':' + sample.kind;
        assert.ok(!intervals.has(key), 'duplicate coverage interval');
        intervals.set(key, sample.scripts);
    }
    const engine = fs.readFileSync(path.join(data, 'src/cocos-js/cc.js'), 'utf8');
    function functions(scripts) {
        return scripts.flatMap(script => script.functions.map(fn => {
            const offset = fn.ranges[0].startOffset;
            const source = script.url === 'src/cocos-js/cc.js' ? engine : script.url === 'main.js' ? mainSource : undefined;
            return { scriptId: script.scriptId, url: script.url, name: fn.functionName, startOffset: offset,
                ...(source ? { line: source.slice(0, offset).split('\n').length } : {}),
                ranges: fn.ranges, isBlockCoverage: fn.isBlockCoverage };
        }));
    }
    for (const frame of [...result.samples, result.calibration, ...result.after]) {
        for (const kind of ['end', 'gap']) {
            const scripts = intervals.get(frame.id + ':' + kind);
            assert.ok(scripts, 'missing execution coverage interval');
            frame[kind].executedFunctions = functions(scripts);
        }
    }
    const calibration = ['end', 'gap'].flatMap(kind => result.calibration[kind].executedFunctions);
    for (const name of ['coverageListener', 'coverageNativeGetter', 'coverageProxyGet', 'coveragePromise']) {
        const matches = calibration.filter(fn => fn.name === name && fn.url === 'main.js');
        assert.equal(matches.length, 1, 'missing or duplicate actual execution: ' + name);
        assert.equal(matches[0].ranges[0].count, 1, 'wrong execution count: ' + name);
    }
    for (const frame of [...result.samples, ...result.after]) {
        const functions = [...frame.end.executedFunctions, ...frame.gap.executedFunctions];
        assert.ok(functions.every(fn => fn.url !== 'main.js'), 'sampling installed a script observer');
    }
    const roots = result.samples.map(frame => [...frame.end.executedFunctions, ...frame.gap.executedFunctions]
        .reduce((n, fn) => n + fn.ranges[0].count, 0));
    result.executionCoverage = { observer: 'V8 Inspector precise coverage, callCount + detailed blocks',
        diagnosticOnly: true, performanceComparable: false,
        functionInvocations: { min: Math.min(...roots), max: Math.max(...roots) },
        distinctFunctions: [...new Set(result.samples.flatMap(frame => frame.end.executedFunctions.map(fn => fn.url + ':' + fn.line + ' ' + fn.name)))],
        calibration: ['getter', 'Proxy get trap', 'Director listener', 'Promise reaction'] };
};
