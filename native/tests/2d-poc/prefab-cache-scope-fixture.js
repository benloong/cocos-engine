function installPrefabCacheScopeFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab cache'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_CACHE_SCOPE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', observations = [], results = [], trace = [], nodes = [], assets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-cache-scope-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const check = (value, message) => { if (!value) throw Error(message); };
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const save = name => results.push({ name, trace: trace.splice(0) }); director.pause();
        let failure = false; const raw = Symbol('cache constructor failure');
        class User extends cc.Component { constructor() { super(); trace.push('user'); this.number = 0; this.bag = null; this.same = null; this.root = null; this.external = null; this.typed = null; if (failure) throw raw; } }
        for (const name of ['number', 'bag', 'same', 'root', 'external', 'typed']) cc._decorator.property()(User.prototype, name);
        cc._decorator.ccclass('PrefabCacheUser')(User);
        const external = new cc.Node('external'); nodes.push(external);
        function template(name) {
            const root = new cc.Node(name); root.active = false; nodes.push(root);
            const user = root.addComponent(User); user.number = 11; user.root = root; user.external = external;
            user.bag = user.same = { value: 17 }; user.bag.self = user.bag; user.typed = new Uint16Array([0, 9]);
            const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = root;
            const info = new cc.cclegacy._PrefabInfo(); info.root = root; info.asset = prefab; root._prefab = info;
            trace.length = 0; return { root, user, prefab };
        }
        const first = template('compiled');
        call('compile', () => first.prefab.compileCreateFunction()); check(!trace.length, 'compilation must not execute user constructors'); save('compile');
        first.root.name = 'mutated'; first.user.number = 23; first.user.bag.value = 31; first.user.typed[1] = 41;
        function inspect(node, name, number, value, typed) {
            nodes.push(node); const user = node.getComponent(User);
            check(node.name === name && user.number === number && user.bag.value === value && user.typed[1] === typed, 'cached value snapshot');
            check(user.bag === user.same && user.bag.self === user.bag && user.root === node && user.external === external, 'cycles, aliases, redirected root and external identity');
            check(user.node === node && user.typed instanceof Uint16Array, 'native component identity and typed data');
        }
        call('cached', () => inspect(first.prefab._doInstantiate(), 'compiled', 11, 17, 9)); save('cached');
        call('recompile', () => first.prefab.compileCreateFunction()); check(!trace.length, 'refresh must not execute user constructors'); save('recompile');
        call('refreshed', () => inspect(first.prefab._doInstantiate(), 'mutated', 23, 31, 41)); save('refreshed');
        const redirect = new cc.Node('redirect'); nodes.push(redirect);
        call('redirect', () => { check(first.prefab._doInstantiate(redirect) === redirect, 'actual root reused'); inspect(redirect, 'mutated', 23, 31, 41); }); save('redirect');
        const plain = new cc.Node('defaults'); nodes.push(plain); const plainPrefab = new cc.Prefab(); assets.push(plainPrefab); plainPrefab.data = plain;
        const info = new cc.cclegacy._PrefabInfo(); info.root = plain; info.asset = plainPrefab; plain._prefab = info;
        const existing = new cc.Node('existing'); existing.active = false; existing.setPosition(8, 9, 10); nodes.push(existing);
        const child = new cc.Node('existing-child'); existing.addChild(child);
        call('redirect-defaults', () => { plainPrefab._doInstantiate(existing); check(existing.name === 'defaults' && !existing.active && existing.position.equals(new cc.Vec3(8, 9, 10)) && existing.children[0] === child, 'default assignments omitted on reused root'); }); save('redirect-defaults');
        for (const policy of ['SINGLE_INSTANCE', 'MULTI_INSTANCE', 'AUTO']) {
            const current = template(policy); current.prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy[policy];
            for (let i = 0; i < 4; ++i) {
                current.user.number = 50 + i;
                call(policy + '-' + i, () => { const node = cc.instantiate(current.prefab); nodes.push(node); const expected = policy === 'SINGLE_INSTANCE' ? 50 + i : policy === 'MULTI_INSTANCE' ? 50 : i < 2 ? 50 + i : 52; check(node.getComponent(User).number === expected, 'policy threshold and snapshot'); }); save(policy + '-' + i);
            }
            check(current.prefab._instantiatedTimes === 4, 'successful counter');
        }
        first.prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
        failure = true; check(attempt('constructor-error', () => cc.instantiate(first.prefab)).error === raw && first.prefab._instantiatedTimes === 0, 'original cached constructor error and counter'); failure = false; save('constructor-error');
        call('after-error', () => inspect(cc.instantiate(first.prefab), 'mutated', 23, 31, 41)); check(first.prefab._instantiatedTimes === 1, 'counter resumes after failure'); save('after-error');
        const literals = new cc.Prefab(); assets.push(literals);
        const empty = [], emptyTyped = new Uint8Array(), sparse = new Array(3); sparse[2] = 'last';
        const noPrototype = Object.create(null); noPrototype.value = 7;
        literals.data = { _prefab: {}, a: empty, b: empty, c: emptyTyped, d: emptyTyped, sparse, noPrototype, big: 42n, negativeZero: -0 };
        call('literal-compile', () => literals.compileCreateFunction()); save('literal-compile');
        call('literal-copy', () => { const value = literals._doInstantiate(); check(value.a !== value.b && value.c !== value.d && value.sparse.length === 3 && 0 in value.sparse && value.sparse[2] === 'last', 'empty alias expansion and sparse indexes'); check(Object.getPrototypeOf(value.noPrototype) === null && value.noPrototype.value === 7 && value.big === 42 && !Object.is(value.negativeZero, -0), 'null prototype and JIT numeric literals'); }); save('literal-copy');
        const arrayProxy = values => new Proxy(values, { get(target, name, receiver) { if (name === 'length' || name === 'constructor') trace.push(name + ':' + target.length); return Reflect.get(target, name, receiver); } });
        literals.data = { _prefab: {}, empty: arrayProxy([]), full: arrayProxy([1, 2]) };
        call('array-proxy-compile', () => literals.compileCreateFunction()); save('array-proxy-compile');
        call('primitive-errors', () => { for (const value of [undefined, null, 1, true, 'text', 42n, Symbol('root')]) { literals.data = value; let error; try { literals.compileCreateFunction(); } catch (thrown) { error = thrown; } check(error instanceof TypeError, 'primitive source compile error'); } }); save('primitive-errors');
        const previous = literals._createFunction;
        literals.data = { _prefab: {}, get value() { trace.push('getter'); throw raw; } };
        check(attempt('compile-getter-error', () => literals.compileCreateFunction()).error === raw && literals._createFunction === previous, 'compile preserves original getter exception and previous cache'); save('compile-getter-error');
        literals.data = { _prefab: {}, value: Symbol('unsupported') };
        check(attempt('compile-symbol-error', () => literals.compileCreateFunction()).error instanceof TypeError && literals._createFunction === previous, 'symbol source compile error and old cache'); save('compile-symbol-error');
        const attrs = cc.cclegacy.Class.Attr.getClassAttrs(User), savedDefault = attrs['number$_$default'];
        attrs['number$_$default'] = () => { trace.push('default'); throw raw; };
        try { call('default-factory-error', () => first.prefab.compileCreateFunction()); } finally { attrs['number$_$default'] = savedDefault; } save('default-factory-error');
        const shallow = {}; let cursor = shallow;
        for (let i = 0; i < 96; ++i) cursor = cursor.next = {};
        cursor.value = 19; literals.data = shallow;
        call('deep-compile', () => literals.compileCreateFunction()); save('deep-compile');
        call('deep-copy', () => { let value = literals._createFunction(); for (let i = 0; i < 96; ++i) value = value.next; check(value.value === 19, 'deep plan executes'); }); save('deep-copy');
        const deep = {}; cursor = deep; for (let i = 0; i < 5000; ++i) cursor = cursor.next = {};
        literals.data = deep;
        check(attempt('compile-stack-error', () => literals.compileCreateFunction()).error instanceof RangeError, 'capture stack exhaustion is a script RangeError'); save('compile-stack-error');
        const builtins = template('builtins');
        builtins.root.addComponent(cc.UITransform).setContentSize(100, 60);
        builtins.root.addComponent(cc.UIOpacity).opacity = 73;
        const add = Type => { const node = new cc.Node(Type.name); builtins.root.addChild(node); node.addComponent(cc.UITransform); return node.addComponent(Type); };
        const sprite = add(cc.Sprite); sprite.color = new cc.Color(9, 17, 31, 127);
        const label = add(cc.Label); label.string = 'cached label'; label.fontSize = 31;
        const graphics = add(cc.Graphics); graphics.lineWidth = 7;
        const mask = add(cc.Mask); mask.type = cc.Mask.Type.GRAPHICS_ELLIPSE;
        const rich = add(cc.RichText); rich.string = '<b>cached rich text</b>';
        const widget = add(cc.Widget); widget.target = builtins.root;
        const button = add(cc.Button); button.target = sprite.node;
        const toggle = add(cc.Toggle); toggle.checkMark = sprite;
        add(cc.ToggleContainer).allowSwitchOff = true;
        const camera = add(cc.Camera); camera.fov = 61;
        const canvas = builtins.root.addComponent(cc.Canvas); canvas.cameraComponent = camera; canvas.alignCanvasWithScreen = false;
        call('legacy-mask-alias', () => check(cc.Mask.Type.ELLIPSE === cc.Mask.Type.GRAPHICS_ELLIPSE, 'explicit deprecated alias calibration')); save('legacy-mask-alias');
        call('builtins-compile', () => builtins.prefab.compileCreateFunction()); save('builtins-compile');
        call('builtins-copy', () => {
            builtins.prefab.optimizationPolicy = cc.Prefab.OptimizationPolicy.MULTI_INSTANCE;
            const node = cc.instantiate(builtins.prefab); nodes.push(node);
            const find = Type => node.getComponentsInChildren(Type).find(value => value.constructor === Type);
            check(node.getComponent(cc.UITransform).width === 100 && node.getComponent(cc.UIOpacity).opacity === 73, 'cached native layout and opacity');
            check(find(cc.Sprite).color.equals(sprite.color) && find(cc.Label).string === 'cached label' && find(cc.Label).fontSize === 31 && find(cc.Graphics).lineWidth === 7 && find(cc.Mask).type === cc.Mask.Type.GRAPHICS_ELLIPSE, 'cached native renderer configuration');
            check(find(cc.RichText).string === rich.string && find(cc.Widget).target === node && find(cc.Button).target === find(cc.Sprite).node && find(cc.Toggle).checkMark === find(cc.Sprite), 'cached native graph references');
            check(find(cc.ToggleContainer).allowSwitchOff && node.getComponent(cc.Canvas).cameraComponent === find(cc.Camera) && find(cc.Camera).fov === 61, 'cached Canvas and Camera graph');
        }); save('builtins-copy');
        const collect = async () => { driver.action = driver.result = null; for (let i = 0; i < 8; ++i) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); } };
        function cachedCycle(hold) {
            const prefab = new cc.Prefab(), node = new cc.Node('collectible cache'); prefab.data = node;
            const info = new cc.cclegacy._PrefabInfo(); info.asset = prefab; info.root = node; node._prefab = info;
            prefab.compileCreateFunction();
            const fn = prefab._createFunction; if (hold) prefab.data = null;
            return { fn: hold ? fn : null, refs: [prefab, node, fn].map(value => new WeakRef(value)) };
        }
        const abandoned = cachedCycle(false); await collect(); check(abandoned.refs.every(ref => !ref.deref()), 'compiled cache cycle is collectible');
        const held = cachedCycle(true); await collect(); check(held.refs[0].deref() && !held.refs[1].deref() && held.refs[2].deref(), 'held function preserves capture without retaining original detached template');
        function invokeHeld() { const node = held.fn(); check(node.name === 'collectible cache' && node._prefab.root === node && node._prefab.asset === held.refs[0].deref(), 'retained cached function remains usable'); node._destroyImmediate(); }
        invokeHeld(); held.fn = null; await collect(); check(held.refs.every(ref => !ref.deref()), 'released cached function graph collects'); save('cache-gc');
        driver.action = driver.result = null;
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile); console.log('PREFAB_CACHE_SCOPE ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
