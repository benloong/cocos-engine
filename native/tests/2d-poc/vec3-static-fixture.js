function installVec3StaticFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec3 static operations'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC3_STATIC_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const same = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const observations = [], results = [], shapes = [], trace = [], type = cc.Vec3, failure = Symbol('static callback');
        const mark = jsb.fileUtils.getWritablePath() + 'vec3-static-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const encode = value => typeof value === 'bigint' ? 'bigint:' + value : typeof value === 'symbol' ? 'symbol' : typeof value === 'undefined' ? 'undefined' : Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : value === Infinity ? 'Infinity' : value === -Infinity ? '-Infinity' : value;
        const xyz = value => [value.x, value.y, value.z].map(encode);
        const names = ['set', 'copy', 'add', 'subtract', 'multiply', 'divide', 'multiplyScalar', 'scaleAndAdd', 'lerp', 'normalize', 'dot', 'cross', 'len', 'lengthSqr', 'project', 'projectOnPlane', 'generateOrthogonal'];
        const scalar = name => ['dot', 'len', 'lengthSqr'].includes(name);
        function args(name, out, a, b, scale) {
            if (name === 'set') return [out, a.x, a.y, a.z];
            if (name === 'dot') return [a, b];
            if (name === 'len' || name === 'lengthSqr') return [a];
            if (['copy', 'normalize', 'generateOrthogonal'].includes(name)) return [out, a];
            if (name === 'multiplyScalar') return [out, a, scale];
            return [out, a, b, scale];
        }
        for (const name of names) {
            const d = Object.getOwnPropertyDescriptor(type, name); shapes.push([name, d.enumerable, d.configurable, d.writable, d.value.name, d.value.length, Object.prototype.hasOwnProperty.call(d.value, 'prototype')]);
            for (const alias of ['none', 'a', 'b']) {
                const a = { x: 2, y: -3, z: 4 }, b = { x: -5, y: 6, z: 7 }, out = alias === 'a' ? a : alias === 'b' ? b : { x: 11, y: 12, z: 13 };
                const value = call(name + '-alias-' + alias, () => type[name](...args(name, out, a, b, 0.25)));
                if (!scalar(name)) check(value === out, 'output identity ' + name);
                results.push([name, alias, scalar(name) ? encode(value) : xyz(out)]);
            }
            trace.length = 0; let sequence = 0;
            const vector = label => Object.fromEntries(['x', 'y', 'z'].map((field, index) => [field, { [Symbol.toPrimitive](hint) { trace.push(label + field + ':' + hint); return index + 1; } }]));
            const a = vector('a'), b = vector('b'), out = {};
            for (const field of ['x', 'y', 'z']) Object.defineProperty(out, field, { set(value) { trace.push('write-' + field + ':' + encode(value)); } });
            const outcome = attempt(name + '-coercion', () => type[name](...args(name, out, a, b, { valueOf() { trace.push('scale'); return 0.5; } })));
            results.push([name, outcome.threw ? outcome.error === failure ? 'symbol' : outcome.error.name : scalar(name) ? encode(outcome.value) : 'out', trace.slice()]);
            trace.length = 0;
            const getters = label => Object.defineProperties({}, Object.fromEntries(['x', 'y', 'z'].map(field => [field, { get() { trace.push(label + field); return ++sequence; } }])));
            const aGet = getters('a'), bGet = getters('b'), output = {};
            for (const field of ['x', 'y', 'z']) Object.defineProperty(output, field, { set(value) { trace.push('write-' + field + ':' + encode(value)); } });
            const got = attempt(name + '-getter-order', () => type[name](...args(name, output, aGet, bGet, 0.25)));
            results.push([name, got.threw ? got.error.name : scalar(name) ? encode(got.value) : 'out', trace.slice()]);
        }
        const vectors = [{ x: 0, y: -0, z: 0 }, { x: NaN, y: 1, z: 2 }, { x: Infinity, y: 1, z: 0 }, { x: '2', y: '3', z: '4' }, { x: 0n, y: 0n, z: 0n }, { x: 2n, y: 3n, z: 4n }];
        for (const [index, a] of vectors.entries()) for (const name of names) {
            const out = {}, b = { x: 1, y: 2, z: 3 }, value = attempt(name + '-special-' + index, () => type[name](...args(name, out, a, b, 2)));
            results.push([name, index, value.threw ? value.error.name : scalar(name) ? encode(value.value) : xyz(out)]);
        }
        for (const name of names.filter(name => name !== 'set')) {
            const a = { get x() { throw failure; }, y: 2, z: 3 };
            const result = attempt(name + '-throw', () => type[name](...args(name, {}, a, { x: 1, y: 2, z: 3 }, 2)));
            check(result.error === failure, 'raw getter exception ' + name);
        }
        const save = names => Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(type, name)]));
        const restore = descriptors => { for (const [name, descriptor] of Object.entries(descriptors)) Object.defineProperty(type, name, descriptor); };
        const descriptors = save(['lengthSqr', 'dot', 'multiplyScalar', 'project', 'subtract', 'set', 'normalize']);
        try {
            trace.length = 0; let conversions = 0; const out = {}, a = {}, b = {};
            type.lengthSqr = function () { trace.push(['lengthSqr', this === type]); return { valueOf() { trace.push('length-value'); return ++conversions === 1 ? 1 : 4; } }; };
            Object.defineProperty(type, 'multiplyScalar', { configurable: true, get() { trace.push('multiply-get'); return function (...args) { trace.push(['multiply', this === type, args[0] === out, args[1] === b, args[2]]); return failure; }; } });
            type.dot = function () { trace.push(['dot', this === type]); return 8; };
            check(call('project-static-order', () => type.project(out, a, b)) === failure, 'project forwards override result'); results.push(trace.slice());
        } finally { restore(descriptors); }
        try {
            trace.length = 0; const out = {}, a = {}, n = {};
            Object.defineProperty(type, 'subtract', { configurable: true, get() { trace.push('subtract-get'); return function (...args) { trace.push(['subtract', this === type, args[0] === out, args[1] === a, args[2] === out]); return failure; }; } });
            type.project = function (...args) { trace.push(['project', this === type, args[0] === out, args[1] === a, args[2] === n]); return out; };
            check(call('plane-static-order', () => type.projectOnPlane(out, a, n)) === failure, 'outer method captured before nested call'); results.push(trace.slice());
        } finally { restore(descriptors); }
        try {
            trace.length = 0; let conversions = 0; const out = {}, n = { x: { [Symbol.toPrimitive](hint) { trace.push('x:' + hint); return ++conversions === 1 ? 1 : 2n; } }, y: 0, z: 3 };
            Object.defineProperty(type, 'set', { configurable: true, get() { trace.push('set-get'); return function (...args) { trace.push(['set', this === type, ...args.slice(1).map(encode)]); return null; }; } });
            Object.defineProperty(type, 'normalize', { configurable: true, get() { trace.push('normalize-get'); return function (...args) { trace.push(['normalize', this === type, args[0] === out, args[1] === out]); return failure; }; } });
            check(call('orthogonal-static-order', () => type.generateOrthogonal(out, n)) === failure, 'unary negation preserves BigInt from second coercion'); results.push(trace.slice());
        } finally { restore(descriptors); }
        const parent = Object.getPrototypeOf(type); Object.setPrototypeOf(type, function Parent() { throw failure; });
        try { same(xyz(call('orthogonal-no-construction', () => type.generateOrthogonal({}, { x: 0, y: 0, z: 0 }))), [0, 0, 0], 'no vector allocation in projection helpers'); }
        finally { Object.setPrototypeOf(type, parent); }
        jsb.garbageCollect(); same(xyz(call('after-gc', () => type.project({}, { x: 3, y: 4, z: 5 }, { x: 1, y: 0, z: 0 }))), [3, 0, 0], 'projection after GC');
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes }), sampleFile); console.log('VEC3_STATIC ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
