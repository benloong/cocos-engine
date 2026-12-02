'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'ccobject-lifecycle-baseline-fixture.js'), 'utf8');
const names = vm.runInNewContext(source + '\nccObjectLifecycleCaseNames()');
function validate(report, native = false) {
    assert.equal(report.completed, true, 'Incomplete run');
    assert.equal(report.productDiff, '', 'Dirty product sources');
    assert.deepEqual(report.cases.map(value => value.case), [...names], 'Missing, duplicate or reordered cases');
    for (const value of report.cases) {
        assert.ok(['observed', 'unavailable'].includes(value.status), `${value.case}: ${value.status}`);
        if (value.status === 'unavailable') assert.ok(['asset-TextureBase', 'asset-SimpleTexture', 'asset-MaterialInstance'].includes(value.case), 'Unexpected missing coverage: ' + value.case);
        if (native) assert.equal(value.process.exitCode, 0, value.case + ': player exit');
    }
}
function differences(a, b, field = '$', output = []) {
    if (Object.is(a, b)) return output;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
        output.push({ field, web: a === undefined ? '<missing>' : a, native: b === undefined ? '<missing>' : b }); return output;
    }
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[key], b[key], field + '.' + key, output);
    return output;
}
function comparable(value) { const { process: _process, ...result } = value; return result; }
function verifyWeb(web) {
    validate(web);
    const get = name => web.cases.find(row => row.case === name);
    const request = get('object-initial-request');
    assert.deepEqual(request.trace, [['destroy-first', 'return', true], ['destroy-repeat', 'return', false], ['destroy-after', 'return', false]]);
    assert.deepEqual([request.states.initial.flags, request.states.pending.flags, request.states.committed.flags], [0, 4, 5]);
    const failed = get('object-pre-error-retry');
    assert.equal(failed.states.first.valid, true); assert.equal(failed.states['later-first'].valid, true);
    assert.equal(failed.states.retry.valid, false); assert.equal(failed.states['later-retry'].valid, false);
    assert.deepEqual(failed.trace.filter(row => row[0].startsWith('flush-')), [['flush-first', 'throw', 'sentinel'], ['flush-retry', 'return', 'undefined']]);
    const destroyed = get('component-destroy-error-retry');
    assert.equal(destroyed.states.first.valid, true); assert.equal(destroyed.states.retry.valid, false);
    const fixed = get('object-fixed-batch');
    assert.equal(fixed.states['later-first'].strictValid, false); assert.equal(fixed.states['later-first'].valid, true);
    assert.equal(fixed.states['later-second'].valid, false);
}
function compare(web, native) {
    verifyWeb(web); validate(native, true);
    assert.equal(web.fixture.sha256, native.fixture.sha256, 'Fixtures differ');
    const cases = web.cases.map((value, index) => {
        const actual = comparable(native.cases[index]);
        const diff = differences(value, actual);
        return { case: value.case, status: value.status === 'unavailable' && actual.status === 'unavailable'
            ? 'unavailable-both' : diff.length ? 'different' : 'equal', differences: diff };
    });
    return { source: { web: web.sourceCommit, native: native.sourceCommit }, fixtureSHA256: web.fixture.sha256,
        scope: 'Observed script-visible behavior and separately labelled internal diagnostic state; not lifecycle acceptance',
        counts: Object.fromEntries(['equal', 'different', 'unavailable-both'].map(status => [status, cases.filter(row => row.status === status).length])), cases,
        architectureAccepted: false, lifecycleAligned: false, realNonV8Validated: false };
}
module.exports = { validate, differences, verifyWeb, compare };
if (require.main === module) {
    const [webFile, nativeFile, output] = process.argv.slice(2);
    assert.ok(webFile, 'Expected Web report, optionally Native report and comparison output');
    const web = JSON.parse(fs.readFileSync(webFile)); verifyWeb(web);
    if (nativeFile) {
        assert.ok(output); const result = compare(web, JSON.parse(fs.readFileSync(nativeFile)));
        fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n'); console.log('R1_LIFECYCLE_DIFF ' + JSON.stringify(result.counts));
    } else console.log('R1_WEB_BASELINE_VERIFIED cases=' + web.cases.length);
}
