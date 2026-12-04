(() => {
    const { Node } = jsb;
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const names = ['_installDestruction', '_createUIComponent', '_createSpriteComponent'];
    const surface = names.map(name => {
        const descriptor = Object.getOwnPropertyDescriptor(Node, name);
        const method = descriptor.value;
        return [name, method.name, method.length, Object.getOwnPropertyNames(method).sort(),
            method.prototype?.constructor === method, descriptor.enumerable, descriptor.writable, descriptor.configurable];
    });
    const token = Symbol('deferred destruction retry');
    const entries = [];
    let failing = true;
    Node._installDestruction((receiver, stage) => {
        entries.push([receiver.name, stage]);
        if (failing) throw token;
    }, true);
    const rejected = () => { throw Error('A rejected installer replaced the callback'); };
    for (const args of [[], [null], [rejected, 1], [rejected, true, 0], [rejected, false, 0, 0]]) {
        Node._installDestruction(...args);
    }
    Node._requestDestruction({ name: 'first' }, false);
    Node._requestDestruction({ name: 'second' }, false);
    let thrown;
    try { Node._requestDestruction(); } catch (error) { thrown = error; }
    check(thrown === token && entries.length === 1, 'queue fails with the original exception');
    failing = false;
    Node._requestDestruction();
    check(JSON.stringify(entries) === '[["first","immediate"],["first","immediate"],["second","immediate"]]', 'queue retries in original order');

    const ui = Node._createUIComponent('UITransform');
    const sprite = Node._createSpriteComponent();
    const extra = Node._createSpriteComponent(Symbol('ignored'), 0n, null, {});
    check(ui instanceof n2d.UITransform && ui.getNode() == null, 'native UI factory class and owner');
    check(sprite instanceof n2d.Sprite && extra instanceof n2d.Sprite && sprite !== extra && sprite.getNode() == null, 'native Sprite factory identity');
    console.log('COMPONENT_DESTRUCTION_INSTALL_OK ' + JSON.stringify({ surface, entries }));
})();
