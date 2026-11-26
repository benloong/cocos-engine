'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
assert.equal(process.argv.length, 5, 'expected ON.json OFF.json comparison.json');
const [onFile, offFile, output] = process.argv.slice(2);
const on = JSON.parse(fs.readFileSync(onFile, 'utf8'));
const off = JSON.parse(fs.readFileSync(offFile, 'utf8'));
assert.equal(on.native, true);
assert.equal(off.native, false);
assert.equal(on.nativeObject, true);
assert.equal(off.nativeObject, false);
assert.equal(on.fixture, off.fixture, 'fixtures must match');
assert.equal(on.engineJS, off.engineJS, 'engine JS must match');
for (const key of ['trace', 'live', 'collisionTrace', 'corpus', 'priorities', 'perBandSnapshot',
    'dynamicUpdate', 'mutation', 'bulk', 'exception', 'getterException', 'gcCycle', 'systemOverride', 'repeatForever']) {
    assert.deepEqual(on[key], off[key], key + ' parity');
}
assert.deepEqual(on.entries, { initialized: 0, waiting: 0, due: 1, paused: 0, removed: 0 });
assert.equal(on.corpus.queries.length, 120);
assert.ok(on.corpus.calls.length > 0);
const result = { parity: true, operationSamples: on.corpus.queries.length, callbacks: on.corpus.calls.length,
    nativeObject: on.nativeObject, entries: on.entries, fixture: on.fixture, engineJS: on.engineJS,
    players: { ON: on.player, OFF: off.player } };
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
console.log('Verified scheduler parity:', output);
