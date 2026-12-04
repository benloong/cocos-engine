ccObjectLifecycleCaseNames = () => ['builtin-se-wrappers'];

installCCObjectLifecycleBaseline = function (cc, name, deliver) {
    const loadScene = cc.director.loadScene;
    cc.director.loadScene = function (_name, launched, unloaded) {
        cc.director.loadScene = loadScene;
        cc.director.runSceneImmediate(new cc.Scene('Native wrapper GC'), unloaded, launched);
        setTimeout(async () => {
            try {
                const states = {};
                const check = (label, value) => {
                    if (value !== true) throw new Error(label);
                    states[label] = value;
                };
                const node = new cc.Node('Native owner');
                const makeComponent = () => {
                    const sprite = new cc.Sprite();
                    sprite.enabled = false;
                    check('mount', node._mountComponent(sprite, -1) === true);
                    check('reuse live wrapper', node._readComponents()[0] === sprite);
                    return new WeakRef(sprite);
                };
                const previous = makeComponent();
                for (let i = 0; i < 8; ++i) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                    jsb.garbageCollect();
                }
                check('old wrapper collectable while Native component is still mounted', previous.deref() === undefined);
                const views = node._readComponents();
                const sprite = views[0];
                check('read recreates the proper wrapper and retains Native fields', views.length === 1 &&
                    sprite instanceof cc.Sprite && sprite.node === node && sprite.enabled === false);
                check('public queries reuse the replacement wrapper', node.getComponent(cc.Sprite) === sprite &&
                    node.getComponents(cc.Sprite)[0] === sprite && node._readComponents()[0] === sprite);
                check('unmount clears Native membership', node._unmountComponent(sprite) === true &&
                    node._readComponents().length === 0 && !sprite.node);
                node.destroy();
                deliver({ case: name, status: 'observed', states });
            } catch (error) {
                deliver({ case: name, status: 'fixture-error', error: String(error.stack || error) });
            }
        }, 50);
        return true;
    };
};
