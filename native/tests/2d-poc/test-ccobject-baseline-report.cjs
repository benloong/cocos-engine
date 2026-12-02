'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { verifyWeb, validate, compare, differences } = require('./verify-ccobject-lifecycle-baseline.cjs');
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
test('changed flags, callback order, return values and fixture identity are detected', () => {
    const modified = structuredClone(native);
    modified.cases[0].states.pending.flags = 0;
    assert.ok(differences(web.cases[0], modified.cases[0]).some(row => row.field.endsWith('pending.flags')));
    const reordered = structuredClone(web); reordered.cases[0].trace.reverse(); assert.throws(() => verifyWeb(reordered));
    const changed = structuredClone(web); changed.cases[0].trace[1][2] = true; assert.throws(() => verifyWeb(changed));
    modified.fixture.sha256 = 'mismatched'; assert.throws(() => compare(web, modified), /Fixtures differ/);
});
