'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');

const [webPath, ...nativePaths] = process.argv.slice(2);
assert.ok(webPath && nativePaths.length, 'Usage: compare-m4-mask-graphics.cjs <web results.json> <native results.json> [...]');

function readReport(file, command) {
    const report = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(report.command[0], command);
    assert.equal(report.completed, true);
    assert.equal(report.productDiff, '');
    assert.deepEqual(report.cases.map(sample => sample.case), ['m4-mask', 'm4-graphics', 'm4-sprite-label']);
    for (const sample of report.cases) assert.equal(sample.status, 'observed', sample.error);
    return report;
}

function unpack(runs, width, height) {
    const bytes = Buffer.alloc(width * height * 4);
    let position = 0;
    assert.equal(runs.length % 2, 0);
    for (let i = 0; i < runs.length; i += 2) {
        const [rgba, count] = [runs[i], runs[i + 1]];
        assert.ok(Number.isInteger(count) && count > 0 && position + count * 4 <= bytes.length);
        for (let j = 0; j < count; j++, position += 4) bytes.writeUInt32BE(rgba, position);
    }
    assert.equal(position, bytes.length);
    return bytes;
}

const web = readReport(webPath, 'web');
const captureHashes = {};
const pixels = new Map();
for (const sample of web.cases) {
    const { width, height, captures } = sample.states;
    assert.deepEqual([width, height], [96, 96]);
    for (const [name, runs] of Object.entries(captures)) {
        assert.ok(!pixels.has(name), name);
        const bytes = unpack(runs, width, height);
        pixels.set(name, bytes);
        captureHashes[name] = createHash('sha256').update(bytes).digest('hex');
    }
}
assert.equal(pixels.size, 23);

const natives = nativePaths.map(file => {
    const native = readReport(file, 'native');
    assert.equal(native.executionFailed, false);
    assert.equal(native.productTree, web.productTree);
    assert.equal(native.fixture.sha256, web.fixture.sha256);
    for (const [index, sample] of native.cases.entries()) {
        const reference = web.cases[index];
        assert.deepEqual(sample.trace, reference.trace, sample.case);
        const { width, height, captures } = sample.states;
        assert.deepEqual([width, height], [96, 96]);
        assert.deepEqual(Object.keys(captures), Object.keys(reference.states.captures));
        for (const [name, runs] of Object.entries(captures)) {
            assert.ok(unpack(runs, width, height).equals(pixels.get(name)), file + ' ' + name);
        }
    }
    return { player: native.player.sha256, sdk: native.engine.sha256, command: native.command };
});

console.log(JSON.stringify({
    candidate: web.sourceCommit,
    fixture: web.fixture,
    web: { sdk: web.engine.sha256, command: web.command },
    natives,
    captureCount: pixels.size,
    maxChannelDifference: 0,
    assertions: Object.fromEntries(web.cases.map(sample => [sample.case, sample.trace])),
    captureHashes,
}, null, 2));
