'use strict';
// Thin-shell protocol contract; real V8 negotiation/restart is covered by the player fixtures.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.resolve(__dirname, '../../../cocos/scene-graph/component.jsb.ts'), 'utf8');
const begin = source.indexOf('// Direct script activation errors');
const end = source.indexOf('export const nativeDestruction');
assert.ok(begin >= 0 && end > begin, 'activation fragment boundaries');
const compiled = ts.transpileModule(source.slice(begin, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2020 }, reportDiagnostics: true,
});
assert.equal(compiled.diagnostics.length, 0);

let checks = 0;
for (const nativeFrames of [false, true]) {
    let dispatch, metadata;
    const reports = [], trace = [];
    const timers = {
        resumeTarget(r) { trace.push(['resume', r]); },
        pauseTarget(r) { trace.push(['pause', r]); },
    };
    const scheduler = {
        _onEnabled(r) { trace.push(['enable', r]); },
        _onDisabled(r) { trace.push(['disable', r]); },
    };
    const context = {
        nativeActivation: true, nativeFrames,
        NodeActivator: class {}, ComponentScheduler: class {}, NodeEventType: {},
        legacyCC: {
            _throw(e) { reports.push(e); },
            director: { getScheduler() { return timers; }, _compScheduler: scheduler },
        },
        jsb: { Node: { _installComponentActivation(fn, protocol, tracking) { dispatch = fn; metadata = [protocol, tracking]; return true; } } },
    };
    vm.createContext(context);
    vm.runInContext(compiled.outputText, context);
    assert.deepEqual(metadata, [1, false]);
    ++checks;
    const names = ['__preload', 'onLoad', 'onEnable', 'onDisable', 'onDestroy', 'schedule', 'postActivate'];
    for (let code = 0; code < names.length; ++code) {
        for (const event of [code, names[code]]) {
            for (const value of [false, true]) {
                let called = 0;
                const receiver = {
                    _onPostActivated(v) { assert.equal(this, receiver); assert.equal(v, value); ++called; },
                    internalOnDestroy() { assert.equal(this, receiver); ++called; },
                };
                if (code < 4) Object.defineProperty(receiver, names[code], {
                    get() {
                        ++checks;
                        return function () { assert.equal(this, receiver); ++called; };
                    },
                });
                trace.length = 0;
                assert.equal(dispatch(receiver, event, value), true);
                if (code === 5) {
                    assert.deepEqual(trace, [[nativeFrames ? (value ? 'resume' : 'pause') : (value ? 'enable' : 'disable'), receiver]]);
                    assert.equal(called, 0);
                } else {
                    assert.equal(called, 1);
                    assert.deepEqual(trace, []);
                }
                ++checks;
                if (code <= 4) {
                    const error = {};
                    const throwing = code === 4
                        ? { internalOnDestroy() { throw error; } }
                        : { [names[code]]() { throw error; } };
                    reports.length = 0;
                    if (value && code < 2) {
                        assert.equal(dispatch(throwing, event, value), true);
                        assert.deepEqual(reports, [error]);
                    } else {
                        assert.throws(() => dispatch(throwing, event, value), e => e === error);
                        assert.deepEqual(reports, []);
                    }
                    ++checks;
                }
            }
        }
    }
    assert.equal(dispatch({}, 99, false), false);
    ++checks;
    // Native direct-call errors must preserve the exact JS exception object.
    const original = {};
    context.jsb.Node._componentActivation = receiver => dispatch(receiver, 2, false);
    context.receiver = { onEnable() { throw original; } };
    reports.length = 0;
    assert.throws(() => vm.runInContext('activate(receiver)', context), e => e === original);
    assert.deepEqual(reports, []);
    ++checks;
    // Reentrant activation must restore the outer caller slot on unwind.
    const nested = {};
    context.receiver = {
        onEnable() {
            context.inner = { onEnable() { throw nested; } };
            assert.throws(() => vm.runInContext('activate(inner)', context), e => e === nested);
            throw original;
        },
    };
    assert.throws(() => vm.runInContext('activate(receiver)', context), e => e === original);
    assert.deepEqual(reports, []);
    ++checks;
    const target = { onLoad() { throw new Error('stale method'); } };
    assert.equal(dispatch({ onLoad() {
        target.onLoad = function () { assert.equal(this, target); ++checks; };
    } }, 1, true), true);
    assert.equal(dispatch(target, 1, true), true);
    // Optional destroy remains optional in both protocols.
    assert.equal(dispatch({}, 4, false), true);
    assert.equal(dispatch({}, 'onDestroy', false), true);
    ++checks;
    const rejected = { ...context, jsb: { Node: { _installComponentActivation() { return false; } } },
        NodeActivator: class {}, ComponentScheduler: class {} };
    vm.createContext(rejected);
    assert.throws(() => vm.runInContext(compiled.outputText, rejected), /activation registration failed/);
    assert.equal(rejected.NodeActivator.prototype.activateNode, undefined);
    ++checks;
}
const frameStart = source.indexOf('if (nativeFrames) {');
const frameEnd = source.indexOf('// Direct script activation errors');
const frameEnum = /const enum FrameHook \{[^}]+\}/.exec(source)[0];
const frameCode = ts.transpileModule(frameEnum + '\n' + source.slice(frameStart, frameEnd), {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
}).outputText;
const frameRejected = { nativeFrames: true, jsb: { Node: { _installComponentFrames() { return false; } } }, ComponentScheduler: class {} };
vm.createContext(frameRejected);
assert.throws(() => vm.runInContext(frameCode, frameRejected), /frame registration failed/);
assert.equal(frameRejected.ComponentScheduler.prototype.startPhase, undefined);
++checks;
console.log(`PASS: ${checks} activation contract checks (numeric/string, schedule/timers, dynamic lookup, exceptions, nested caller identity)`);
