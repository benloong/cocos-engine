function observeDiagnosticIDs() {
    const install = jsb.Node._installNativeShell, state = globalThis.__diagnosticIDs = {};
    if (install?.length !== 5) return;
    const wrapped = function (...args) {
        const value = Reflect.apply(install, this, args), metadata = args[1];
        if (metadata?.diagnosticsRuntime) state.runtime = metadata.diagnosticsRuntime;
        if (metadata?.diagnosticsExports) state.api = { ...metadata.diagnosticsExports, ...value };
        return value;
    };
    Object.defineProperty(wrapped, 'length', { value: 5 }); jsb.Node._installNativeShell = wrapped;
}
function installDiagnosticIDsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Diagnostic IDs'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('DIAGNOSTIC_IDS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, captured = globalThis.__diagnosticIDs, api = captured.api || cc;
        const failure = Symbol('diagnostic callback'), observations = [], results = [], shapes = [], trace = [];
        const mark = jsb.fileUtils.getWritablePath() + 'diagnostic-ids-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const encode = value => value === failure ? 'sentinel' : typeof value === 'undefined' ? 'undefined' : typeof value === 'bigint' ? 'bigint:' + value : typeof value === 'symbol' ? 'symbol' : value;
        const fields = { log: 'ccLog', debug: 'ccDebug', warn: 'ccWarn', error: 'ccError', assert: 'ccAssert' };
        for (const name of [...Object.keys(fields), 'logID', 'debugID', 'warnID', 'errorID', 'assertID', 'getError']) {
            const fn = api[name]; check(typeof fn === 'function', name + ' export'); shapes.push([name, fn.name, fn.length, Object.hasOwn(fn, 'prototype'), fn.prototype.constructor === fn]);
        }
        const values = [[], [5000], [5000, 'name', 2], [undefined, null, undefined], [2n, 0n, -3n], [Symbol('id')], [5000, Symbol('argument')]];
        for (const [index, args] of values.entries()) {
            const value = attempt('getError-' + index, () => api.getError(...args)); results.push(['getError', index, value.threw ? value.error.name : encode(value.value)]);
        }
        const state = captured.runtime?.state, saved = state && Object.getOwnPropertyDescriptors(state);
        if (state) try {
            for (const [name, field] of Object.entries(fields)) Object.defineProperty(state, field, { configurable: true, get() { trace.push('get-' + name); return function () { 'use strict'; check(this === undefined, 'backend receiver'); trace.push([name, ...Array.from(arguments).map(encode)]); return failure; }; } });
            for (const name of Object.keys(fields)) {
                trace.length = 0; const value = attempt(name + '-forward', () => api[name](false, 'message', 2n)); check(value.value === failure, 'forward backend result'); results.push([name, trace.slice()]);
            }
            for (const name of ['logID', 'debugID', 'warnID', 'errorID', 'assertID']) for (const [index, args] of values.entries()) {
                trace.length = 0; const value = attempt(name + '-' + index, () => api[name](...(name === 'assertID' ? [false, ...args] : args)));
                results.push([name, index, value.threw ? value.error === failure ? 'sentinel' : value.error.name : encode(value.value), trace.slice()]);
            }
            trace.length = 0; const id = { [Symbol.toPrimitive](hint) { trace.push('id:' + hint); return 'changing-' + trace.length; } };
            attempt('id-conversion-order', () => api.warnID(id, { toString() { trace.push('parameter'); return 'value'; } })); results.push(trace.slice());
            const source = { [Symbol.toPrimitive]() { throw failure; } };
            check(!attempt('assert-short-circuit', () => api.assertID(true, source, source)).threw, 'truthy assertion skips conversion');
            Object.defineProperty(state, 'ccWarn', { configurable: true, get() { trace.push('warning-backend'); throw failure; } });
            check(attempt('raw-backend-error', () => api.warnID(5000)).error === failure, 'raw backend exception');
            check(attempt('raw-format-error', () => api.getError(source)).error === failure, 'raw conversion exception');
            const formatter = cc.cclegacy.js.formatStr; cc.cclegacy.js.formatStr = function (...args) { trace.push(['formatter', this === null, args.length]); return 'user-format'; };
            try { trace.length = 0; const result = attempt('format-override', () => api.getError(5000, 'x')); results.push([encode(result.value), trace.slice()]); }
            finally { cc.cclegacy.js.formatStr = formatter; }
            const ownApply = Object.getOwnPropertyDescriptor(formatter, 'apply');
            Object.defineProperty(formatter, 'apply', { configurable: true, value(receiver, data) { trace.push(['apply', this === formatter, receiver === null, data.length]); return 'user-apply'; } });
            try { trace.length = 0; const value = attempt('format-apply-override', () => api.getError(5000, 'x')); results.push([encode(value.value), trace.slice()]); }
            finally { if (ownApply) Object.defineProperty(formatter, 'apply', ownApply); else delete formatter.apply; }
            const ownString = Object.getOwnPropertyDescriptor(formatter, 'toString');
            Object.defineProperty(formatter, 'toString', { configurable: true, value() { throw failure; } });
            try { check(!attempt('format-no-source-coercion', () => api.getError(5000, 'x')).threw, 'formatting does not stringify the function'); }
            finally { if (ownString) Object.defineProperty(formatter, 'toString', ownString); else delete formatter.toString; }
            const exec = RegExp.prototype.exec; let originalExpression;
            RegExp.prototype.exec = function (input) { if (!originalExpression) originalExpression = this; trace.push(['exec', this === originalExpression]); return exec.call(this, input); };
            try { cc.js.formatStr('%s', 'capture'); trace.length = 0; const value = attempt('format-exec-override', () => api.getError(5000, 'x')); results.push([encode(value.value), trace.slice()]); }
            finally { RegExp.prototype.exec = exec; }
            const join = Array.prototype.join;
            Array.prototype.join = function (separator) { trace.push(['join', separator, this.length]); return 'joined'; };
            try { trace.length = 0; const result = attempt('join-override', () => api.getError(5000, 'x', 'y')); results.push([encode(result.value), trace.slice()]); }
            finally { Array.prototype.join = join; }
        } finally { for (const [name, descriptor] of Object.entries(saved)) Object.defineProperty(state, name, descriptor); }
        jsb.garbageCollect(); check(!attempt('after-gc', () => api.getError(5000, 'x')).threw, 'format after GC');
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes, debug: !!captured.runtime?.formatting?.debug }), sampleFile); console.log('DIAGNOSTIC_IDS ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
