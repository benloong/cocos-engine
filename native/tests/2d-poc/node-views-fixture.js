function installNodeViewsObserver(override) {
    const setup = jsb.Node._installNativeShell, state = globalThis.__nodeViewsState = { reads: 0, probed: false };
    if (!override || ![4, 5].includes(setup?.length)) return;
    const wrapped = function (...args) {
        if (args[1]?.ui) {
            const proto = args[1].ui.prototype;
            state.selected = function (value) { this._opacity = value; };
            Object.defineProperty(proto, 'setOpacity', { configurable: true, get() { ++state.reads; return state.selected; } });
        }
        const before = state.reads, result = Reflect.apply(setup, this, args);
        state.probed ||= state.reads !== before;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installNodeViewsFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native Node views'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_VIEWS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'node-views-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, nodes = [], symbol = Symbol('value'), large = (1n << 211n) + 19n, sentinel = Symbol('error');
        const descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const fresh = () => { const node = new cc.Node('view probe'); nodes.push(node); return node; };
        const node = fresh(), ui = node._uiProps, uiProto = Object.getPrototypeOf(ui), proto = cc.Node.prototype;
        const methods = ['getComponent', 'getComponents', 'getComponentInChildren', 'getComponentsInChildren'];
        const signatures = methods.map(name => Function.prototype.toString.call(proto[name]).includes('[native code]'));
        check(signatures.every(value => value === native), 'native component queries');
        check(!Object.hasOwn(jsb, 'NodeUIProperties') && !Object.hasOwn(jsb, 'NativeNodeRuntime'), 'private types');
        check(!globalThis.__nodeViewsState.probed, 'metadata getter not probed');
        const uiSignatures = ['uiTransformComp', 'uiComp', 'opacity', 'localOpacity'].map(name => Function.prototype.toString.call(descriptor(uiProto, name).get).includes('[native code]'));
        check(uiSignatures.every(value => value === native), 'UI property methods');
        check(call('emptyComponent', () => node.getComponent(cc.UITransform)) === null, 'empty query');
        const transform = node.addComponent(cc.UITransform), child = fresh(), grandchild = fresh(); child.parent = node; grandchild.parent = child;
        const childTransform = child.addComponent(cc.UITransform), descendantTransform = grandchild.addComponent(cc.UITransform);
        check(call('componentName', () => node.getComponent('cc.UITransform')) === transform && call('componentClass', () => node.getComponent(cc.UITransform)) === transform, 'class/name query');
        check(call('componentList', () => node.getComponents(cc.UITransform)).join() === [transform].join(), 'component list');
        check(call('childFirst', () => node.getComponentInChildren(cc.UITransform)) === childTransform, 'child query excludes self');
        const all = call('childAll', () => node.getComponentsInChildren(cc.UITransform)); check(all.length === 3 && all[0] === transform && all[1] === childTransform && all[2] === descendantTransform, 'preorder query');
        check(call('unknown', () => node.getComponent('__absent__')) === null && call('falsy', () => node.getComponents(null)).length === 0, 'missing query');
        class UserComponent extends cc.Component {}
        cc._decorator.ccclass('NativeNodeViewsUserComponent')(UserComponent);
        const user = node.addComponent(UserComponent);
        check(call('scriptComponent', () => node.getComponent(UserComponent)) === user && call('scriptComponentName', () => node.getComponent('NativeNodeViewsUserComponent')) === user, 'user component identity');
        const mixed = call('mixedComponents', () => node.getComponents(cc.Component));
        check(mixed.length === 2 && mixed[0] === transform && mixed[1] === user, 'native/script component order');
        check(call('uiTransform', () => ui.uiTransformComp) === transform, 'UI transform own getter');
        const baseUI = Object.create(uiProto); Object.assign(baseUI, { _node: node, _uiTransformComp: null });
        check(call('uiTransformBase', () => baseUI.uiTransformComp) === transform && baseUI._uiTransformComp === transform, 'UI transform cache');
        const ownTransform = Symbol('transform'); call('uiTransformSet', () => { baseUI.uiTransformComp = ownTransform; }); check(baseUI._uiTransformComp === ownTransform, 'base transform setter');
        call('uiComponentSet', () => { ui.uiComp = symbol; }); check(call('uiComponentGet', () => ui.uiComp) === symbol, 'UI component raw value');
        call('uiDuplicate', () => { ui.uiComp = large; }); check(ui.uiComp === symbol, 'duplicate rejected'); call('uiComponentClear', () => { ui.uiComp = null; });
        call('setOpacity', () => ui.setOpacity(large)); check(ui._opacity === large, 'raw stored opacity');
        call('setFinal', () => node._setFinalOpacity(0.625)); check(call('opacity', () => ui.opacity) === 0.625 && ui._opacity === 0.625, 'final opacity');
        call('localOpacitySet', () => { ui.localOpacity = 0.25; }); check(call('localOpacityGet', () => ui.localOpacity) === 0.25 && call('localBuffer', () => node._getLocalOpacity()) === 0.25 && node._colorDirty && ui.colorDirty, 'local opacity and dirty state');
        check(attempt('opacityTypeError', () => { ui.localOpacity = large; }).error instanceof TypeError && ui._localOpacity === large && ui.colorDirty && node._colorDirty, 'numeric conversion ordering');
        call('dirtyClear', () => { node._colorDirty = false; }); check(!call('dirtyGet', () => node._colorDirty), 'dirty bit clear');
        check(call('processorView', () => node.eventProcessor) === node._eventProcessor, 'processor identity');
        check(call('childrenView', () => node.children) === node._children && call('sceneView', () => node.scene) === node._scene, 'node views');
        call('nameSet', () => { node.name = 'changed'; }); check(call('nameGet', () => node.name) === 'changed', 'name view');
        const getComponent = descriptor(proto, 'getComponent'), order = [];
        ui._uiTransformComp = null;
        try {
            define(proto, 'getComponent', { configurable: true, get() { order.push('callee'); return function (type) { check(this === node && type === 'cc.UITransform', 'override query args'); order.push('call'); return symbol; }; } });
            check(call('actualTransformQuery', () => ui.uiTransformComp) === symbol, 'actual transform query'); cases.transformOrder = order.splice(0);
        } finally { define(proto, 'getComponent', getComponent); ui._uiTransformComp = transform; }
        const find = descriptor(cc.Node, '_findChildComponent'), fake = {};
        try {
            define(cc.Node, '_findChildComponent', { configurable: true, get() { order.push('callee'); return function (children, type) { check(this === cc.Node && children === symbol && type === cc.UITransform, 'child query args'); order.push('call'); return large; }; } });
            define(fake, '_children', { get() { order.push('children'); return symbol; } });
            check(call('childCalleeOrder', () => Reflect.apply(proto.getComponentInChildren, fake, [cc.UITransform])) === large, 'raw child query result');
            cases.childOrder = order.splice(0);
        } finally { define(cc.Node, '_findChildComponent', find); }
        const fakeComponents = { get _components() { order.push('components'); return [symbol, large]; } };
        const customType = { [Symbol.hasInstance](value) { order.push(value === symbol ? 'symbol' : 'large'); return value === large; } };
        check(call('actualInstanceOf', () => Reflect.apply(proto.getComponent, fakeComponents, [customType])) === large, 'custom instanceof'); cases.instanceOrder = order.splice(0);
        const throwingType = { get [Symbol.hasInstance]() { throw sentinel; } };
        check(attempt('instanceOfError', () => Reflect.apply(proto.getComponent, fakeComponents, [throwingType])).error === sentinel, 'raw instanceof error');
        order.length = 0;
        const opacityGetter = descriptor(uiProto, 'opacity').get;
        const alternate = { _node: { get _getFinalOpacity() { order.push('callee'); return function () { order.push('call'); return symbol; }; } }, set _opacity(value) { check(value === symbol, 'opacity setter value'); order.push('set'); }, get _opacity() { order.push('get'); return large; } };
        check(call('opacityOrder', () => Reflect.apply(opacityGetter, alternate, [])) === large, 'raw opacity read'); cases.opacityOrder = order.splice(0);
        const scene = call('newScene', () => new cc.Scene('runtime scene')); nodes.push(scene);
        check(scene._inited === false && scene._renderSceneInternal === null && scene._globalRef === null && scene._prefabSyncedInLiveReload === false, 'scene fields');
        const sceneProto = cc.Scene.prototype, render = descriptor(sceneProto, 'renderScene').get, globals = descriptor(sceneProto, 'globals').get, globalSet = descriptor(sceneProto, '_globals').set;
        const renderOwner = { _renderSceneInternal: null, getRenderScene() { order.push('render'); return symbol; } };
        check(call('renderFirst', () => Reflect.apply(render, renderOwner, [])) === symbol && call('renderCached', () => Reflect.apply(render, renderOwner, [])) === symbol && order.join() === 'render', 'render scene cache'); order.length = 0;
        const globalOwner = { getSceneGlobals() { return large; }, setSceneGlobals(value) { check(value === symbol && this._globalRef === symbol, 'globals write order'); } };
        check(call('globals', () => Reflect.apply(globals, globalOwner, [])) === large, 'raw globals'); call('globalsSet', () => Reflect.apply(globalSet, globalOwner, [symbol]));
        if (mode === 'ON') {
            let cached = 0;
            const customRender = {
                get _renderSceneInternal() { order.push('cache:get'); return cached; },
                set _renderSceneInternal(value) {
                    check(this === customRender && value === large, 'render cache raw assignment');
                    order.push('cache:set');
                    cached = sentinel;
                },
                get getRenderScene() {
                    order.push('render:get');
                    return function () { check(this === customRender && arguments.length === 0, 'render method receiver'); return large; };
                },
            };
            const privateRender = descriptor(sceneProto, '_renderScene').get;
            check(call('renderReadAfterWrite', () => Reflect.apply(privateRender, customRender, [symbol])) === sentinel &&
                order.join() === 'cache:get,render:get,cache:set,cache:get', 'render cache reads again after assignment');
            cases.renderCacheOrder = order.splice(0);
            const failedGlobal = {
                get setSceneGlobals() {
                    check(this._globalRef === large, 'globals ref published before setter lookup');
                    throw sentinel;
                },
            };
            check(attempt('globalsSetLookupError', () => Reflect.apply(globalSet, failedGlobal, [large, symbol])).error === sentinel &&
                failedGlobal._globalRef === large, 'globals lookup exception preserves write');
            const failedRender = { _renderSceneInternal: false, getRenderScene() { throw sentinel; } };
            check(attempt('renderCallbackError', () => Reflect.apply(render, failedRender, [])).error === sentinel &&
                failedRender._renderSceneInternal === false, 'render callback exception stops cache assignment');
        }
        const nodeCtor = descriptor(proto, '_ctor'), sceneCtor = sceneProto._ctor;
        const fakeScene = {}; let sceneReceiver = fakeScene;
        const apply = function (receiver, args) {
            check(this === nodeCtor.value && receiver === sceneReceiver && Object.prototype.toString.call(args) === '[object Arguments]' &&
                args.length === 2 && args[0] === symbol && args[1] === large, 'actual arguments object');
            let strictArguments = false;
            try { Reflect.get(args, 'callee'); } catch (error) { strictArguments = error instanceof TypeError; }
            check(strictArguments, 'strict Scene arguments');
            order.push('apply');
        };
        const applyDescriptor = descriptor(nodeCtor.value, 'apply');
        try { define(nodeCtor.value, 'apply', { configurable: true, get() { order.push('apply:get'); return apply; } }); call('sceneApplyOverride', () => Reflect.apply(sceneCtor, fakeScene, [symbol, large])); cases.sceneApply = order.splice(0); }
        finally { if (applyDescriptor) define(nodeCtor.value, 'apply', applyDescriptor); else delete nodeCtor.value.apply; }
        check(fakeScene._inited === false && fakeScene._globalRef === null, 'scene fields after apply override');
        if (mode === 'ON') {
            function SceneShellTarget() {}
            const rejected = {};
            try {
                define(nodeCtor.value, 'apply', {
                    configurable: true,
                    value(receiver, args) {
                        if (receiver === rejected) throw sentinel;
                        check(Object.getPrototypeOf(receiver) === SceneShellTarget.prototype, 'Scene constructor uses actual newTarget');
                        sceneReceiver = receiver;
                        Reflect.apply(apply, this, [receiver, args]);
                    },
                });
                const constructed = call('sceneConstructApplyOverride', () => Reflect.construct(sceneCtor, [symbol, large], SceneShellTarget));
                check(constructed === sceneReceiver && constructed._prefabSyncedInLiveReload === false, 'Scene construction result');
                check(attempt('sceneApplyOverrideError', () => Reflect.apply(sceneCtor, rejected, [])).error === sentinel &&
                    !Object.hasOwn(rejected, '_inited'), 'Scene apply exception prevents field writes');
                cases.sceneConstructApply = order.splice(0);
            } finally { if (applyDescriptor) define(nodeCtor.value, 'apply', applyDescriptor); else delete nodeCtor.value.apply; }
        }
        if (mode !== 'OFF') {
            runNativeWidgetOperations(0);
            const root = director.getScene().children.find(value => value.name === 'Native widget probe');
            const first = call('nativeFirstComponent', () => root.getComponent(cc.UITransform)); check(first instanceof cc.UITransform, 'native-created component query');
            check(call('nativeFirstUI', () => root._uiProps.uiTransformComp) === first, 'native-created UI query'); runNativeWidgetOperations(12);
        }
        cases.queries = true; cases.opacity = true; cases.scene = true;
        nodes.reverse().forEach(value => value._destroyImmediate());
        driver.action = driver.result = null;
        let weakNode, weakUI;
        (() => { const value = new cc.Node('view cycle'), properties = value._uiProps; weakNode = new WeakRef(value); weakUI = new WeakRef(properties); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weakNode.deref() && !weakUI.deref(); check(collected, 'view cycle');
        if (override) check(globalThis.__nodeViewsState.reads > 0, 'user getter selected');
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, cases, signatures, uiSignatures, collected, observations, getterNotProbed: !globalThis.__nodeViewsState.probed }), marker + '.' + id + '.json'); console.log('NODE_VIEWS ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
