ccObjectLifecycleCaseNames = () => ['legacy-component-query'];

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
