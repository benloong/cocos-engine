ccObjectLifecycleCaseNames = () => ['component-query-inheritance', 'component-query-live-view', 'component-query-array-like', 'component-query-borrowed-values'];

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
