function installComponentConstructorsObserver(override) {
    const setup = jsb.Node._installNativeShell;
    const state = globalThis.__componentConstructors = { packets: {}, reads: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.backendFacade) state.spriteFacade = true;
        if (args[1]?.sprite) state.spriteConstructor = true;
        const packet = args[1]?.uiComponent;
        if (packet) {
            state.packets[packet.name] = packet;
            if (override && packet.backend.getAlignCanvasWithScreen) {
                const method = packet.backend.getAlignCanvasWithScreen.value;
                Object.defineProperty(method, 'apply', { configurable: true,
                    get() { ++state.reads; return Function.prototype.apply; },
                });
            }
        }
        const before = state.reads, result = Reflect.apply(setup, this, args);
        state.probed ||= state.reads !== before;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installComponentConstructorsFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'component-constructors-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, weak = [], direct = typeof jsb.Node._createUIComponent === 'function';
        const state = globalThis.__componentConstructors, sentinel = Symbol('error'), descriptor = Object.getOwnPropertyDescriptor;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        if (direct) {
            const names = ['UITransform', 'UIOpacity', 'RenderRoot2D', 'Canvas', 'Camera', 'UIRenderer', 'Sprite', 'Label', 'Graphics', 'Mask', 'RichText']
                .filter(name => name !== 'UIRenderer' || cc.UIRenderer === n2d.UIRenderer);
            cases.shapes = {};
            for (const name of names) {
                let value = call('factory:' + name, () => name === 'Sprite' ? new cc.Sprite() : jsb.Node._createUIComponent(name));
                check(value instanceof cc[name], 'public type ' + name);
                check(value instanceof cc.Component && value.node === null, 'component type/node ' + name);
                check(value.enabled && typeof value.uuid === 'string', 'state ' + name);
                cases.shapes[name] = source(cc[name].prototype._ctor);
                check(cases.shapes[name] === (native && (name !== 'Sprite' || !!state.spriteConstructor) || name === 'UITransform' && ['BEFORE', 'OLD'].includes(mode)), 'native constructor ' + name);
                if (value._native && value._native !== value) {
                    check(value._native.receiver === value, 'facade receiver ' + name);
                    const method = Object.getPrototypeOf(value._native).getEnabled;
                    if (method) check(method.length === 0 && method.name === '' && source(method) === (native && (name !== 'Sprite' || !!state.spriteFacade)), 'facade signature ' + name);
                }
                if (state.packets[name]) {
                    const fake = {};
                    call('borrowed:' + name, () => Reflect.apply(cc[name].prototype._ctor, fake, []));
                    check(!Object.hasOwn(fake, '_id') && Object.keys(state.packets[name].backend).every(key => Object.hasOwn(fake, key)), 'borrowed backend ' + name);
                }
                value._destroyImmediate(); weak.push(new WeakRef(value)); value = null;
            }
            let opacity = jsb.Node._createUIComponent('UIOpacity');
            const access = descriptor(opacity, '_opacity');
            check(access.configurable && access.enumerable && access.get.length === 0 && access.set.length === 1 && source(access.get) === native, 'opacity descriptor');
            call('opacityWrite', () => { opacity._opacity = 67; }); check(call('opacityRead', () => opacity._opacity) === 67, 'opacity state');
            const values = [], fake = { getOpacity() { values.push('get'); return 43; }, setOpacity(value) { values.push(value); } };
            check(call('opacityBorrowGet', () => Reflect.apply(access.get, fake, [])) === 43, 'borrow opacity get');
            call('opacityBorrowSet', () => Reflect.apply(access.set, fake, [91])); check(values.join(',') === 'get,91', 'borrow opacity set');
            const defineProperty = Object.defineProperty, defineCalls = [];
            Object.defineProperty = function (target, name, property) {
                if (target === opacity && name === '_opacity') { defineCalls.push(name); throw sentinel; }
                return defineProperty(target, name, property);
            };
            const failedOpacity = attempt('opacityDefineError', () => Reflect.apply(cc.UIOpacity.prototype._ctor, opacity, []));
            Object.defineProperty = defineProperty;
            check(failedOpacity.threw && failedOpacity.error === sentinel && defineCalls.join(',') === '_opacity', 'actual opacity definition');
            opacity._destroyImmediate(); weak.push(new WeakRef(opacity)); opacity = null;
            let canvas = jsb.Node._createUIComponent('Canvas');
            let facade = canvas._native;
            const method = Object.getPrototypeOf(facade).getAlignCanvasWithScreen;
            check(call('facadeCall', () => method.call(facade)) === canvas.alignCanvasWithScreen, 'facade result');
            const backend = state.packets.Canvas?.backend.getAlignCanvasWithScreen.value || descriptor(cc.Canvas.prototype, 'alignCanvasWithScreen').get;
            const previous = descriptor(backend, 'apply'), order = [];
            Object.defineProperty(backend, 'apply', { configurable: true, get() { order.push('apply'); return function (target, args) {
                order.push('invoke'); check(this === backend && target === canvas && Array.isArray(args) && args.join(',') === '3,5', 'apply override args'); return 113;
            }; } });
            const borrowed = { get receiver() { order.push('receiver'); return canvas; } };
            check(call('facadeApplyOverride', () => method.call(borrowed, 3, 5)) === 113, 'apply override result');
            check(order.join(',') === 'apply,receiver,invoke', 'apply evaluation order'); cases.applyOrder = order.splice(0);
            Object.defineProperty(backend, 'apply', { configurable: true, get() { throw sentinel; } });
            const failed = attempt('facadeApplyError', () => method.call(borrowed)); check(failed.threw && failed.error === sentinel && order.length === 0, 'raw apply error');
            if (previous) Object.defineProperty(backend, 'apply', previous); else delete backend.apply;
            const create = Object.create;
            Object.create = function (proto) { if (proto === Object.getPrototypeOf(facade)) throw sentinel; return create(proto); };
            const failedCtor = attempt('createError', () => Reflect.apply(cc.Canvas.prototype._ctor, canvas, []));
            Object.create = create; check(failedCtor.threw && failedCtor.error === sentinel, 'actual Object.create error');
            canvas._destroyImmediate(); weak.push(new WeakRef(canvas)); canvas = facade = null;
            cases.opacity = true;
        } else {
            const node = new cc.Node('portable'); node.active = false;
            const value = node.addComponent(cc.UIOpacity); value.opacity = 67; check(value.opacity === 67, 'portable opacity');
            call('portableConstruct', () => { node.addComponent(cc.RenderRoot2D); }); node._destroyImmediate(); cases.opacity = true;
        }
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = weak.every(value => !value.deref()); check(collected, 'wrapper collection'); check(!state.probed, 'metadata not probed');
        if (override && direct) check(state.reads > 0, 'actual method.apply getter');
        check(!Object.hasOwn(jsb, 'NativeNodeRuntime') && !Object.hasOwn(jsb, 'ScriptComponent'), 'private types');
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, direct, cases, collected, getterNotProbed: !state.probed, observations }), marker + '.' + id + '.json');
        console.log('COMPONENT_CONSTRUCTORS ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
