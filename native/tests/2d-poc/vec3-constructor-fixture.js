function installVec3ConstructorFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec3 constructor'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC3_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const type = cc.Vec3, failure = Symbol('constructor callback'), observations = [], results = [], trace = [];
        const mark = jsb.fileUtils.getWritablePath() + 'vec3-constructor-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const encode = value => typeof value === 'bigint' ? 'bigint:' + value : typeof value === 'symbol' ? 'symbol' : typeof value === 'function' ? 'function' : typeof value === 'undefined' ? 'undefined' : Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : value === Infinity ? 'Infinity' : value;
        const xyz = value => [value.x, value.y, value.z].map(encode);
        check(type.prototype.constructor === type && cc.js.getClassByName('cc.Vec3') === type && cc.js.getClassById(cc.js.getClassId(type)) === type, 'unique class identity');
        const shape = [type.name, type.length, Object.getOwnPropertyDescriptor(type, 'prototype').writable, ...['writable', 'enumerable', 'configurable'].map(field => Object.getOwnPropertyDescriptor(type.prototype, 'constructor')[field])];
        for (const name of ['ZERO', 'ONE', 'UNIT_X', 'UNIT_Y', 'UNIT_Z']) if (type[name]) check(type[name].constructor === type && type[name] instanceof type, 'constant identity ' + name);
        const inputs = [[], [undefined, 3, 4], [1], [1, 2, 3], [0, -0, NaN], [false, null, ''], [Infinity, -Infinity, true], [null], [{ x: 7, y: 8, z: 9 }], [{ x: 7 }], [[1, 2, 3]], [2n, 0n, -3n], [Symbol('x'), 2, 3], [function Input() {}, 2, 3]];
        for (const [index, args] of inputs.entries()) {
            const result = attempt('new-' + index, () => new type(...args));
            results.push([index, result.threw ? result.error.name : xyz(result.value)]);
            if (!result.threw) check(result.value.constructor === type && result.value instanceof cc.ValueType, 'constructed identity');
        }
        for (const receiver of [null, undefined, {}, Symbol('receiver')]) check(attempt('requires-new-' + typeof receiver, () => type.call(receiver, 1, 2, 3)).error instanceof TypeError, 'requires new');
        class Derived extends type { constructor(...args) { super(...args); trace.push(['derived', new.target === Derived]); } }
        trace.length = 0; const made = call('derived', () => new Derived(2, 3, 4)); check(made instanceof Derived && made.constructor === Derived, 'derived prototype'); results.push(trace.slice(), xyz(made));
        const target = function Target() {};
        for (const prototype of [{ custom: true }, null, 3]) {
            target.prototype = prototype;
            const value = call('reflect-prototype-' + typeof prototype, () => Reflect.construct(type, [1, 2, 3], target));
            check(Object.getPrototypeOf(value) === (prototype && typeof prototype === 'object' ? prototype : Object.prototype), 'Reflect newTarget prototype'); results.push(xyz(value));
        }
        const newTarget = new Proxy(function Target() {}, { get(target, field, receiver) { trace.push('target-' + String(field)); if (field === 'prototype') return {}; return Reflect.get(target, field, receiver); } });
        trace.length = 0; results.push(xyz(call('new-target-getter', () => Reflect.construct(type, [1, 2, 3], newTarget))), trace.slice());
        const parent = Object.getPrototypeOf(type);
        try {
            Object.setPrototypeOf(type, function Parent() {
                trace.push(['parent', arguments.length, new.target === type, new.target === Derived]);
                return Object.defineProperties({}, Object.fromEntries(['x', 'y', 'z'].map(field => [field, { configurable: true, set(value) { trace.push('write-' + field + ':' + encode(value)); } }])));
            });
            const source = Object.defineProperties({}, Object.fromEntries(['x', 'y', 'z'].map((field, index) => [field, { get() { trace.push('read-' + field); return index + 1; } }])));
            for (const [name, action] of [['parent-object', () => new type(source)], ['parent-derived', () => new Derived(source)], ['parent-factory', () => cc.v3(source)], ['parent-clone', () => made.clone()]]) {
                trace.length = 0; call(name, action); results.push([name, trace.slice()]);
            }
            Object.setPrototypeOf(type, function Parent() { trace.push('parent-throws'); throw failure; });
            trace.length = 0; let reads = 0; const input = { get x() { ++reads; return 1; } };
            check(attempt('parent-before-input', () => new type(input)).error === failure && !reads, 'parent error precedes input'); results.push(trace.slice());
            Object.setPrototypeOf(type, () => {});
            check(attempt('nonconstructible-parent', () => new type()).error instanceof TypeError, 'parent must be constructible');
        } finally { Object.setPrototypeOf(type, parent); }
        for (const field of ['x', 'y', 'z']) {
            const input = { x: 1, y: 2, z: 3 }; Object.defineProperty(input, field, { get() { throw failure; } });
            check(attempt('input-throws-' + field, () => new type(input)).error === failure, 'raw input error ' + field);
        }
        const setter = Object.getOwnPropertyDescriptor(type.prototype, 'x'); let writes = 0;
        Object.defineProperty(type.prototype, 'x', { configurable: true, set(value) { ++writes; trace.push('x:' + encode(value)); } });
        try { trace.length = 0; call('inherited-setter', () => new type(4, 5, 6)); check(writes === 1, 'constructor uses inherited setter'); results.push(trace.slice()); }
        finally { if (setter) Object.defineProperty(type.prototype, 'x', setter); else delete type.prototype.x; }
        jsb.garbageCollect(); check(call('after-gc', () => new type(7, 8, 9)).constructor === type, 'constructor after GC');
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shape }), sampleFile); console.log('VEC3_CONSTRUCTOR ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
