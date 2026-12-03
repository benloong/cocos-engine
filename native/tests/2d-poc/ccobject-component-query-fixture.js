ccObjectLifecycleCaseNames = () => [
    'component-query-inheritance', 'component-query-live-view', 'component-query-array-like', 'component-query-borrowed-values',
    'component-query-builtin', 'component-query-builtin-matcher', 'component-query-edited-prototype',
    'component-query-opaque-matcher', 'component-query-string-view', 'component-query-child-dispatch', 'component-query-public-lists',
    'component-query-public-first', 'component-query-registration-order',
];

runCCObjectLifecycleCase = function (cc, name) {
    const { Node, Component } = cc;
    class Base extends Component {}
    class Leaf extends Base {}
    cc._decorator.ccclass('R3QueryBase')(Base);
    cc._decorator.ccclass('R3QueryLeaf')(Leaf);
    const root = new Node('root');
    const child = new Node('child');
    const grandchild = new Node('grandchild');
    const sibling = new Node('sibling');
    root.addChild(child);
    child.addChild(grandchild);
    root.addChild(sibling);
    const component = (node, type, label) => {
        const value = node.addComponent(type);
        value.label = label;
        return value;
    };
    const first = component(root, Leaf, 'first');
    const second = component(root, Base, 'second');
    const below = component(child, Leaf, 'child');
    component(grandchild, Base, 'grandchild');
    component(sibling, Leaf, 'sibling');
    const labels = values => values.map(value => value.label);

    if (name === 'component-query-public-first') {
        const type = Symbol('selector');
        const wide = 1n << 192n;
        const values = [undefined, null, 0, '', type, wide];
        const trace = [];
        const fake = { get _children() { trace.push('children'); return wide; } };
        const states = {};
        for (const childQuery of [false, true]) {
            const key = childQuery ? '_findChildComponent' : '_findComponent';
            const method = Node.prototype[childQuery ? 'getComponentInChildren' : 'getComponent'];
            const original = Object.getOwnPropertyDescriptor(Node, key);
            let next;
            try {
                Object.defineProperty(Node, key, { configurable: true, get() {
                    trace.push('method');
                    return function (input, selector) {
                        trace.push([this === Node, input === (childQuery ? wide : fake), selector === type, arguments.length]);
                        return next;
                    };
                } });
                states[key] = values.every(value => {
                    next = value;
                    return Reflect.apply(method, fake, [type, 'unused']) === value;
                });
                states[key + 'Missing'] = Reflect.apply(method, fake, ['R3QueryLeaf\0suffix']) === null;
            } finally { Object.defineProperty(Node, key, original); }
        }
        return { case: name, status: 'observed', trace, states };
    }

    if (name === 'component-query-public-lists') {
        const token = Symbol('type or child view');
        const wide = 1n << 192n;
        const trace = [];
        const fake = { get _children() { trace.push('children'); return token; } };
        const own = Object.getOwnPropertyDescriptor(Node, '_findComponents');
        const childMethod = Object.getOwnPropertyDescriptor(Node, '_findChildComponents');
        let previous;
        let fail = false;
        try {
            Object.defineProperty(Node, '_findComponents', { configurable: true, get() {
                trace.push('own method');
                return function (node, type, out) {
                    trace.push([this === Node, node === fake, type === token ? 'symbol' : type === wide ? 'wide' : type === Leaf, arguments.length]);
                    previous = out;
                    out.push(first);
                    return token;
                };
            } });
            Object.defineProperty(Node, '_findChildComponents', { configurable: true, get() {
                trace.push('child method');
                if (fail) throw token;
                return function (view, type, out) {
                    trace.push([this === Node, view === token, type === wide, out === previous, arguments.length]);
                    out.push(second);
                };
            } });
            const call = (children, ...args) => Reflect.apply(Node.prototype[children ? 'getComponentsInChildren' : 'getComponents'], fake, args);
            const empty = [[], [0n], [''], [null], ['R3QueryLeaf\0suffix']].every(args => call(true, ...args).length === 0);
            const named = call(false, 'R3QueryLeaf');
            const symbols = call(false, token, 'unused');
            fail = true;
            let original = false;
            try { call(true, wide); } catch (error) { original = error === token; }
            fail = false;
            const combined = call(true, wide);
            return { case: name, status: 'observed', trace, states: {
                empty, named: named[0] === first, symbols: symbols[0] === first,
                original, combined: combined === previous && combined[0] === first && combined[1] === second,
            } };
        } finally {
            Object.defineProperty(Node, '_findComponents', own);
            Object.defineProperty(Node, '_findChildComponents', childMethod);
        }
    }

    if (name === 'component-query-child-dispatch') {
        const trace = [];
        const token = Symbol('second child view');
        const wide = (1n << 197n) + 13n;
        const states = {};
        for (const many of [false, true]) {
            const key = many ? '_findChildComponents' : '_findChildComponent';
            const original = Object.getOwnPropertyDescriptor(Node, key);
            const output = [];
            let reads = 0;
            const visit = { _components: [],
                get _children() { trace.push('children'); return ++reads === 1 ? { length: 1 } : token; },
            };
            Object.defineProperty(Node, key, { configurable: true, get() {
                trace.push('callee');
                return function (view, type, list) {
                    trace.push([view === token, this === Node, type === Base, arguments.length]);
                    if (many) list.push(wide);
                    return wide;
                };
            } });
            try {
                const result = Reflect.apply(original.value, Node, many ? [[visit], Base, output] : [[visit], Base]);
                states[many ? 'multiple' : 'first'] = many ? result === undefined && output[0] === wide : result === wide;
            } finally { Object.defineProperty(Node, key, original); }
        }
        const call = Node._findChildComponent;
        const children = [ { _components: [], get _children() { children.push(child); return []; } } ];
        states.grew = call(children, Base) === below;
        const throwing = { _components: [], get _children() { throw token; } };
        try { call([throwing], Base); } catch (error) { states.thrown = error === token; }
        states.retry = call([child], Base) === below;
        return { case: name, status: 'observed', trace, states };
    }

    if (name === 'component-query-opaque-matcher') {
        const wide = (1n << 193n) + 1n;
        const source = { _components: [Symbol('skip'), wide] };
        const trace = [];
        const type = {
            get [Symbol.hasInstance]() {
                trace.push('get');
                return function (value) {
                    trace.push([this === type, arguments.length, typeof value]);
                    return value === wide ? Symbol('truthy') : 0n;
                };
            },
        };
        const single = Node.prototype.getComponent.call(source, type);
        const multiple = Node.prototype.getComponents.call(source, type);
        Object.defineProperty(type, Symbol.hasInstance, { value: Symbol('invalid') });
        let invalid = false;
        try { Node.prototype.getComponents.call(source, type); } catch (error) { invalid = error instanceof TypeError; }
        return { case: name, status: 'observed', trace, states: {
            single: single === wide, multiple: multiple.length === 1 && multiple[0] === wide, invalid,
        } };
    }

    if (name === 'component-query-string-view') {
        const source = { _components: 'ab' };
        const type = { [Symbol.hasInstance]: value => value === 'b' };
        return { case: name, status: 'observed', states: {
            single: Node.prototype.getComponent.call(source, type),
            multiple: Node.prototype.getComponents.call(source, type),
        } };
    }

    if (name.startsWith('component-query-builtin') || name === 'component-query-edited-prototype') {
        const sprite = component(root, cc.Sprite, 'sprite');
        if (name === 'component-query-builtin') {
            return { case: name, status: 'observed', states: {
                first: root.getComponent(cc.Sprite) === sprite,
                named: root.getComponent('cc.Sprite') === sprite,
                base: root.getComponent(cc.UIRenderer) === sprite,
                all: labels(root.getComponents(cc.Sprite)),
            } };
        }
        if (name === 'component-query-edited-prototype') {
            const proto = Object.getPrototypeOf(first);
            Object.setPrototypeOf(first, cc.Sprite.prototype);
            try {
                return { case: name, status: 'observed', states: {
                    first: root.getComponent(cc.Sprite) === first,
                    all: root.getComponents(cc.Sprite).map(value => value === first ? 'script' : 'sprite'),
                } };
            } finally { Object.setPrototypeOf(first, proto); }
        }
        const original = Object.getOwnPropertyDescriptor(cc.Sprite, Symbol.hasInstance);
        const trace = [];
        const error = Symbol('native constructor matcher');
        Object.defineProperty(cc.Sprite, Symbol.hasInstance, {
            configurable: true,
            get() {
                trace.push('get');
                return function (value) {
                    trace.push([this === cc.Sprite, arguments.length, value === first ? 'first' : 'other']);
                    if (value !== first) throw error;
                    return Symbol('truthy result');
                };
            },
        });
        try {
            const matched = root.getComponent(cc.Sprite) === first;
            let caught = false;
            try { root.getComponents(cc.Sprite); } catch (thrown) { caught = thrown === error; }
            return { case: name, status: 'observed', trace, states: { matched, caught } };
        } finally {
            if (original) Object.defineProperty(cc.Sprite, Symbol.hasInstance, original);
            else delete cc.Sprite[Symbol.hasInstance];
        }
    }

    if (name === 'component-query-registration-order') {
        class Registered extends Component {}
        cc._decorator.ccclass('R3QueryRegistered')(Registered);
        class Unregistered extends Registered {}
        const base = root.addComponent(Registered);
        const derived = root.addComponent(Unregistered);
        const derivedOnly = child.addComponent(Unregistered);
        const before = root.getComponents(Registered);
        const sealedQuery = before.length === 1 && before[0] === base
            && child.getComponent(Registered) === null && derived instanceof Registered;
        cc._decorator.ccclass('R3QueryDerived')(Unregistered);
        const after = root.getComponents(Registered);
        return { case: name, status: 'observed', states: {
            sealedQuery,
            registeredOrder: after.length === 2 && after[0] === base && after[1] === derived,
            inheritsAfterRegistration: child.getComponent(Registered) === derivedOnly,
        } };
    }

    if (name === 'component-query-inheritance') {
        return { case: name, status: 'observed', states: {
            first: root.getComponent(Base) === first,
            named: root.getComponent('R3QueryLeaf') === first,
            slots: labels(root.getComponents(Base)),
            firstChild: root.getComponentInChildren(Base) === below,
            subtree: labels(root.getComponentsInChildren('R3QueryBase')),
            missing: root.getComponent('R3QueryMissing') === null && root.getComponents('R3QueryMissing').length === 0,
            leafChildren: sibling.getComponentInChildren(Base) === null,
        } };
    }

    if (name === 'component-query-borrowed-values') {
        const token = Symbol('borrowed slot');
        const wide = (1n << 211n) + 19n;
        const source = { _components: [token, wide] };
        const trace = [];
        const type = { [Symbol.hasInstance](item) {
            trace.push(item === token ? 'symbol' : item === wide ? 'bigint' : 'changed');
            return item === wide;
        } };
        const one = Reflect.apply(Node.prototype.getComponent, source, [type]);
        const all = Reflect.apply(Node.prototype.getComponents, source, [type]);
        return { case: name, status: 'observed', trace, states: { single: one === wide, many: all.length === 1 && all[0] === wide } };
    }

    if (name === 'component-query-array-like') {
        const trace = [];
        const entries = [first];
        const view = new Proxy(entries, {
            get(array, key, receiver) {
                trace.push(String(key));
                if (key === '0') array.push(second);
                return Reflect.get(array, key, receiver);
            },
        });
        const previous = Object.getOwnPropertyDescriptor(root, '_components');
        Object.defineProperty(root, '_components', { configurable: true, value: view });
        try {
            const slots = labels(root.getComponents(Base));
            return { case: name, status: 'observed', trace, states: { slots } };
        } finally {
            if (previous) Object.defineProperty(root, '_components', previous);
            else delete root._components;
        }
    }

    // JS class matching can reenter the same Node or throw an arbitrary value.
    const trace = [];
    const sentinel = Symbol('query failed');
    class Match extends Component {
        static [Symbol.hasInstance](value) {
            trace.push(value.label);
            if (value === first && root.getComponent(Leaf) !== first) throw Error('lost receiver');
            if (value === second) throw sentinel;
            return false;
        }
    }
    let original = false;
    try { root.getComponents(Match); } catch (error) { original = error === sentinel; }
    return { case: name, status: 'observed', trace, states: {
        original, recovered: root.getComponent(Base) === first, slots: labels(root.getComponents(Base)),
    } };
};
