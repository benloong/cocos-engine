function installVec3ValuesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec3 values'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC3_VALUES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const mark = jsb.fileUtils.getWritablePath() + 'vec3-values-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('Vec3 callback'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const encode = value => typeof value === 'bigint' ? 'bigint:' + value : typeof value === 'symbol' ? 'symbol' : typeof value === 'function' ? 'function' : typeof value === 'undefined' ? 'undefined' : Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : value === Infinity ? 'Infinity' : value === -Infinity ? '-Infinity' : value;
        const xyz = value => [value.x, value.y, value.z].map(encode), outcome = value => value.threw ? { error: value.error === failure ? 'symbol' : value.error.name } : xyz(value.value);
        const type = cc.Vec3, factory = cc.v3;
        check(type.prototype.constructor === type && cc.js.getClassByName('cc.Vec3') === type, 'type identity');
        check(factory.prototype.constructor === factory, 'factory prototype constructor');
        check(call('direct-constructor', () => new type(1, 2, 3)).constructor === type, 'direct constructor identity; native migration remains a separate gate');
        const shapes = [];
        for (const [owner, names] of [[type, ['equals', 'strictEquals']], [type.prototype, ['set', 'clone', 'equals', 'strictEquals']]]) for (const name of names) {
            const d = Object.getOwnPropertyDescriptor(owner, name); shapes.push([name, d.enumerable, d.configurable, d.writable, d.value.name, d.value.length, Object.prototype.hasOwnProperty.call(d.value, 'prototype')]);
        }
        const inputs = [[], [1], [1, 2, 3], [undefined, 7], [null], [{ x: 4, y: 5, z: 6 }], [{ x: 4 }], [[1, 2, 3]], [false, NaN, -0], [1n, 2n, 3n], [Symbol('x'), 2, 3], [function X() {}, 2, 3]];
        for (const [index, args] of inputs.entries()) {
            const made = attempt('factory-' + index, () => factory(...args)), target = new type();
            const assigned = attempt('set-' + index, () => target.set(...args)); same(outcome(made), outcome(assigned), 'factory/set overload ' + index);
            results.push(outcome(made)); if (!made.threw) check(made.value.constructor === type && made.value instanceof cc.ValueType, 'factory type');
        }
        class Derived extends type {} class FactoryDerived extends factory {}
        const derived = new Derived(1, 2, 3);
        const clone = call('clone-derived', () => derived.clone()); check(clone.constructor === type && !(clone instanceof Derived), 'clone base type');
        check(call('factory-derived', () => new FactoryDerived(1, 2, 3)).constructor === type, 'factory ignores derived newTarget');
        const original = new type(); original.x = { x: 7, y: 8, z: 9 };
        same(xyz(call('clone-object-coordinate', () => original.clone())), [7, 8, 9], 'clone uses constructor object overload');
        for (const receiver of [null, undefined]) {
            let reads = 0; const source = { get x() { reads++; throw failure; } };
            const result = attempt('set-invalid-' + receiver, () => type.prototype.set.call(receiver, source));
            check(result.error === failure && reads === 1, 'RHS getter runs before failed assignment');
        }
        const source = { get x() { trace.push('read-x'); return 1; }, get y() { trace.push('read-y'); return 2; }, get z() { trace.push('read-z'); return 3; } }, receiver = {};
        for (const field of ['x', 'y', 'z']) Object.defineProperty(receiver, field, { set(value) { trace.push('write-' + field + ':' + value); } });
        call('set-getter-order', () => type.prototype.set.call(receiver, source)); same(trace, ['read-x', 'write-x:1', 'read-y', 'write-y:2', 'read-z', 'write-z:3'], 'assignment order'); results.push(trace.slice());
        for (const field of ['x', 'y', 'z']) {
            const value = { x: 1, y: 2, z: 3 }; Object.defineProperty(value, field, { get() { throw failure; } });
            check(attempt('factory-throw-' + field, () => factory(value)).error === failure, 'factory getter exception');
        }
        const pairs = [
            [{ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 }], [{ x: 1, y: 2, z: 3 }, { x: 1.0000001, y: 2, z: 3 }],
            [{ x: 1, y: 2, z: 3 }, { x: 9, y: 2, z: 3 }], [{ x: Infinity, y: 0, z: 0 }, { x: Infinity, y: 0, z: 0 }],
            [{ x: NaN, y: 0, z: 0 }, { x: NaN, y: 0, z: 0 }], [{ x: 1n, y: 0, z: 0 }, { x: 1n, y: 0, z: 0 }],
            [{ x: '1', y: '2', z: '3' }, { x: 1, y: 2, z: 3 }], [null, {}], [{ x: 1, y: 2, z: 3 }, null],
        ];
        for (const [index, pair] of pairs.entries()) for (const [ei, epsilon] of [undefined, 0, 1e-6, -1, NaN, Infinity, 1n, null].entries()) {
            const value = attempt('equals-' + index + '-' + ei, () => type.equals(...pair, epsilon)); results.push(value.threw ? { error: value.error.name } : value.value);
        }
        for (let mismatch = 0; mismatch <= 3; ++mismatch) {
            trace.length = 0; const a = {}, b = {};
            for (const [index, field] of ['x', 'y', 'z'].entries()) {
                Object.defineProperty(a, field, { get() { trace.push('a' + field); return index + 1; } });
                Object.defineProperty(b, field, { get() { trace.push('b' + field); return index === mismatch ? 99 : index + 1; } });
            }
            check(call('strict-order-' + mismatch, () => type.strictEquals(a, b)) === (mismatch === 3), 'strict result');
            same(trace, ['ax', 'bx', 'ay', 'by', 'az', 'bz'].slice(0, Math.min(mismatch + 1, 3) * 2), 'strict short circuit'); results.push(trace.slice());
            trace.length = 0; call('approx-order-' + mismatch, () => type.equals(a, b)); same(trace, ['ax', 'ay', 'az', 'bx', 'by', 'bz'], 'approx captures coordinates first'); results.push(trace.slice());
        }
        trace.length = 0;
        const numeric = name => ({ [Symbol.toPrimitive](hint) { trace.push(name + ':' + hint); return 1; } });
        const a = { x: numeric('ax'), y: numeric('ay'), z: numeric('az') }, b = { x: numeric('bx'), y: numeric('by'), z: numeric('bz') }, epsilon = numeric('epsilon');
        check(call('numeric-conversion-order', () => type.equals(a, b, epsilon)), 'coercive equality'); results.push(trace.slice());
        for (const field of ['x', 'y', 'z']) {
            const vector = { x: 1, y: 2, z: 3 }; Object.defineProperty(vector, field, { get() { throw failure; } });
            check(attempt('equals-throw-' + field, () => type.equals(vector, { x: 1, y: 2, z: 3 })).error === failure, 'equality getter exception');
        }
        const equals = Object.getOwnPropertyDescriptor(type, 'equals');
        Object.defineProperty(type, 'equals', { configurable: true, get() { trace.push('static-get:' + (this === type)); return function () { trace.push(['static-call', this === type, arguments.length, arguments[0] === null, arguments[2]]); return failure; }; } });
        try { trace.length = 0; check(call('instance-static-override', () => type.prototype.equals.call(null, {}, 0.25)) === failure, 'instance dispatches static override'); results.push(trace.slice()); }
        finally { Object.defineProperty(type, 'equals', equals); }
        const base = Object.getPrototypeOf(type);
        Object.setPrototypeOf(type, function Parent() { trace.push(['parent', new.target === type]); });
        try {
            trace.length = 0; same(xyz(call('factory-parent', () => factory(4, 5, 6))), [4, 5, 6], 'factory parent state');
            same(xyz(call('clone-parent', () => derived.clone())), [1, 2, 3], 'clone parent state'); results.push(trace.slice());
        } finally { Object.setPrototypeOf(type, base); }
        const abs = Math.abs, max = Math.max; Math.abs = Math.max = () => { throw failure; };
        try { check(call('captured-intrinsics', () => type.equals({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })), 'math aliases retain original intrinsics'); }
        finally { Math.abs = abs; Math.max = max; }
        check(attempt('factory-without-new', () => new factory(1, 2, 3)).value.constructor === type, 'constructible factory');
        jsb.garbageCollect(); check(call('after-gc', () => type.prototype.strictEquals.call({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })), 'strict instance after GC');
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes }), sampleFile); console.log('VEC3_VALUES ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
