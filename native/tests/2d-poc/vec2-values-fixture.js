function installVec2ValuesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec2 comparisons'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC2_VALUES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'vec2-values-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('Vec2 callback'), type = cc.Vec2; director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const encode = value => typeof value === 'undefined' ? 'undefined' : typeof value === 'bigint' ? 'bigint:' + value : Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : value;
        const observe = (name, action) => { trace.length = 0; const result = attempt(name, action); results.push({ name, value: result.threw ? { error: result.error === failure ? 'symbol' : result.error.name } : encode(result.value), trace: trace.slice() }); return result; };
        check(type.prototype.constructor === type && cc.js.getClassById('cc.Vec2') === type && cc.cclegacy.Vec2 === type, 'public type identity');
        const shapes = [];
        for (const owner of [type, type.prototype]) for (const name of ['equals', 'strictEquals']) {
            const d = Object.getOwnPropertyDescriptor(owner, name); shapes.push([owner === type, name, d.enumerable, d.configurable, d.writable, d.value.name, d.value.length, Object.prototype.hasOwnProperty.call(d.value, 'prototype')]);
            check(attempt('nonconstructible-' + shapes.length, () => new d.value()).error instanceof TypeError, 'method construction rejected');
        }
        const pairs = [[{ x: 1, y: 2 }, { x: 1, y: 2 }], [{ x: 1, y: 2 }, { x: 1.0000001, y: 2 }], [{ x: 1, y: 2 }, { x: 9, y: 2 }],
            [{ x: Infinity, y: 0 }, { x: Infinity, y: 0 }], [{ x: NaN, y: 0 }, { x: NaN, y: 0 }], [{ x: 1n, y: 2n }, { x: 1n, y: 2n }],
            [{ x: '1', y: '2' }, { x: 1, y: 2 }], [null, {}], [{}, null], [{ x: Symbol('x'), y: 2 }, {}]];
        for (const [index, pair] of pairs.entries()) for (const [ei, epsilon] of [undefined, 0, 1e-6, -1, NaN, Infinity, 1n, null].entries()) {
            observe('approx-' + index + '-' + ei, () => type.equals(...pair, epsilon));
        }
        for (const [index, pair] of pairs.entries()) {
            observe('strict-static-' + index, () => type.strictEquals(...pair));
            observe('strict-instance-' + index, () => type.prototype.strictEquals.call(...pair));
        }
        for (const [index, value] of [undefined, null, false, 0, -0, 0n, NaN, ''].entries()) observe('strict-falsy-' + index, () => type.prototype.strictEquals.call(null, value));
        for (let mismatch = 0; mismatch <= 2; ++mismatch) {
            const a = {}, b = {};
            for (const [index, field] of ['x', 'y'].entries()) {
                Object.defineProperty(a, field, { get() { trace.push('a' + field); return index + 1; } });
                Object.defineProperty(b, field, { get() { trace.push('b' + field); return index === mismatch ? 99 : index + 1; } });
            }
            observe('strict-order-' + mismatch, () => type.strictEquals(a, b));
            observe('approx-order-' + mismatch, () => type.equals(a, b));
        }
        const numeric = name => ({ [Symbol.toPrimitive](hint) { trace.push(name + ':' + hint); return 1; } });
        const a = {}, b = {};
        for (const field of ['x', 'y']) {
            Object.defineProperty(a, field, { get() { trace.push('get-a' + field); return numeric('a' + field); } });
            Object.defineProperty(b, field, { get() { trace.push('get-b' + field); return numeric('b' + field); } });
        }
        observe('numeric-order', () => type.equals(a, b, numeric('epsilon')));
        for (const field of ['x', 'y']) {
            const value = { x: 1, y: 2 }; Object.defineProperty(value, field, { get() { throw failure; } });
            check(observe('raw-getter-' + field, () => type.equals(value, { x: 1, y: 2 })).error === failure, 'raw getter error');
        }
        const mutating = { get x() { trace.push('mutate-y'); bValue.y = 99; return 1; }, y: 2 }, bValue = { x: 1, y: 2 };
        observe('mutation-before-next-axis', () => type.equals(mutating, bValue));
        const equals = Object.getOwnPropertyDescriptor(type, 'equals');
        Object.defineProperty(type, 'equals', { configurable: true, get() { trace.push('static-get:' + (this === type)); return function () { trace.push(['static-call', this === type, arguments.length, arguments[0] === null, arguments[2]]); return failure; }; } });
        try {
            const result = observe('public-receiver', () => type.prototype.equals.call(null, {}, 0.25));
            check(result.value === failure, 'override result'); results[results.length - 1].value = 'symbol';
        } finally { Object.defineProperty(type, 'equals', equals); }
        const abs = Math.abs, max = Math.max; Math.abs = Math.max = () => { throw failure; };
        try { check(observe('captured-math', () => type.equals({ x: 1, y: 2 }, { x: 1, y: 2 })).value, 'captured math'); }
        finally { Math.abs = abs; Math.max = max; }
        jsb.garbageCollect(); check(observe('after-gc', () => type.prototype.equals.call({ x: 1, y: 2 }, { x: 1, y: 2 })).value, 'after GC');
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes }), sampleFile); console.log('VEC2_VALUES ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
