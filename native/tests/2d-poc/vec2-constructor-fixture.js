function installVec2ConstructorFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native Vec2 constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC2_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'vec2-constructor-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const shared = {}, raw = Symbol('Vec2 failure');
        const scalar = value => {
            if (typeof value === 'number') return ['number', Object.is(value, -0) ? '-0' : Number.isNaN(value) ? 'NaN' : !Number.isFinite(value) ? String(value) : value];
            if (typeof value === 'bigint' || typeof value === 'symbol') return [typeof value, String(value)];
            if (value === shared) return ['shared'];
            return [typeof value, typeof value === 'object' || typeof value === 'function' ? null : value];
        };
        const xy = value => [scalar(value.x), scalar(value.y)];
        const outcome = value => value.threw ? { error: value.error.name } : xy(value.value);
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message);
        check(cc.Vec2.name === 'Vec2' && cc.Vec2.length === 2 && cc.v2.length === 2, 'function identity');
        check(new cc.Vec2().constructor === cc.Vec2 && cc.Vec2.prototype.constructor === cc.Vec2, 'constructor identity');
        check(cc.cclegacy.Vec2 === cc.Vec2 && cc.cclegacy.v2 === cc.v2, 'legacy identities');
        check(cc.js.getClassByName('cc.Vec2') === cc.Vec2 && cc.js.getClassById('cc.Vec2') === cc.Vec2, 'class registries');
        const matrix = [[], [7], [7, 8, 9], [undefined, 2], [null], [null, 1], [false, -0], [NaN, Infinity], [0n, 10n], [2n, 0n],
            [Symbol('x'), Symbol('y')], [function input() {}, 3], [new Number(2), false], [[]], [{ x: -0, y: NaN }], [{ x: shared, y: undefined }], [{}, 7], ['5', '6']];
        for (let i = 0; i < matrix.length; ++i) {
            const a = attempt('construct-' + i, () => new cc.Vec2(...matrix[i]));
            const b = attempt('factory-' + i, () => cc.v2(...matrix[i]));
            const c = attempt('factory-new-' + i, () => new cc.v2(...matrix[i]));
            equal(outcome(a), outcome(b), 'factory overload'); equal(outcome(a), outcome(c), 'constructible factory');
            if (!a.threw) check(a.value instanceof cc.Vec2 && a.value instanceof cc.ValueType, 'prototype chain');
            results.push(outcome(a));
        }
        class Derived extends cc.Vec2 { constructor(...args) { super(...args); this.extra = 9; } }
        const derived = call('derived', () => new Derived(3, 4));
        check(derived.constructor === Derived && derived instanceof Derived && derived.extra === 9, 'derived newTarget');
        function Alternate() {}
        Alternate.prototype = Object.create(cc.Vec2.prototype);
        const alternate = call('alternate-target', () => Reflect.construct(cc.Vec2, [5, 6], Alternate));
        check(Object.getPrototypeOf(alternate) === Alternate.prototype, 'alternate prototype');
        const prototype = cc.Vec2.prototype, oldX = Object.getOwnPropertyDescriptor(prototype, 'x'), oldY = Object.getOwnPropertyDescriptor(prototype, 'y');
        try {
            for (const coordinate of ['x', 'y']) Object.defineProperty(prototype, coordinate, { configurable: true,
                set(value) { trace.push(['write-' + coordinate, value]); Object.defineProperty(this, coordinate, { configurable: true, writable: true, enumerable: true, value }); } });
            const source = { get x() { trace.push('read-x'); return 11; }, get y() { trace.push('read-y'); return 12; } };
            call('getter-write-order', () => new cc.Vec2(source));
            equal(trace, ['read-x', ['write-x', 11], 'read-y', ['write-y', 12]], 'read/write order'); results.push(trace.splice(0));
        } finally {
            if (oldX) Object.defineProperty(prototype, 'x', oldX); else delete prototype.x;
            if (oldY) Object.defineProperty(prototype, 'y', oldY); else delete prototype.y;
        }
        const bad = { get x() { throw raw; }, get y() { throw Error('unreachable y'); } };
        check(attempt('raw-x-error', () => new cc.Vec2(bad)).error === raw, 'raw getter error');
        const parent = Object.getPrototypeOf(cc.Vec2);
        function TemporaryBase() { trace.push(['parent', arguments.length, new.target === cc.Vec2, new.target === Derived]); }
        Object.setPrototypeOf(cc.Vec2, TemporaryBase);
        try {
            call('temporary-parent', () => new cc.Vec2(2, 3));
            call('temporary-parent-factory', () => cc.v2(4, 5));
            call('temporary-parent-clone', () => derived.clone());
            call('temporary-parent-derived', () => new Derived(6, 7));
            equal(trace, [['parent', 0, true, false], ['parent', 0, true, false], ['parent', 0, true, false], ['parent', 0, false, true]], 'parent/newTarget trace');
            results.push(trace.splice(0));
        } finally { Object.setPrototypeOf(cc.Vec2, parent); }
        function FrozenBase() { return Object.freeze({}); }
        Object.setPrototypeOf(cc.Vec2, FrozenBase);
        try {
            const source = { get x() { trace.push('x'); return 1; }, get y() { trace.push('y'); return 2; } };
            check(attempt('frozen-parent', () => new cc.Vec2(source)).error instanceof TypeError, 'strict write');
            equal(trace, ['x'], 'write failure before y'); results.push(trace.splice(0));
        } finally { Object.setPrototypeOf(cc.Vec2, parent); }
        function ThrowingBase() { throw raw; }
        Object.setPrototypeOf(cc.Vec2, ThrowingBase);
        try { check(attempt('parent-raw-error', () => new cc.Vec2(bad)).error === raw, 'parent raw error'); }
        finally { Object.setPrototypeOf(cc.Vec2, parent); }
        const target = new Proxy(function Target() {}, { get(owner, key, receiver) { if (key === 'prototype') throw raw; return Reflect.get(owner, key, receiver); } });
        check(attempt('prototype-raw-error', () => Reflect.construct(cc.Vec2, [], target)).error === raw, 'prototype error');
        check(attempt('without-new', () => cc.Vec2(1, 2)).error instanceof TypeError, 'class call rejected');
        const clone = call('clone', () => derived.clone());
        check(clone.constructor === cc.Vec2 && !(clone instanceof Derived), 'clone declared type');
        equal(xy(clone), xy(derived), 'clone values');
        const borrowed = { get x() { trace.push('x'); return -0; }, get y() { trace.push('y'); return NaN; } };
        const copy = call('borrowed-clone', () => cc.Vec2.prototype.clone.call(borrowed));
        check(copy.x === 0 && !Object.is(copy.x, -0) && copy.y === 0, 'clone constructor normalization'); results.push(trace.splice(0));
        const arrayZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
        try {
            Object.defineProperty(Array.prototype, '0', { configurable: true, get() { throw raw; }, set(value) { Object.defineProperty(this, '0', { configurable: true, writable: true, enumerable: true, value }); } });
            const value = call('missing-arguments-ignore-array-prototype', () => new cc.Vec2());
            check(value.x === 0 && value.y === 0, 'missing formals do not read Array.prototype');
        } finally { if (arrayZero) Object.defineProperty(Array.prototype, '0', arrayZero); else delete Array.prototype[0]; }
        call('set-reuses-initialization', () => clone.set({ x: 8, y: 9 })); equal(xy(clone), [['number', 8], ['number', 9]], 'set values');
        driver.action = driver.result = null; jsb.garbageCollect(); check(clone.x === 8 && clone.y === 9, 'value after GC');
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('VEC2_CONSTRUCTOR ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
