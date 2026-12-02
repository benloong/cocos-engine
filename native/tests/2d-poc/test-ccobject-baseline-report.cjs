'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { verifyWeb, validate, compare, differences, comparePublicTypes } = require('./verify-ccobject-lifecycle-baseline.cjs');
const evidence = path.join(__dirname, '../../../docs/acceptance/native-r1-20261202');
const web = require(path.join(evidence, 'ccobject-web-release.json'));
const native = require(path.join(evidence, 'ccobject-native-release.json'));
test('actual Web runtime records the pending/committed and error/retry contracts', () => verifyWeb(web));
test('actual Native capture is complete without accepting its behavioral differences', () => {
    validate(native, true);
    const result = compare(web, native);
    assert.ok(result.cases.find(row => row.case === 'component-destroy-error-retry').differences.length);
    assert.equal(result.lifecycleAligned, false);
});
test('missing cases and fixture failures cannot masquerade as a baseline', () => {
    const missing = structuredClone(web); missing.cases.pop(); assert.throws(() => validate(missing), /cases/);
    const failed = structuredClone(web); failed.cases[0].status = 'fixture-error'; assert.throws(() => validate(failed), /fixture-error/);
    const skipped = structuredClone(web); skipped.cases[0].status = 'unavailable'; assert.throws(() => validate(skipped), /missing coverage/);
    const partial = structuredClone(web); partial.completed = false; assert.throws(() => validate(partial), /Incomplete/);
});
test('a completed observed trace cannot hide a failing native process', () => {
    const failed = structuredClone(native);
    failed.cases.find(row => row.case === 'node-destroy-event-error').process.exitCode = 3221225477;
    assert.equal(failed.completed, true);
    assert.equal(failed.cases.find(row => row.case === 'node-destroy-event-error').status, 'observed');
    assert.throws(() => compare(web, failed), /node-destroy-event-error: player exit/);
});
test('changed flags, callback order, return values and fixture identity are detected', () => {
    const modified = structuredClone(native);
    modified.cases[0].states.pending.flags = 0;
    assert.ok(differences(web.cases[0], modified.cases[0]).some(row => row.field.endsWith('pending.flags')));
    const reordered = structuredClone(web); reordered.cases[0].trace.reverse(); assert.throws(() => verifyWeb(reordered));
    const changed = structuredClone(web); changed.cases[0].trace[1][2] = true; assert.throws(() => verifyWeb(changed));
    modified.fixture.sha256 = 'mismatched'; assert.throws(() => compare(web, modified), /Fixtures differ/);
});
test('public namespace, inherited texture lifecycle and Native UI types have actual paired captures', () => {
    const w = require(path.join(evidence, 'ccobject-public-types-web.json'));
    const n = require(path.join(evidence, 'ccobject-public-types-native.json'));
    assert.deepEqual(comparePublicTypes(w, n).counts, { equal: 8, different: 0 });
    const missing = structuredClone(w); missing.cases.pop(); assert.throws(() => comparePublicTypes(missing, n));
    const changed = structuredClone(n); changed.cases[1].states.pending.flags = 0;
    assert.equal(comparePublicTypes(w, changed).counts.different, 1);
});
