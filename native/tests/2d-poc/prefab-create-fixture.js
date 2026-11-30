function installPrefabCreateFixture(cc, mode, jit) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab template creation'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_CREATE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'prefab-create-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('create failure'), restoreFailure = Symbol('restore failure'), U = cc.Prefab._utils, game = cc.game;
        const gameFlag = Object.getOwnPropertyDescriptor(game, '_isCloning'), initialFlag = game._isCloning, fakeRoots = new WeakMap(); director.pause();
        const instantiate = cc.cclegacy.instantiate, originalClone = instantiate._clone;
        instantiate._clone = function (root, repeated) { const entry = fakeRoots.get(root); if (!entry) return Reflect.apply(originalClone, this, arguments);
            trace.push('clone-receiver:' + (this === cc.cclegacy.instantiate) + ':' + (root === repeated)); return entry(root._iN$t); };
        const emitter = new cc.Node('create-entry'); emitter.on('create', U.createNodeWithPrefab);
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const test = (name, node, before = false, expected, verify) => {
            game._isCloning = before; trace.length = 0; const result = attempt(name, () => emitter.emit('create', node)), observed = trace.slice(), after = game._isCloning;
            if (expected) check(result.threw && result.error === expected, name + ' raw exception'); else { if (result.threw) throw result.error; if (verify) verify(); }
            results.push({ name, error: result.threw ? result.error === failure ? 'symbol' : result.error === restoreFailure ? 'restore-symbol' : result.error.name : null, trace: observed, scopeRestored: after === before }); game._isCloning = false; return result;
        };
        const fake = (name, action = () => {}) => {
            const instance = { name: 'original-instance' }, parent = {}, data = {}, info = { instance, asset: null }; let currentInfo = info, flags = 17, id = 'original-id';
            const node = { name, get prefab() { trace.push('prefab'); return currentInfo; }, get _objFlags() { trace.push('flags-get'); return flags; }, set _objFlags(value) { trace.push('flags-set:' + value); flags = value; },
                getParent() { trace.push('parent-get'); return parent; }, modifyParent(value) { trace.push('parent-restore:' + (value === parent)); }, get uuid() { trace.push('uuid-get'); return id; }, set id(value) { trace.push('id-set:' + value); id = value; },
                get __editorExtras__() { trace.push('extras-get'); return {}; } };
            const invoke = target => { trace.push('clone-target:' + (target === node) + ':flag:' + game._isCloning); action(node, { info, instance, parent, replace(value) { currentInfo = value; }, setFlags(value) { flags = value; } }); };
            info.asset = { _doInstantiate: invoke, data }; fakeRoots.set(data, invoke);
            return { node, info, instance, data, setInfo(value) { currentInfo = value; } };
        };
        test('null-node', null); test('missing-prefab', {}); test('missing-instance', { prefab: {} });
        const basic = fake('basic', (_node, context) => { context.setFlags(99); context.replace({ instance: null }); });
        test('preserved-root-fields-and-instance', basic.node, false, null, () => check(basic.node.prefab.instance === basic.instance && basic.node._objFlags === 17, 'root fields and instance restored'));
        test('outer-cloning-state', fake('outer').node, true);
        test('raw-prior-cloning-value', fake('raw-prior').node, 'outer');
        const broken = fake('broken', () => { throw failure; }); test('clone-error-restores-scope', broken.node, false, failure);
        test('outer-clone-error-restores-scope', broken.node, true, failure);
        const inner = fake('inner'), outer = fake('reentrant', () => { emitter.emit('create', inner.node); trace.push('outer-after-inner:' + game._isCloning); });
        test('reentrant-clone-scope', outer.node);
        const changedInstance = fake('changed-instance', (_node, context) => { context.info.instance = { name: 'updated-instance' }; context.replace({ instance: null }); });
        test('instance-read-after-clone', changedInstance.node, false, null, () => check(changedInstance.node.prefab.instance === changedInstance.info.instance, 'live original instance read'));
        const removedInfo = fake('removed-info', (_node, context) => context.replace(null)); test('clone-removes-prefab-info', removedInfo.node);
        const badExtras = fake('bad-extras'); Object.defineProperty(badExtras.node, '__editorExtras__', { get() { throw failure; } }); test('extras-getter-error-before-clone', badExtras.node, false, failure);
        const badParent = fake('bad-parent'); badParent.node.getParent = () => { throw failure; }; test('parent-getter-error-before-clone', badParent.node, false, failure);
        const restoreParent = fake('restore-parent'); restoreParent.node.modifyParent = () => { throw failure; }; test('parent-restore-error', restoreParent.node, false, failure);
        const assetReads = fake('asset-reads'); let reads = 0; const actualAsset = assetReads.info.asset;
        Object.defineProperty(assetReads.info, 'asset', { get() { trace.push('asset-read:' + (++reads)); return actualAsset; } }); test('asset-repeated-read', assetReads.node);
        const missing = { name: 'missing-template', prefab: { instance: { name: 'missing' }, asset: null } };
        test('missing-asset-clears-instance', missing, false, null, () => check(missing.prefab.instance === undefined, 'missing asset unlinks instance'));
        const diagnosticNode = { name: { toString() { trace.push('error-name-conversion'); throw failure; } }, prefab: { instance: {}, asset: null } };
        test('diagnostic-error-stops-unlink', diagnosticNode, false, failure); check(diagnosticNode.prefab.instance !== undefined, 'diagnostic exception prevents unlink');
        const template = new cc.Node('template'), parent = new cc.Node('parent'), instanceNode = new cc.Node('instance'), asset = new cc.Prefab(); asset.data = template; parent.addChild(instanceNode);
        const rootInfo = new U.PrefabInfo(); rootInfo.asset = asset; rootInfo.root = template; rootInfo.fileId = 'root'; template._prefab = rootInfo;
        const instanceInfo = new U.PrefabInfo(); instanceInfo.asset = asset; instanceInfo.root = instanceNode; instanceInfo.instance = new U.PrefabInstance(); instanceNode._prefab = instanceInfo;
        class User extends cc.Component { constructor() { super(); this.peer = null; } }
        cc._decorator.property(cc.Node)(User.prototype, 'peer'); cc._decorator.ccclass('PrefabCreateUser')(User); template.addComponent(User).peer = template;
        const uuid = instanceNode.uuid, flags = instanceNode._objFlags;
        test('real-template-root-redirection', instanceNode, false, null, () => check(instanceNode.parent === parent && instanceNode.uuid === uuid && instanceNode._objFlags === flags && instanceNode.prefab.instance === instanceInfo.instance && instanceNode.getComponent(User).peer === instanceNode, 'native template root and ScriptComponent reference redirection'));
        const snapshot = results.find(row => row.name === 'real-template-root-redirection'); snapshot.actualRootRedirected = true;
        parent._destroyImmediate(); template._destroyImmediate(); asset.destroy();
        // Failure of the restoration setter must preserve the primary clone exception.
        let stored = false, restoreThrows = false;
        Object.defineProperty(game, '_isCloning', { configurable: true, get() { return stored; }, set(value) { if (restoreThrows && value === false) throw restoreFailure; stored = value; } });
        const doubleError = fake('double-error', () => { restoreThrows = true; throw failure; }); trace.length = 0;
        const double = attempt('primary-error-wins-restoration-error', () => emitter.emit('create', doubleError.node)); check(double.error === failure, 'primary exception identity');
        results.push({ name: 'primary-error-wins-restoration-error', error: 'symbol', trace: trace.slice() }); restoreThrows = false;
        Object.defineProperty(game, '_isCloning', gameFlag); game._isCloning = false;
        driver.action = driver.result = null; jsb.garbageCollect(); test('after-gc', fake('after-gc').node);
        instantiate._clone = originalClone; emitter.off('create', U.createNodeWithPrefab); emitter._destroyImmediate(); game._isCloning = initialFlag; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, jit, observations, results }), sampleFile); console.log('PREFAB_CREATE ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
