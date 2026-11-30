function installColorEqualsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native Color equality'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COLOR_EQUALS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [];
        const mark = jsb.fileUtils.getWritablePath() + 'color-equals-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result;
        };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const method = cc.Color.prototype.equals, failure = Symbol('channel getter');
        same([method.name, method.length], ['equals', 1], 'public signature');
        check(!Object.prototype.hasOwnProperty.call(method, 'prototype'), 'class method is not constructible');
        const descriptor = Object.getOwnPropertyDescriptor(cc.Color.prototype, 'equals');
        same([descriptor.writable, descriptor.enumerable, descriptor.configurable], [true, false, true], 'descriptor');
        const color = new cc.Color(1, 2, 3, 4);
        for (const [index, other] of [undefined, null, false, 0, -0, '', NaN, 0n].entries()) {
            const value = call('falsy-' + index, () => method.call(color, other));
            check(Object.is(value, other), 'falsy return identity'); results.push(['falsy', index]);
        }
        const candidates = [new cc.Color(1, 2, 3, 4), { r: 1, g: 2, b: 3, a: 4 }, { r: '1', g: 2, b: 3, a: 4 },
            { r: 1, g: 2, b: 3 }, true, 2, 'text', 1n, Symbol('value'), Object.create({ r: 1, g: 2, b: 3, a: 4 })];
        for (const [index, other] of candidates.entries()) {
            const value = call('candidate-' + index, () => method.call(color, other));
            check(value === [0, 1, 9].includes(index), 'strict channels ' + index); results.push(value);
        }
        for (let mismatch = 0; mismatch <= 4; ++mismatch) {
            const trace = [], storage = [1, 2, 3, 4], receiver = { get _data() { trace.push('data'); return storage; } }, other = {};
            for (const [index, field] of ['r', 'g', 'b', 'a'].entries()) Object.defineProperty(other, field, { get() { trace.push(field); return index === mismatch ? 99 : index + 1; } });
            const value = call('short-circuit-' + mismatch, () => method.call(receiver, other));
            check(value === (mismatch === 4), 'short-circuit result');
            same(trace, ['data', ...['r', 'g', 'b', 'a'].slice(0, Math.min(mismatch + 1, 4))], 'channel read order'); results.push(trace);
        }
        const trace = [], initial = [1, 2, 3, 4], receiver = { _data: initial };
        const other = { get r() { trace.push('r'); initial[1] = 7; receiver._data = [9, 9, 9, 9]; return 1; }, get g() { trace.push('g'); return 7; }, b: 3, a: 4 };
        check(call('mutating-getter', () => method.call(receiver, other)) === true, 'storage captured; subsequent channel read is live'); results.push(trace);
        let reads = 0;
        const nullStorage = { get _data() { reads++; return null; } };
        check(call('falsy-null-storage', () => method.call(nullStorage, null)) === null && reads === 1, 'read storage without indexing falsy input');
        check(attempt('truthy-null-storage', () => method.call(nullStorage, {})).error instanceof TypeError, 'invalid storage throws');
        for (const receiver of [null, undefined]) check(attempt('invalid-receiver-' + receiver, () => method.call(receiver, null)).error instanceof TypeError, 'strict receiver');
        check(attempt('receiver-throw', () => method.call({ get _data() { throw failure; } }, false)).error === failure, 'receiver error identity');
        for (const [index, field] of ['r', 'g', 'b', 'a'].entries()) {
            const other = { r: 1, g: 2, b: 3, a: 4 }; Object.defineProperty(other, field, { get() { throw failure; } });
            check(attempt('channel-throw-' + index, () => method.call(color, other)).error === failure, 'channel error identity');
        }
        let converted = 0;
        check(call('no-coercion', () => method.call(color, { r: { valueOf() { converted++; return 1; } } })) === false && converted === 0, 'strict equality does not coerce');
        class Derived extends cc.Color {}
        check(call('inherited', () => new Derived(1, 2, 3, 4).equals(color)) === true, 'inherited method');
        const replacement = function () { return failure; };
        cc.Color.prototype.equals = replacement;
        try { check(call('user-override', () => color.equals({})) === failure, 'user replacement observed'); }
        finally { cc.Color.prototype.equals = method; }
        jsb.garbageCollect();
        check(call('after-gc', () => color.equals({ r: 1, g: 2, b: 3, a: 4 })) === true, 'method after GC');
        console.log('COLOR_EQUALS ' + JSON.stringify({ native, restarted, observations, results }));
        director.resume();
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
