function installColorConstructorFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native Color constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COLOR_CONSTRUCTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const mark = jsb.fileUtils.getWritablePath() + 'color-constructor-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result;
        };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const rgba = value => [value.r, value.g, value.b, value.a];
        check(new cc.Color().constructor === cc.Color && cc.Color.prototype.constructor === cc.Color, 'constructor identity');
        check(cc.js.getClassByName('cc.Color') === cc.Color && cc.js.getClassById('cc.Color') === cc.Color, 'class registries');
        const matrices = [[], [7], [7, 8], [7, 8, 9], [7, 8, 9, 10], [undefined, undefined, undefined, 23],
            [-2, 256, 2.5, 3.5], [{ r: 3, g: 5, b: 8, a: 13 }], [{ _data: new Uint8ClampedArray([1, 2, 3, 4]) }],
            ['#abc'], ['#abcd'], ['a1b2c3'], ['A1B2C3D4'], ['invalid'], [''], [null], [null, 1], [1n, 2]];
        for (let i = 0; i < matrices.length; ++i) {
            const value = attempt('construct-' + i, () => new cc.Color(...matrices[i]));
            const factory = attempt('factory-' + i, () => cc.color(...matrices[i]));
            const outcome = item => item.threw ? { error: item.error.name } : rgba(item.value);
            equal(outcome(value), outcome(factory), 'factory overload ' + i); results.push(outcome(value));
            if (!value.threw) check(value.value instanceof cc.Color && value.value instanceof cc.ValueType, 'prototype chain');
        }
        const hexInputs = [0x112233, 0x11223344, -1, 1.5, NaN, Infinity, null, undefined, '#123', '#1234', '11223344', 'no', 1n];
        for (let i = 0; i < hexInputs.length; ++i) {
            const value = new cc.Color(), outcome = attempt('hex-' + i, () => value.fromHEX(hexInputs[i]));
            results.push(outcome.threw ? { error: outcome.error.name } : rgba(outcome.value));
        }
        const originalSet = cc.Color.prototype.set, originalHEX = cc.Color.prototype.fromHEX, failure = Symbol('color callback');
        class Derived extends cc.Color {
            set() { trace.push(['set', arguments.length]); return originalSet.apply(this, arguments); }
        }
        const derived = call('derived', () => new Derived(9, 8, 7, 6, 5));
        check(derived instanceof Derived && derived.constructor === Derived, 'derived newTarget');
        equal(rgba(derived), [9, 8, 7, 6], 'derived arguments'); equal(trace, [['set', 4]], 'set call arity');
        cc.Color.prototype.set = function () { throw failure; };
        try { check(attempt('set-throw', () => new cc.Color()).error === failure, 'set raw exception'); }
        finally { cc.Color.prototype.set = originalSet; }
        cc.Color.prototype.fromHEX = function () { throw failure; };
        try { check(attempt('hex-throw', () => new cc.Color('#fff')).error === failure, 'HEX raw exception'); }
        finally { cc.Color.prototype.fromHEX = originalHEX; }
        const parent = Object.getPrototypeOf(cc.Color);
        function TemporaryBase() { trace.push(['parent', arguments.length, new.target === cc.Color]); }
        Object.setPrototypeOf(cc.Color, TemporaryBase);
        try { equal(rgba(call('temporary-parent', () => new cc.Color(1, 2, 3))), [1, 2, 3, 255], 'temporary parent'); }
        finally { Object.setPrototypeOf(cc.Color, parent); }
        function FrozenBase() { return Object.freeze({}); }
        Object.setPrototypeOf(cc.Color, FrozenBase);
        try { check(attempt('frozen-parent', () => new cc.Color()).error instanceof TypeError, 'strict field write'); }
        finally { Object.setPrototypeOf(cc.Color, parent); }
        check(attempt('without-new', () => cc.Color(1, 2, 3)).error instanceof TypeError, 'class call rejected');
        equal(rgba(call('factory-new', () => new cc.color(4, 5, 6))), [4, 5, 6, 255], 'constructible factory');
        let conversions = 0;
        const input = { valueOf() { conversions++; return 0x11223344; } }, value = new cc.Color();
        call('hex-object', () => value.fromHEX(input)); equal(rgba(value), [17, 34, 51, 68], 'numeric object HEX'); check(conversions === 5, 'HEX coercion count');
        results.push({ conversions, trace });
        let reads = 0;
        const source = { get _data() { reads++; return new Uint8ClampedArray(reads === 1 ? [1, 2, 3, 4] : [5, 6, 7, 8]); } };
        equal(rgba(call('object-data-getter', () => new cc.Color(source))), [5, 6, 7, 8], 'repeated data getter');
        check(reads === 2, 'data getter count'); results.push({ reads });
        const originalNumber = globalThis.Number, originalSubstring = String.prototype.substring;
        try {
            globalThis.Number = function (input) { trace.push(['Number', input]); return originalNumber(input); };
            equal(rgba(call('number-override', () => new cc.Color('#123'))), [17, 34, 51, 255], 'Number override');
        } finally { globalThis.Number = originalNumber; }
        try {
            String.prototype.substring = function () { return { length: 3, 0: 1, 1: 2, 2: 3 }; };
            const result = call('substring-override', () => new cc.Color('#abc')); results.push(rgba(result));
        } finally { String.prototype.substring = originalSubstring; }
        results.push({ dynamicTrace: trace.slice() });
        const retained = call('clone', () => new cc.Color(1, 2, 3, 4).clone());
        jsb.garbageCollect(); equal(rgba(retained), [1, 2, 3, 4], 'clone after GC'); check(retained.constructor === cc.Color, 'clone constructor');
        console.log('COLOR_CONSTRUCTOR ' + JSON.stringify({ native, restarted, observations, results }));
        director.resume();
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
