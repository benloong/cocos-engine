ccObjectLifecycleCaseNames = () => ['legacy-component-query', 'legacy-component-subtree', 'legacy-component-public'];

runCCObjectLifecycleCase = function (cc, name) {
    const Node = cc.Node;
    const marker = Symbol('query element');
    const failure = Symbol('query failure');
    const wide = (1n << 170n) + 13n;
    const states = {};
    const trace = [];
    const attempt = (action) => {
        try { action(); return 'returned'; }
        catch (error) { return error === failure ? 'original' : String(error.message || error); }
    };
    if (name === 'legacy-component-public') {
        class Selector extends cc.Component {}
        cc._decorator.ccclass('R3LegacyQuerySelector')(Selector);
        const receiver = {};
        for (const key of ['children', '_children']) Object.defineProperty(receiver, key, { get() { trace.push(key); return wide; } });
        for (const [method, own, deep] of [
            ['getComponent', '_findComponent', null], ['getComponentInChildren', null, '_findChildComponent'],
            ['getComponents', '_findComponents', null], ['getComponentsInChildren', '_findComponents', '_findChildComponents'],
        ]) {
            const query = Node.prototype[method];
            const many = method.startsWith('getComponents');
            const descriptors = new Map();
            let resultArray;
            let fail = false;
            for (const [key, child] of [[own, false], [deep, true]]) {
                if (!key) continue;
                descriptors.set(key, Object.getOwnPropertyDescriptor(Node, key));
                Object.defineProperty(Node, key, { configurable: true, get() {
                    trace.push(key);
                    if (fail) throw failure;
                    return function (input, type, output) {
                        const observed = child ? input === wide : input === receiver || input === marker;
                        trace.push([this === Node, observed, type === Selector ? 'class' : type === marker ? 'symbol' : 'other', arguments.length]);
                        if (many) {
                            if (!child || !own) resultArray = output;
                            output.push(child ? wide : marker);
                        }
                        return child ? wide : marker;
                    };
                } });
            }
            try {
                const borrowed = own && !deep ? marker : receiver;
                const value = Reflect.apply(query, borrowed, ['R3LegacyQuerySelector', 'extra']);
                states[method] = many ? value === resultArray && value[0] === marker && (!deep || value[1] === wide) : value === (deep ? wide : marker);
                const raw = Reflect.apply(query, borrowed, [marker]);
                states[method + 'Symbol'] = many ? raw === resultArray : raw === (deep ? wide : marker);
                const misses = ['', 'R3LegacyQuerySelector\0suffix', 0n, undefined].map(type => Reflect.apply(query, borrowed, [type]));
                states[method + 'Misses'] = misses.every(miss => many ? Array.isArray(miss) && miss.length === 0 : miss === null);
                fail = true;
                states[method + 'Error'] = attempt(() => Reflect.apply(query, borrowed, [marker]));
            } finally {
                for (const [key, descriptor] of descriptors) Object.defineProperty(Node, key, descriptor);
            }
        }
        return { case: name, status: 'observed', states, trace };
    }
    if (name === 'legacy-component-subtree') {
        const child = {};
        const descendants = { get length() { trace.push('descendant length'); return 1n; } };
        for (const key of ['children', '_children']) Object.defineProperty(child, key, { get() { trace.push(key); return descendants; } });
        const roots = { get length() { trace.push('root length'); return 1n; }, get 0() { trace.push('root index'); return child; } };
        for (const many of [false, true]) {
            const ownName = many ? '_findComponents' : '_findComponent';
            const deepName = many ? '_findChildComponents' : '_findChildComponent';
            const own = Object.getOwnPropertyDescriptor(Node, ownName);
            const deep = Object.getOwnPropertyDescriptor(Node, deepName);
            const output = [];
            let fail = false;
            let selector = marker;
            let forwarded = [];
            try {
                Object.defineProperty(Node, ownName, { configurable: true, get() {
                    trace.push('own getter');
                    return function (input, type, target) {
                        forwarded.push(type === selector);
                        trace.push(['own', this === Node, input === child, type === selector, many ? target === output : arguments.length === 2]);
                        if (many) target.push(wide);
                        return 0n;
                    };
                } });
                Object.defineProperty(Node, deepName, { configurable: true, get() {
                    trace.push('deep getter');
                    if (fail) throw failure;
                    return function (input, type, target) {
                        forwarded.push(type === selector);
                        trace.push(['deep', this === Node, input === descendants, type === selector, many ? target === output : arguments.length === 2]);
                        if (many) target.push(marker);
                        return wide;
                    };
                } });
                const args = many ? [roots, marker, output] : [roots, marker];
                const result = Reflect.apply(deep.value, Node, args);
                states[deepName] = many ? result === undefined && output[0] === wide && output[1] === marker : result === wide;
                states[deepName + 'SymbolForwarded'] = forwarded.length === 2 && forwarded.every(Boolean);
                selector = wide;
                forwarded = [];
                Reflect.apply(deep.value, Node, many ? [roots, wide, output] : [roots, wide]);
                states[deepName + 'BigIntForwarded'] = forwarded.length === 2 && forwarded.every(Boolean);
                selector = marker;
                fail = true;
                states[deepName + 'Error'] = attempt(() => Reflect.apply(deep.value, Node, args));
                Object.defineProperty(Node, ownName, { configurable: true, value: undefined });
                states[deepName + 'NonCallable'] = attempt(() => Reflect.apply(deep.value, Node, args));
            } finally {
                Object.defineProperty(Node, ownName, own);
                Object.defineProperty(Node, deepName, deep);
            }
        }
        return { case: name, status: 'observed', states, trace };
    }
    const type = { [Symbol.hasInstance](value) {
        trace.push(value === wide ? 'wide' : value === marker ? 'symbol' : 'instance');
        return value === marker || value === wide;
    } };
    states.symbol = Node._findComponent({ _components: [marker] }, type) === marker;
    states.wide = Node._findComponent({ _components: [wide] }, type) === wide;
    const values = [];
    const output = { get push() {
        trace.push('get push');
        return function (value) {
            trace.push(this === output && arguments.length === 1 ? 'push' : 'invalid receiver');
            values.push(value);
        };
    } };
    Node._findComponents({ _components: [marker, wide] }, type, output);
    states.rawPush = values[0] === marker && values[1] === wide;
    const Exact = function () {};
    Exact._sealed = true;
    const destroyed = { constructor: Exact, _objFlags: 1 };
    const valid = { constructor: Exact, _objFlags: 0 };
    states.exact = Node._findComponent({ _components: [destroyed, valid] }, Exact) === valid ? 'valid' : 'destroyed';
    const arrayLike = { get length() { trace.push('length'); return 1; }, get 0() { trace.push('index'); return valid; } };
    states.arrayLike = Node._findComponent({ _components: arrayLike }, Exact) === valid;
    states.lengthError = attempt(() => Node._findComponent({ _components: { get length() { throw failure; } } }, Exact));
    states.flagError = attempt(() => Node._findComponent({ _components: [{ constructor: Exact, get _objFlags() { throw failure; } }] }, Exact));
    states.pushError = attempt(() => Node._findComponents({ _components: [valid] }, Exact, { get push() { throw failure; } }));
    states.bigintLength = attempt(() => Node._findComponent({ _components: { length: 1n, 0: valid } }, Exact));
    return { case: name, status: 'observed', states, trace };
};
