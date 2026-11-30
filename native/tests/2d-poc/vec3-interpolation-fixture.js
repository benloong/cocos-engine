function installVec3InterpolationFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec3 interpolation'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC3_INTERPOLATION_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const observations = [], results = [], shapes = [], type = cc.Vec3, failure = Symbol('interpolation callback');
        const mark = jsb.fileUtils.getWritablePath() + 'vec3-interpolation-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const encode = value => typeof value === 'bigint' ? 'bigint:' + value : typeof value === 'symbol' ? 'symbol' : typeof value === 'undefined' ? 'undefined' : Number.isNaN(value) ? 'NaN' : Object.is(value, -0) ? '-0' : value === Infinity ? 'Infinity' : value === -Infinity ? '-Infinity' : typeof value === 'number' ? Math.round(value * 1e10) / 1e10 : value;
        const xyz = value => [value.x, value.y, value.z].map(encode);
        function exercise() {
        const names = ['angle', 'signedAngle', 'slerp', 'transformQuat'];
        for (const name of names) {
            const d = Object.getOwnPropertyDescriptor(type, name); shapes.push([name, d.enumerable, d.configurable, d.writable, d.value.name, d.value.length, Object.prototype.hasOwnProperty.call(d.value, 'prototype')]);
            for (const [index, receiver] of [null, undefined, Symbol('receiver'), 3].entries()) {
                const a = { x: 1, y: 0, z: 0 }, b = { x: 0, y: 1, z: 0 }, out = {};
                const value = call(name + '-receiver-' + index, () => name === 'angle' ? d.value.call(receiver, a, b) : name === 'signedAngle' ? d.value.call(receiver, a, b, { x: 0, y: 0, z: 1 }) : name === 'slerp' ? d.value.call(receiver, out, a, b, 0.5) : d.value.call(receiver, out, a, { x: 0, y: 0, z: 0, w: 1 }));
                results.push([name, 'receiver', index, name === 'angle' || name === 'signedAngle' ? encode(value) : xyz(value)]);
            }
            check(attempt(name + '-not-constructible', () => Reflect.construct(d.value, [])).error instanceof TypeError, 'function must not be constructible ' + name);
        }
        const save = names => Object.fromEntries(names.map(name => [name, Object.getOwnPropertyDescriptor(type, name)]));
        const restore = descriptors => { for (const [name, descriptor] of Object.entries(descriptors)) Object.defineProperty(type, name, descriptor); };
        const inputs = [[{ x: 0, y: -0, z: 0 }, { x: 1, y: 2, z: 3 }], [{ x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }], [{ x: 1, y: 0, z: 0 }, { x: -2, y: 0, z: 0 }], [{ x: 2, y: -3, z: 4 }, { x: -5, y: 6, z: 7 }], [{ x: NaN, y: 1, z: 0 }, { x: 1, y: 2, z: 3 }], [{ x: Infinity, y: 0, z: 1 }, { x: 1, y: 2, z: 3 }], [{ x: '2', y: '3', z: '4' }, { x: 1, y: 2, z: 3 }], [{ x: 0n, y: 0n, z: 0n }, { x: 1n, y: 2n, z: 3n }], [{ x: 2n, y: 3n, z: 4n }, { x: 1n, y: 2n, z: 3n }]];
        for (const [index, [left, right]] of inputs.entries()) for (const name of names) for (const alias of ['none', 'a', 'b']) {
            const a = { ...left }, b = { ...right }, q = { x: b.x, y: b.y, z: b.z, w: 0.75 }, out = alias === 'a' ? a : alias === 'b' ? name === 'transformQuat' ? q : b : {};
            const result = attempt(name + '-input-' + index + '-' + alias, () => name === 'angle' ? type.angle(a, b) : name === 'signedAngle' ? type.signedAngle(a, b, { x: 0, y: 0, z: -1 }) : name === 'slerp' ? type.slerp(out, a, b, 0.25) : type.transformQuat(out, a, q));
            results.push([name, index, alias, result.threw ? result.error.name : name === 'angle' || name === 'signedAngle' ? encode(result.value) : xyz(result.value)]);
            if (!result.threw && (name === 'slerp' || name === 'transformQuat')) check(result.value === out, 'output identity ' + name);
        }
        for (const name of names) for (const kind of ['getters', 'coercions', 'throw']) {
            const trace = []; let sequence = 0;
            const vector = label => Object.defineProperties({}, Object.fromEntries(['x', 'y', 'z', 'w'].map((field, index) => [field, { get() {
                trace.push(label + field); if (kind === 'throw') throw failure;
                return kind === 'coercions' ? { [Symbol.toPrimitive](hint) { trace.push(label + field + ':' + hint); return index + 1; } } : ++sequence;
            } }])));
            const a = vector('a'), b = vector('b'), out = {};
            for (const field of ['x', 'y', 'z']) Object.defineProperty(out, field, { set(value) { trace.push('write-' + field + ':' + encode(value)); } });
            const result = attempt(name + '-' + kind, () => name === 'angle' ? type.angle(a, b) : name === 'signedAngle' ? type.signedAngle(a, b, vector('n')) : name === 'slerp' ? type.slerp(out, a, b, { valueOf() { trace.push('t'); return 0.5; } }) : type.transformQuat(out, a, b));
            results.push([name, kind, result.threw ? result.error === failure ? 'symbol' : result.error.name : name === 'angle' || name === 'signedAngle' ? encode(result.value) : 'out', trace]);
            if (kind === 'throw') check(result.error === failure, 'preserve getter exception ' + name);
        }
        {
            const descriptors = save(['angle', 'cross', 'dot']), trace = [], seen = []; let depth = 0;
            try {
                type.angle = function () { trace.push(['angle', this === type]); return { [Symbol.toPrimitive](hint) { trace.push('negate:' + hint); return 3n; } }; };
                type.cross = function (cache, a, b) { trace.push(['cross', this === type, cache instanceof type, seen.length === 0 || cache === seen[0]]); seen.push(cache); if (!depth++) type.signedAngle(a, b, {}); return cache; };
                type.dot = function () { trace.push(['dot', this === type]); return -1n; };
                check(call('signed-cache-reentry', () => type.signedAngle({}, {}, {})) === -3n, 'signed BigInt negation');
                jsb.garbageCollect(); check(call('signed-cache-gc', () => type.signedAngle({}, {}, {})) === -3n, 'signed cache retained'); results.push(trace);
                type.angle = () => failure; type.dot = () => 0; check(call('signed-positive-return', () => type.signedAngle({}, {}, {})) === failure, 'signed positive result unchanged');
            } finally { restore(descriptors); }
        }
        for (const branch of ['zero', 'same', 'opposite', 'general']) {
            const descriptors = save(['len', 'dot', 'lerp', 'multiplyScalar', 'generateOrthogonal', 'scaleAndAdd', 'normalize', 'transformQuat']), trace = [], caches = [], quaternions = []; let lenCall = 0, depth = 0;
            try {
                const hook = (name, fn) => Object.defineProperty(type, name, { configurable: true, get() { trace.push(name + '-get'); return function (...args) { check(this === type, name + ' receiver'); trace.push(name); return fn(...args); }; } });
                hook('len', () => ({ valueOf() { trace.push('length-value'); return branch === 'zero' ? 0 : ++lenCall % 2 ? 2 : 3; } }));
                hook('dot', () => branch === 'same' ? 100 : branch === 'opposite' ? -100 : 0);
                hook('lerp', () => failure);
                hook('multiplyScalar', (out, input, scale) => { if (!caches.includes(out)) caches.push(out); trace.push(['scale', encode(scale), out instanceof type, input === out]); out.x = scale; out.y = 0; out.z = 0; return out; });
                hook('generateOrthogonal', (out, input) => { if (!caches.includes(out)) caches.push(out); out.x = 0; out.y = 1; out.z = 0; return out; });
                hook('scaleAndAdd', (out, a, b, scale) => { if (!caches.includes(out)) caches.push(out); trace.push(['add', encode(scale), a === out, b === caches[0]]); out.x = scale; return out; });
                hook('normalize', out => out);
                hook('transformQuat', (out, input, q) => { if (!quaternions.includes(q)) quaternions.push(q); trace.push(['quaternion', ...xyz(q), encode(q.w), Object.getPrototypeOf(q) === Object.prototype]); if (!depth++) type.slerp({}, {}, {}, 0.25); return failure; });
                const out = {}, t = { valueOf() { trace.push('t'); return 0.5; } };
                const value = call('slerp-' + branch + '-overrides', () => type.slerp(out, {}, {}, t));
                check(value === (branch === 'zero' || branch === 'same' ? failure : out), 'slerp branch return ' + branch);
                if (branch === 'opposite') check(quaternions.length === 1, 'quaternion cache reused during reentry');
                results.push([branch, trace]);
            } finally { restore(descriptors); }
        }
        const parent = Object.getPrototypeOf(type); Object.setPrototypeOf(type, function Parent() { throw failure; });
        try { results.push(xyz(call('slerp-no-construction', () => type.slerp({}, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5)))); }
        finally { Object.setPrototypeOf(type, parent); }
        // Record collection separately: existing configurations can retain the original closures.
        let weakSigned, weakSlerp, signed = type.signedAngle, slerp = type.slerp;
        {
            const descriptors = save(['cross', 'generateOrthogonal']);
            try {
                type.cross = cache => { weakSigned = new WeakRef(cache); return cache; };
                type.generateOrthogonal = cache => { weakSlerp = new WeakRef(cache); return { x: 0, y: 1, z: 0 }; };
                call('cache-weak-capture', () => { signed({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }); slerp({}, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5); });
            } finally { restore(descriptors); }
        }
        driver.action = null; driver.result = null;
        return { weakSigned, weakSlerp, signed, slerp };
        }
        const retained = exercise();
        await new Promise(resolve => setTimeout(resolve, 1)); jsb.garbageCollect();
        check(retained.weakSigned.deref() && retained.weakSlerp.deref(), 'retained functions retain caches');
        delete type.signedAngle; delete type.slerp; retained.slerp = null;
        for (let index = 0; index < 8; ++index) { await new Promise(resolve => setTimeout(resolve, 1)); jsb.garbageCollect(); }
        check(retained.weakSigned.deref(), 'independently retained signedAngle keeps its cache');
        const independentSlerp = !!retained.weakSlerp.deref(); retained.signed = null;
        for (let index = 0; index < 8; ++index) { await new Promise(resolve => setTimeout(resolve, 1)); jsb.garbageCollect(); }
        results.push(['cache-lifetime', independentSlerp, !!retained.weakSigned.deref(), !!retained.weakSlerp.deref()]);
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes }), sampleFile); console.log('VEC3_INTERPOLATION ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
