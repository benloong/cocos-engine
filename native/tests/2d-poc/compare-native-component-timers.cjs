'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
assert.equal(process.argv.length, 5, 'expected ON.json OFF.json comparison.json');
const [onFile, offFile, output] = process.argv.slice(2);
const on = JSON.parse(fs.readFileSync(onFile, 'utf8'));
const off = JSON.parse(fs.readFileSync(offFile, 'utf8'));
assert.equal(on.native, true); assert.equal(off.native, false);
assert.equal(on.fixture, off.fixture); assert.equal(on.engineJS, off.engineJS);
const matched = ['trace', 'assignedCalls', 'restoredKey', 'replacement', 'reentrantSwitch', 'destroyed', 'callbackTiming'];
for (const key of matched) assert.deepEqual(on[key], off[key], key);
assert.deepEqual(on.getterCalls.filter(value => value === 'call'), off.getterCalls.filter(value => value === 'call'));
assert.equal(on.metadataGetters, 1); assert.equal(off.metadataGetters, 2);
assert.ok(on.reentrantLookup && on.internalAccessor && on.proxyAccessor);
for (const name of ['disable', 'enable', 'changedKey', 'replacementDisable', 'replacementEnable', 'assignedHook']) assert.equal(on.counters[name], 0, name);
assert.equal(on.counters.userHooks, 2);
const result = { parity: true, matched, counters: on.counters,
    metadataGetterReads: { ON: on.metadataGetters, OFF: off.metadataGetters },
    nativeOnly: ['frame lookup cancellation reentry', 'internal accessor override', 'Proxy accessor lookup semantics'],
    counterScope: on.counterScope, fixture: on.fixture, engineJS: on.engineJS,
    players: { ON: on.player, OFF: off.player } };
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
console.log('Verified component timer parity:', output);
