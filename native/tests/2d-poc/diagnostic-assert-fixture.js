function observeDiagnosticAssert() {
    const install = jsb.Node._installNativeShell, state = globalThis.__diagnosticAssert = {};
    if (install?.length !== 5) return;
    const wrapped = function (...args) { const value = Reflect.apply(install, this, args); if (args[1]?.diagnosticsRuntime) state.runtime = args[1].diagnosticsRuntime; return value; };
    Object.defineProperty(wrapped, 'length', { value: 5 }); jsb.Node._installNativeShell = wrapped;
}
function installDiagnosticAssertFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Diagnostic assertion'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('DIAGNOSTIC_ASSERT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, failure = Symbol('assert callback');
        const observations = [], results = [], trace = [], mark = jsb.fileUtils.getWritablePath() + 'diagnostic-assert-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const outcome = value => value.threw ? value.error === failure ? ['sentinel'] : [value.error.name, value.error.message] : ['returned', typeof value.value];
        for (const [index, args] of [[], [false], [false, undefined], [false, null], [false, 'message'], [false, 'value %s %d', 'x', 3], [false, 7, 8], [false, 2n], [false, Symbol('message')], [0, { toString() { trace.push('message'); return 'object'; } }, { toString() { trace.push('argument'); return 'arg'; } }]].entries()) {
            trace.length = 0; const value = attempt('assert-' + index, () => cc.assert(...args)); check(value.threw, 'false assertion throws'); results.push([index, outcome(value), trace.slice()]);
        }
        let conversions = 0; const bad = { [Symbol.toPrimitive]() { ++conversions; throw failure; } };
        check(!attempt('truthy-short-circuit', () => cc.assert({}, bad, bad)).threw && conversions === 0, 'truthy assertion does not format');
        check(attempt('raw-conversion-error', () => cc.assert(false, bad)).error === failure, 'raw message conversion error');
        const errorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Error'), originalError = Error;
        try {
            function CustomError(message) { trace.push(['construct', new.target === CustomError, message]); return failure; }
            Object.defineProperty(globalThis, 'Error', { configurable: true, get() { trace.push('error-get'); return CustomError; } });
            trace.length = 0; const value = attempt('dynamic-error-constructor', () => cc.assert(false, { toString() { trace.push('format'); return 'custom'; } }));
            check(value.threw && value.error instanceof CustomError, 'new ignores primitive constructor return'); results.push(trace.slice());
            globalThis.Error = originalError;
        } finally { Object.defineProperty(globalThis, 'Error', errorDescriptor); }
        try {
            globalThis.Error = function ErrorReplacement(message) { trace.push(message); return { custom: true, message }; };
            const value = attempt('error-object-return', () => cc.assert(false, 'returned object')); check(value.error?.custom && value.error.message === 'returned object', 'throw constructor result');
            globalThis.Error = function ErrorReplacement() { throw failure; };
            check(attempt('error-constructor-throws', () => cc.assert(false, 'message')).error === failure, 'raw constructor exception');
            globalThis.Error = () => {};
            check(attempt('error-not-constructor', () => cc.assert(false, 'message')).error instanceof TypeError, 'Error must be constructible');
        } finally { Object.defineProperty(globalThis, 'Error', errorDescriptor); }
        const formatter = cc.cclegacy.js.formatStr;
        cc.cclegacy.js.formatStr = function () { 'use strict'; trace.push(['formatter', this === null, arguments.length]); return 'custom format'; };
        try { trace.length = 0; const value = attempt('formatter-override', () => cc.assert(false, 'x', 1)); check(value.error.message === 'custom format', 'formatter override'); results.push(trace.slice()); }
        finally { cc.cclegacy.js.formatStr = formatter; }
        const iterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
        Object.defineProperty(Array.prototype, Symbol.iterator, { configurable: true, value: function* () { trace.push(['iterator', this.length]); yield 5; } });
        try { trace.length = 0; const value = attempt('rest-iterator', () => cc.assert(false, '%s', 1, 2)); results.push([outcome(value), trace.slice()]); }
        finally { Object.defineProperty(Array.prototype, Symbol.iterator, iterator); }
        const state = globalThis.__diagnosticAssert.runtime?.state;
        if (state) {
            const saved = Object.getOwnPropertyDescriptor(state, 'ccAssert');
            try { Object.defineProperty(state, 'ccAssert', { configurable: true, get() { trace.push('backend-get'); return function () { 'use strict'; check(this === undefined, 'backend receiver'); return failure; }; } });
                trace.length = 0; check(attempt('custom-backend', () => cc.assert(false, bad)).value === failure && conversions === 1, 'custom backend bypasses default formatting'); results.push(trace.slice());
            } finally { Object.defineProperty(state, 'ccAssert', saved); }
        }
        jsb.garbageCollect(); results.push(outcome(attempt('after-gc', () => cc.assert(false, 'after GC'))));
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('DIAGNOSTIC_ASSERT ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
