function installUITransformWrapperObserver(override) {
    const setup = jsb.Node._installNativeShell, state = globalThis.__uiWrapperState = { writes: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.componentState) {
            state.activation = args[1].componentState.activationState;
            if (override) args[1].componentState.nativeFlagAccessors = false;
        }
        if (override && args[1]?.uiTransform) {
            const values = new WeakMap();
            Object.defineProperty(args[1].uiTransform.size.prototype, 'width', {
                configurable: true, get() { return values.get(this); }, set(value) { ++state.writes; values.set(this, value); },
            });
        }
        const writes = state.writes, result = Reflect.apply(setup, this, args);
        state.probed ||= writes !== state.writes;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installUITransformWrapperFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('UITransform wrapper'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('UI_TRANSFORM_WRAPPER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'ui-transform-wrapper-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, nodes = [], symbol = Symbol('value'), large = (1n << 211n) + 19n, sentinel = Symbol('error');
        const descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty, direct = typeof jsb.Node._createUIComponent === 'function';
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const fresh = () => { const node = new cc.Node('wrapper probe'); nodes.push(node); return node; };
        const host = fresh(); host.active = false;
        const ui = direct ? call('factory', () => jsb.Node._createUIComponent('UITransform')) : host.addComponent(cc.UITransform);
        const size = call('sizeView', () => ui._contentSize), anchor = call('anchorView', () => ui._anchorPoint);
        check(size instanceof cc.Size && anchor instanceof cc.Vec2 && size.width === 100 && size.height === 100 && anchor.x === 0.5 && anchor.y === 0.5, 'view shape/defaults');
        if (direct) {
            const proto = cc.UITransform.prototype, nativeSource = value => Function.prototype.toString.call(value).includes('[native code]');
            const shapes = [proto._ctor, proto._onPreDestroy, descriptor(ui, 'node').get, descriptor(ui, '_enabled').get, descriptor(ui, 'enabled').set,
                descriptor(size, 'width').get, descriptor(anchor, 'x').set, descriptor(ui, '_contentSize').set].map(nativeSource);
            check(shapes.every(value => value === native), 'native ctor/state/view signatures'); cases.shapes = shapes;
            check(call('unattachedNode', () => ui.node) === null, 'unattached node');
            call('restoreNodeSet', () => { ui.node = host; }); check(call('restoreNodeGet', () => ui.node) === host, 'restored node');
            call('restoreNodeClear', () => { ui.node = null; }); check(ui.node === null, 'restored node clear');
            call('localDisable', () => { ui._enabled = false; }); check(!call('localEnabled', () => ui._enabled), 'local enabled');
            call('effectiveEnable', () => { ui.enabled = true; }); check(call('effectiveEnabled', () => ui.enabled), 'effective enabled');
            call('sameEnabled', () => { ui.enabled = true; });
            const flags = call('flagsGet', () => ui._objFlags); call('flagsSet', () => { ui._objFlags = flags; }); check(ui._objFlags === flags, 'flags');
            if (native && override) check(Reflect.apply(descriptor(ui, '_objFlags').set, ui, [flags]) === undefined, 'fallback flag setter return');
            const fake = {}; call('borrowedBackend', () => Reflect.apply(proto._ctor, fake, []));
            check(typeof fake.getWidth === 'function' && !Object.hasOwn(fake, '_id'), 'unbound generated backend');
            const nativeType = n2d.Component.prototype, original = descriptor(nativeType, 'setEnabled'), order = [], boolean = globalThis.Boolean;
            const selected = function (value) { order.push('call'); check(this === ui && value === false, 'selected native setter args'); };
            define(selected, 'call', { configurable: true, get() { order.push('call:get'); return function (receiver, value) { check(this === selected, 'actual call receiver'); return Reflect.apply(selected, receiver, [value]); }; } });
            try {
                define(nativeType, 'setEnabled', { configurable: true, get() { order.push('callee'); return selected; } });
                globalThis.Boolean = function (value) { order.push('Boolean'); return Reflect.apply(boolean, undefined, [value]); };
                call('actualEnabledCall', () => { ui._enabled = 0; });
            } finally { define(nativeType, 'setEnabled', original); globalThis.Boolean = boolean; }
            check(order.join() === 'callee,call:get,Boolean,call', 'enabled callee/conversion order'); cases.enabledOrder = order.splice(0);
            const getNode = descriptor(nativeType, 'getNode');
            try {
                define(nativeType, 'getNode', { configurable: true, get() { order.push('callee'); return function () { check(this === ui, 'node getter receiver'); order.push('call'); return symbol; }; } });
                check(call('actualNodeCall', () => ui.node) === symbol, 'raw node getter result'); cases.nodeOrder = order.splice(0);
                define(nativeType, 'getNode', { configurable: true, get() { throw sentinel; } });
                check(attempt('nodeGetterError', () => ui.node).error === sentinel, 'raw node getter error');
            } finally { define(nativeType, 'getNode', getNode); }
            const activation = jsb.Node._componentActivation;
            try {
                jsb.Node._componentActivation = function (target, enabled, local) { check(target === ui && enabled === false && local === true, 'activation args'); throw sentinel; };
                check(attempt('activationError', () => { ui.enabled = false; }).error === sentinel, 'raw activation exception');
                if (native) check(globalThis.__uiWrapperState.activation.caller === undefined, 'activation caller restored');
            } finally { jsb.Node._componentActivation = activation; }
            call('sizeWidthSet', () => { size.width = 127.5; }); call('sizeHeightSet', () => { size.height = 63.25; });
            check(call('sizeWidthGet', () => size.width) === 127.5 && call('sizeHeightGet', () => size.height) === 63.25, 'size state');
            call('anchorXSet', () => { anchor.x = 0.25; }); call('anchorYSet', () => { anchor.y = 0.75; });
            check(call('anchorXGet', () => anchor.x) === 0.25 && call('anchorYGet', () => anchor.y) === 0.75, 'anchor state');
            call('prioritySet', () => { ui._priority = 7; }); check(call('priorityGet', () => ui._priority) === 7, 'priority state');
            call('sizeViewSet', () => { ui._contentSize = { width: 127.5, height: 63.25 }; });
            call('anchorViewSet', () => { ui._anchorPoint = { x: 0.25, y: 0.75 }; });
            const write = descriptor(ui, '_contentSize').set, method = descriptor(proto, 'setContentSizeXY');
            const input = { get width() { order.push('width'); return symbol; }, get height() { order.push('height'); return large; } };
            try {
                define(proto, 'setContentSizeXY', { configurable: true, get() { order.push('callee'); return function (width, height) { check(this === ui && width === symbol && height === large, 'raw dimensions'); order.push('call'); }; } });
                call('actualSizeCall', () => Reflect.apply(write, {}, [input])); cases.sizeOrder = order.splice(0);
            } finally { define(proto, 'setContentSizeXY', method); }
            check(cases.sizeOrder.join() === 'callee,width,height,call', 'size callee/property order');
            call('falsySize', () => { ui._contentSize = null; });
            check(ui._contentSize === size && ui._anchorPoint === anchor, 'stable views');
            const mounted = cc.Node._withComponentRestore;
            mounted(() => { host._components = [ui]; });
            check(call('mountedNode', () => ui.node) === host && host.getComponent(cc.UITransform) === ui, 'restored component commit');
            const reassigned = attempt('mountedNodeReassign', () => { ui.node = null; });
            check(reassigned.error instanceof Error && reassigned.error.message === 'Cannot reassign a mounted Component.node', 'mounted reassignment error');
            class Forbidden extends cc.UITransform {}
            try { cc._decorator.ccclass('UIWrapperForbidden')(Forbidden); check(false, 'native inheritance accepted'); }
            catch (error) { check(error instanceof TypeError && /composition/.test(error.message), 'native inheritance error'); }
            class User extends cc.Component { onEnable() { if (this.fail) throw sentinel; } }
            cc._decorator.ccclass('UIWrapperUser')(User);
            const user = host.addComponent(User); director.getScene().addChild(host); host.active = true; user.enabled = false; user.fail = true;
            const setter = descriptor(ui, 'enabled').set;
            let thrown; try { Reflect.apply(setter, user, [true]); } catch (error) { thrown = error; }
            check(thrown === sentinel, 'script lifecycle raw error across native state setter'); user.fail = false;
            if (native) check(globalThis.__uiWrapperState.activation.caller === undefined, 'script activation caller restored');
            const parent = Object.getPrototypeOf(cc.Size), derived = [];
            try {
                Object.setPrototypeOf(cc.Size, function () { check(new.target === cc.Size, 'math newTarget'); derived.push('super'); });
                const alternate = call('actualMathSuper', () => jsb.Node._createUIComponent('UITransform'));
                check(alternate._contentSize instanceof cc.Size && derived.join() === 'super', 'dynamic math super'); alternate._destroyImmediate();
            } finally { Object.setPrototypeOf(cc.Size, parent); }
            try {
                ui._name = 'before failed initialization';
                Object.setPrototypeOf(cc.Size, function () { throw sentinel; });
                check(attempt('partialInitialization', () => Reflect.apply(proto._ctor, ui, [])).error === sentinel, 'raw math constructor exception');
                check(ui._name === '' && ui._native === ui && ui._contentSize === size && ui._anchorPoint === anchor, 'failed initialization preserves completed writes and old views');
            } finally { Object.setPrototypeOf(cc.Size, parent); }
            const snapshot = { _contentSize: { get scalar() { order.push('scalar'); throw sentinel; } }, _anchorPoint: {}, _native: symbol };
            const definition = descriptor(Object, 'defineProperty');
            try {
                define(Object, 'defineProperty', { configurable: true, get() { order.push('callee'); return define; } });
                check(attempt('snapshotError', () => Reflect.apply(proto._onPreDestroy, snapshot, [])).error === sentinel, 'raw snapshot error');
            } finally { define(Object, 'defineProperty', definition); }
            check(order.join() === 'callee,scalar' && snapshot._native === symbol, 'snapshot callee/error order'); cases.snapshotOrder = order.splice(0);
            call('preDestroy', () => Reflect.apply(proto._onPreDestroy, ui, []));
            check(ui._native === null && descriptor(size, 'width').writable && descriptor(anchor, 'x').writable && size.width === 127.5 && anchor.y === 0.75, 'retained view snapshot');
            cases.boundState = cases.restore = cases.raw = cases.views = cases.scriptError = true;
        } else {
            call('portableWidth', () => { size.width = 127.5; }); call('portableHeight', () => { size.height = 63.25; });
            call('portableAnchorX', () => { anchor.x = 0.25; }); call('portableAnchorY', () => { anchor.y = 0.75; });
            check(size.width === 127.5 && size.height === 63.25 && anchor.x === 0.25 && anchor.y === 0.75, 'portable views');
            cases.views = true;
        }
        nodes.reverse().forEach(value => value._destroyImmediate());
        driver.action = driver.result = null;
        let weak, weakView;
        (() => {
            const owner = fresh(), value = owner.addComponent(cc.UITransform), view = value._contentSize;
            weak = new WeakRef(value); weakView = new WeakRef(view); owner._destroyImmediate();
        })(); nodes.length = 0;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weak.deref() && !weakView.deref(); check(collected, 'component/view collection');
        check(!globalThis.__uiWrapperState.probed, 'metadata not probed');
        if (override) check(globalThis.__uiWrapperState.writes > 0, 'actual prototype setter');
        check(!Object.hasOwn(jsb, 'NativeNodeRuntime') && !Object.hasOwn(jsb, 'ScriptComponent'), 'private types');
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, direct, cases, collected, observations, getterNotProbed: !globalThis.__uiWrapperState.probed }), marker + '.' + id + '.json'); console.log('UI_TRANSFORM_WRAPPER ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
