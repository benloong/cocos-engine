function installObjectCommitObserver(override) {
    const setup = jsb.Node._installNativeShell;
    const state = globalThis.__objectCommitState = { packets: {}, assets: {}, reads: 0, colorWrites: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.objectDestruction?.commit) state.objectCommit = args[1].objectDestruction;
        if (args[1]?.assetServices) state.assetServices = args[1].assetServices;
        if (args[1]?.assetRuntime) state.assets[args[1].assetRuntime.name] = args[1].assetRuntime;
        if (args[1]?.materialRuntime) state.materialRuntime = args[1].materialRuntime;
        if (args[1]?.materialInstance?.runtime) state.instanceRuntime = args[1].materialInstance;
        if (args[1]?.materialAPI) state.materialAPI = args[1].materialAPI;
        if (args[1]?.assetInitialization) {
            state.asset = args[1].assetInitialization;
        }
        if (args[1]?.materialInitialization) state.materialCtor = args[1].materialInitialization;
        const material = args[1]?.materialSlots;
        if (material) {
            state.material = material;
            if (override) {
                const get = material.views.get;
                Object.defineProperty(material.views, 'get', { configurable: true, get() { ++state.reads; return get; } });
            }
        }
        if (args[1]?.backendFacade) state.spriteFacade = true;
        if (args[1]?.sprite) state.spriteConstructor = true;
        if (args[1]?.sprite) {
            state.sprite = args[1].sprite;
            if (override) {
                const has = state.sprite.initialized.has;
                Object.defineProperty(state.sprite.initialized, 'has', { configurable: true, get() { ++state.reads; return has; } });
            }
        }
        const packet = args[1]?.uiComponent;
        if (packet) {
            state.packets[packet.name] = packet;
            if (packet.renderer) {
                state.renderer = packet.renderer;
                if (override && !state.vectorWrites) {
                    state.vectorWrites = new WeakMap();
                    Object.defineProperty(packet.renderer.vec2.prototype, 'x', { configurable: true,
                        get() { return state.vectorWrites.get(this)?.at(-1); },
                        set(value) { const values = state.vectorWrites.get(this) || []; values.push(value); state.vectorWrites.set(this, values); },
                    });
                }
            }
            if (override && packet.valueTypes && !state.colorAdjusted) {
                state.colorAdjusted = true;
                const color = packet.valueTypes.color.prototype, desc = Object.getOwnPropertyDescriptor(color, 'r');
                Object.defineProperty(color, 'r', { ...desc, set(value) { ++state.colorWrites; this._data[0] = value; } });
            }
            if (override && packet.backend.getAlignCanvasWithScreen) {
                const method = packet.backend.getAlignCanvasWithScreen.value;
                Object.defineProperty(method, 'apply', { configurable: true,
                    get() { ++state.reads; return Function.prototype.apply; },
                });
            }
        }
        const before = state.reads, writes = state.colorWrites, result = Reflect.apply(setup, this, args);
        if (material) { state.materialFunctions = result || material.functions; state.view = result?.view || material.functions.view; }
        state.probed ||= state.reads !== before || state.colorWrites !== writes;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installObjectCommitFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = ['ON', 'BEFORE', 'OLD'].includes(mode), restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('OBJECT_COMMIT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'object-commit-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, weak = [], direct = typeof jsb.Node._createUIComponent === 'function';
        const state = globalThis.__objectCommitState, sentinel = Symbol('error'), descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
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
                check(cases.shapes[name] === (name === 'Sprite' ? native && !!state.spriteConstructor : ['ON', 'BEFORE', 'OLD'].includes(mode)), 'native constructor ' + name);
                if (value._native && value._native !== value) {
                    check(value._native.receiver === value, 'facade receiver ' + name);
                    const method = Object.getPrototypeOf(value._native).getEnabled;
                    if (method) check(method.length === 0 && method.name === '' && source(method) === (['ON', 'BEFORE', 'OLD'].includes(mode) && (name !== 'Sprite' || !!state.spriteFacade)), 'facade signature ' + name);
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
            check(access.configurable && access.enumerable && access.get.length === 0 && access.set.length === 1 && source(access.get) === ['ON', 'BEFORE', 'OLD'].includes(mode), 'opacity descriptor');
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
        const rgba = value => [value.r, value.g, value.b, value.a];
        const equal = (actual, expected, label) => check(JSON.stringify(actual) === JSON.stringify(expected), label);
        cases.valueShapes = [cc.Color.prototype.set, cc.Color.prototype.clone, cc.Color.fromUint32, cc.Rect.prototype.clone,
            descriptor(cc.Color.prototype, 'g').get, descriptor(cc.Color.prototype, 'g').set].map(source);
        check(cases.valueShapes.every(value => value === ['ON', 'BEFORE', 'OLD'].includes(mode)), 'value method implementations');
        check(cc.Color.prototype.set.length === 4 && cc.Color.fromUint32.length === 2 && cc.Rect.prototype.clone.length === 0, 'method lengths');
        let color = new cc.Color(1, 2, 3, 4);
        check(call('colorSet', () => color.set(-0.5, 2.5, 3.5, Infinity)) === color, 'set result');
        equal(rgba(color), [0, 2, 4, 255], 'clamp ties');
        const cloned = call('colorClone', () => color.clone());
        check(cloned !== color && cloned instanceof cc.Color && cloned._data !== color._data, 'clone identity'); equal(rgba(cloned), rgba(color), 'clone data');
        call('colorChannels', () => { color.r = 19; color.g = 23; color.b = 29; color.a = 31; });
        equal(call('colorRead', () => rgba(color)), [19, 23, 29, 31], 'channels');
        call('colorObject', () => color.set({ r: null, g: 71, b: undefined, a: null })); equal(rgba(color), [0, 71, 0, 255], 'nullish defaults');
        call('colorCopyData', () => color.set(cloned)); equal(rgba(color), [0, 2, 4, 255], 'data copy');
        const callable = function () {}; callable.r = 211; callable[Symbol.toPrimitive] = () => 17;
        call('colorCallable', () => color.set(callable)); equal(rgba(color), [17, 0, 0, 255], 'typeof callable');
        let failed = attempt('colorNull', () => color.set(null)); check(failed.threw && failed.error instanceof TypeError, 'null color error');
        failed = attempt('colorBigInt', () => color.set(1, 3n, 5, 7)); check(failed.threw && failed.error instanceof TypeError, 'bigint error'); equal(rgba(color), [1, 0, 0, 255], 'partial bigint write');
        const order = [], payload = { get _data() { order.push('source:data'); return null; }, get r() { order.push('r'); return 5; }, get g() { order.push('g'); throw sentinel; } };
        failed = attempt('colorRawError', () => color.set(payload)); check(failed.threw && failed.error === sentinel, 'raw channel error');
        equal(order.splice(0), ['source:data', 'r', 'g'], 'object order');
        const target = { get _data() { order.push('target:data'); return { get set() { order.push('set:get'); return function (value) { order.push('set:call'); check(value === cloned._data && this !== target, 'actual data method'); }; } }; } };
        check(call('colorBorrowSet', () => Reflect.apply(cc.Color.prototype.set, target, [cloned])) === target, 'borrowed set result');
        equal(order.splice(0), ['target:data', 'set:get', 'set:call'], 'borrowed data call');
        const packed = { [Symbol.toPrimitive](hint) { check(hint === 'number', 'bits conversion hint'); order.push('bits'); return 0x817f3f1f; } };
        const output = Object.fromEntries(['r', 'g', 'b', 'a'].map(name => [name, 0]));
        for (const name of ['r', 'g', 'b', 'a']) Object.defineProperty(output, name, { set(value) { order.push(name + ':' + value); } });
        check(call('colorFromBits', () => cc.Color.fromUint32(output, packed)) === output, 'from bits result');
        equal(order.splice(0), ['bits', 'r:31', 'g:63', 'b:127', 'a:129'], 'single conversion before writes');
        failed = attempt('bitsBigInt', () => cc.Color.fromUint32(output, 3n)); check(failed.threw && failed.error instanceof TypeError && order.length === 0, 'bigint bits before writes');
        failed = attempt('bitsRawError', () => cc.Color.fromUint32(output, { [Symbol.toPrimitive]() { throw sentinel; } })); check(failed.threw && failed.error === sentinel && order.length === 0, 'raw bits error');
        let rect = new cc.Rect(3, 5, 7, 11);
        const rectCopy = call('rectClone', () => rect.clone());
        check(rectCopy !== rect && rectCopy instanceof cc.Rect, 'rect clone identity'); equal([rectCopy.x, rectCopy.y, rectCopy.width, rectCopy.height], [3, 5, 7, 11], 'rect data');
        const rectFalsy = call('rectFalsy', () => Reflect.apply(cc.Rect.prototype.clone, { x: NaN, y: -0, width: null, height: undefined }, []));
        check([rectFalsy.x, rectFalsy.y, rectFalsy.width, rectFalsy.height].every(value => Object.is(value, 0)), 'rect truthy defaults');
        const inner = { x: 13, y: 17, width: 19, height: 23 };
        const rectObject = call('rectObject', () => Reflect.apply(cc.Rect.prototype.clone, { x: inner, y: 2, width: 3, height: 4 }, []));
        equal([rectObject.x, rectObject.y, rectObject.width, rectObject.height], [13, 17, 19, 23], 'rect object constructor overload');
        const rectCallable = call('rectCallable', () => Reflect.apply(cc.Rect.prototype.clone, { x: callable, y: 2, width: 3, height: 4 }, []));
        check(rectCallable.x === callable && rectCallable.width === 3, 'rect callable scalar');
        failed = attempt('rectRawError', () => Reflect.apply(cc.Rect.prototype.clone, { get x() { throw sentinel; } }, [])); check(failed.threw && failed.error === sentinel, 'rect raw getter');
        const colorParent = Object.getPrototypeOf(cc.Color), rectParent = Object.getPrototypeOf(cc.Rect);
        function ColorParent() { order.push(new.target === cc.Color ? 'color:target' : 'bad'); return Object.create(cc.Color.prototype); }
        function RectParent() { order.push(new.target === cc.Rect ? 'rect:target' : 'bad'); return Object.create(cc.Rect.prototype); }
        Object.setPrototypeOf(cc.Color, ColorParent); Object.setPrototypeOf(cc.Rect, RectParent);
        const colorSuper = call('colorSuper', () => color.clone()), rectSuper = call('rectSuper', () => rect.clone());
        Object.setPrototypeOf(cc.Color, colorParent); Object.setPrototypeOf(cc.Rect, rectParent);
        equal(order.splice(0), ['color:target', 'rect:target'], 'actual new target'); check(colorSuper instanceof cc.Color && rectSuper instanceof cc.Rect, 'custom super shape');
        const primitives = [7, 11n, Symbol('receiver'), true, 'receiver'];
        const prototypes = [Number.prototype, BigInt.prototype, Symbol.prototype, Boolean.prototype, String.prototype];
        for (let i = 0; i < primitives.length; ++i) {
            const primitive = primitives[i], proto = prototypes[i], previous = descriptor(proto, '_data'), bytes = new Uint8ClampedArray(4);
            Object.defineProperty(proto, '_data', { configurable: true, get() { 'use strict'; check(this === primitive, 'strict data getter receiver'); return bytes; } });
            check(call('primitiveSet:' + typeof primitive, () => Reflect.apply(cc.Color.prototype.set, primitive, [13, 17, 19, 23])) === primitive, 'strict set return');
            check(call('primitiveGet:' + typeof primitive, () => Reflect.apply(descriptor(cc.Color.prototype, 'g').get, primitive, [])) === 17, 'strict channel get');
            call('primitiveChannel:' + typeof primitive, () => Reflect.apply(descriptor(cc.Color.prototype, 'g').set, primitive, [29]));
            check(bytes[1] === 29, 'strict channel set');
            if (previous) Object.defineProperty(proto, '_data', previous); else delete proto._data;
        }
        const globalData = descriptor(globalThis, '_data'), globalX = descriptor(globalThis, 'x');
        Object.defineProperty(globalThis, '_data', { configurable: true, get() { throw sentinel; } });
        Object.defineProperty(globalThis, 'x', { configurable: true, get() { throw sentinel; } });
        for (const receiver of [null, undefined]) {
            failed = attempt('nullSet:' + receiver, () => Reflect.apply(cc.Color.prototype.set, receiver, [])); check(failed.threw && failed.error instanceof TypeError, 'strict null set');
            failed = attempt('nullGet:' + receiver, () => Reflect.apply(descriptor(cc.Color.prototype, 'g').get, receiver, [])); check(failed.threw && failed.error instanceof TypeError, 'strict null get');
            failed = attempt('nullRect:' + receiver, () => Reflect.apply(cc.Rect.prototype.clone, receiver, [])); check(failed.threw && failed.error instanceof TypeError, 'strict null rect');
        }
        if (globalData) Object.defineProperty(globalThis, '_data', globalData); else delete globalThis._data;
        if (globalX) Object.defineProperty(globalThis, 'x', globalX); else delete globalThis.x;
        if (direct) {
            let camera = jsb.Node._createUIComponent('Camera'), rich = jsb.Node._createUIComponent('RichText');
            check(camera._colorValue instanceof cc.Color && camera._rectValue instanceof cc.Rect && camera._lastViewport instanceof cc.Rect && camera._rectValue !== camera._lastViewport, 'camera views');
            check(rich._fontColor instanceof cc.Color && rich._isSystemFontUsed && !rich._listening, 'rich text views');
            cases.cameraDefaults = [camera._lastColor, ...rgba(camera._colorValue), camera._rectValue.x, camera._rectValue.y, camera._rectValue.width, camera._rectValue.height];
            cases.richDefaults = rgba(rich._fontColor);
            const setDesc = descriptor(cc.Color.prototype, 'set'), fromDesc = descriptor(cc.Color, 'fromUint32');
            const last = descriptor(camera, '_lastColor'); let bits;
            Object.defineProperty(camera, '_lastColor', { configurable: true, get() { order.push('bits:get'); return bits; }, set(value) { order.push('bits:set'); bits = value; } });
            Object.defineProperty(cc.Color, 'fromUint32', { configurable: true, get() { order.push('from:get'); return function (out, value) {
                order.push('from:call'); check(this === cc.Color, 'static this'); return Reflect.apply(fromDesc.value, this, [out, value]);
            }; } });
            Object.defineProperty(cc.Color.prototype, 'set', { configurable: true, get() { order.push('set:get'); return function (...args) {
                order.push('set:call'); check(args.length === 1 && args[0] === undefined && this instanceof cc.Color, 'constructor set args'); return Reflect.apply(setDesc.value, this, args);
            }; } });
            call('cameraSelections', () => Reflect.apply(cc.Camera.prototype._ctor, camera, []));
            equal(order.splice(0), ['bits:set', 'from:get', 'set:get', 'set:call', 'bits:get', 'from:call'], 'camera evaluation order');
            const previousColor = camera._colorValue;
            Object.defineProperty(cc.Color.prototype, 'set', { configurable: true, get() { order.push('set:error'); throw sentinel; } });
            failed = attempt('cameraSetError', () => Reflect.apply(cc.Camera.prototype._ctor, camera, []));
            check(failed.threw && failed.error === sentinel && camera._colorValue === previousColor, 'partial camera construction');
            equal(order.splice(0), ['bits:set', 'from:get', 'set:error'], 'camera failed selection');
            Object.defineProperty(cc.Color.prototype, 'set', setDesc); Object.defineProperty(cc.Color, 'fromUint32', fromDesc); Object.defineProperty(camera, '_lastColor', last);
            const arrayType = globalThis.Uint8ClampedArray;
            globalThis.Uint8ClampedArray = function () { throw sentinel; };
            failed = attempt('cameraArrayError', () => Reflect.apply(cc.Camera.prototype._ctor, camera, []));
            globalThis.Uint8ClampedArray = arrayType; check(failed.threw && failed.error === sentinel, 'actual array constructor');
            camera._destroyImmediate(); rich._destroyImmediate(); weak.push(new WeakRef(camera), new WeakRef(rich)); camera = rich = null;
        }
        if (direct) {
            const renderer = state.renderer;
            for (const [name, type] of [['Label', 0], ['Graphics', 1], ['Mask', 1]]) {
                let value = call('rendererFactory:' + name, () => jsb.Node._createUIComponent(name));
                const entity = value._renderEntity;
                check(entity._renderEntityType === type && entity._dynamicDrawInfoArr.length === 0 && entity._node === null && entity._renderTransform === null, 'entity defaults ' + name);
                check(entity._enabled === false && entity._colorDirty && !entity._useLocal && entity._maskMode === 0, 'entity flags');
                const views = [entity._uint32SharedBuffer, entity._uint8SharedBuffer, entity._boolSharedBuffer];
                equal(views.map(view => [view.byteOffset, view.length]), [[0, 1], [4, 6], [10, 1]], 'buffer layout');
                check(views[0].buffer === views[1].buffer && views[1].buffer === views[2].buffer, 'shared buffer identity');
                const nativeEntity = descriptor(Object.getPrototypeOf(entity), '_nativeObj');
                check(nativeEntity.value === jsb.Node._componentBindingInfo(value).entity && !nativeEntity.writable && !nativeEntity.configurable && !nativeEntity.enumerable, 'native entity identity');
                check(value._materials.length === 0 && value._materialInstances.length === 0 && value._renderFlag && value._dirtyVersion === -1, 'renderer fields');
                if (name === 'Label') {
                    check(value._shadowOffset instanceof cc.Vec2 && value._shadowOffset.x === 2 && value._shadowOffset.y === 2 && value._outlineColor !== value._shadowColor && value._cacheMode === 0, 'label fields');
                    if (state.vectorWrites) equal(state.vectorWrites.get(value._shadowOffset), [2], 'single constructor field write');
                }
                if (name === 'Graphics') check(value._strokeColor !== value._fillColor && value._mask === null && !value._nativeDestroyed, 'graphics fields');
                if (name === 'Mask') {
                    const field = descriptor(value, '_type'); check(field.enumerable && field.configurable && source(field.get) === ['ON', 'BEFORE', 'OLD'].includes(mode), 'mask field');
                    const fake = { _native: null }; check(call('maskBorrowGet', () => Reflect.apply(field.get, fake, [])) === 0, 'mask fallback');
                    call('maskBorrowSet', () => Reflect.apply(field.set, fake, [3]));
                }
                call('sharedBuffer:' + name, () => entity.initSharedBuffer());
                value._destroyImmediate(); weak.push(new WeakRef(value), new WeakRef(entity)); value = null;
            }
            if (renderer) {
                let graphics = jsb.Node._createUIComponent('Graphics');
                const entity = graphics._renderEntity, proto = renderer.entity.prototype, shared = descriptor(proto, 'initSharedBuffer');
                define(proto, 'initSharedBuffer', { configurable: true, get() { order.push('buffer:get'); return function () { order.push('buffer:call'); return Reflect.apply(shared.value, this, []); }; } });
                call('entityMethodSelection', () => Reflect.apply(cc.Graphics.prototype._ctor, graphics, []));
                equal(order.splice(0), ['buffer:get', 'buffer:call'], 'actual shared method'); define(proto, 'initSharedBuffer', shared);
                const u32 = globalThis.Uint32Array, u8 = globalThis.Uint8Array;
                globalThis.Uint32Array = function (...args) { order.push(['u32', args[1], args[2]]); return Reflect.construct(u32, args); };
                globalThis.Uint8Array = function (...args) { order.push(['u8', args[1], args[2]]); return Reflect.construct(u8, args); };
                call('arrayConstructors', () => entity.initSharedBuffer());
                globalThis.Uint32Array = u32; globalThis.Uint8Array = u8;
                equal(order.splice(0), [['u32', 0, 1], ['u8', 4, 6], ['u8', 10, 1]], 'actual view constructors');
                const reflectConstruct = Reflect.construct, markerEntity = {};
                Reflect.construct = function (target, args, newTarget) {
                    check(this === Reflect && target === renderer.entity && args[0] === 1 && newTarget.name === 'BoundRenderEntity', 'actual entity construct');
                    order.push('construct'); return markerEntity;
                };
                call('constructOverride', () => Reflect.apply(cc.Graphics.prototype._ctor, graphics, []));
                Reflect.construct = reflectConstruct; check(graphics._renderEntity === markerEntity, 'custom entity result'); equal(order.splice(0), ['construct'], 'construct selection');
                let mask = jsb.Node._createUIComponent('Mask'); const defineProperty = Object.defineProperty;
                Object.defineProperty = function (target, name, property) { if (target === mask && name === '_type') throw sentinel; return defineProperty(target, name, property); };
                const failed = attempt('maskDefinitionError', () => Reflect.apply(cc.Mask.prototype._ctor, mask, []));
                Object.defineProperty = defineProperty; check(failed.threw && failed.error === sentinel && !mask._nativeDestroyed, 'mask partial initialization');
                graphics._destroyImmediate(); mask._destroyImmediate(); weak.push(new WeakRef(graphics), new WeakRef(mask)); graphics = mask = null;
            }
            cases.renderers = true;
        }
        if (direct) {
            let sprite = call('spriteFactory', () => new cc.Sprite()), center = sprite._fillCenter, facade = sprite._native;
            const ctor = cc.Sprite.prototype._ctor, frame = descriptor(sprite, '_spriteFrame');
            check(sprite._fillCenterView === center && center instanceof cc.Vec2 && facade.receiver === sprite && frame.enumerable && frame.configurable, 'sprite initialization');
            check(source(ctor) === native && source(cc.Sprite.prototype._bindFillCenter) === native && source(cc.Sprite.prototype._releaseFillCenterView) === native && source(frame.get) === native, 'sprite native kernels');
            sprite.playerField = 157;
            call('spriteRepeat', () => Reflect.apply(ctor, sprite, []));
            check(sprite._fillCenter === center && sprite._native === facade && sprite.playerField === 157, 'repeat identity');
            const bindingInfo = descriptor(jsb.Node, '_componentBindingInfo');
            define(jsb.Node, '_componentBindingInfo', { configurable: true, value() { throw sentinel; } });
            call('repeatBeforeInfo', () => Reflect.apply(ctor, sprite, [])); define(jsb.Node, '_componentBindingInfo', bindingInfo);
            call('centerX', () => { center.x = 0.25; }); call('centerY', () => { center.y = 0.75; });
            equal(call('centerRead', () => [center.x, center.y]), [0.25, 0.75], 'native center values');
            const getX = descriptor(center, 'x').get, setX = descriptor(center, 'x').set;
            check(call('centerArrowGet', () => Reflect.apply(getX, {}, [])) === 0.25, 'arrow getter receiver ignored');
            call('centerArrowSet', () => Reflect.apply(setX, {}, [0.5])); check(center.x === 0.5, 'arrow setter receiver ignored');
            call('centerRelease', () => sprite._releaseFillCenterView());
            check(sprite._fillCenterView === null && descriptor(center, 'x').writable && !descriptor(center, 'x').get, 'snapshot descriptors');
            equal([center.x, center.y], [0.5, 0.75], 'snapshot values');
            check(call('centerRebind', () => sprite._bindFillCenter()) === center, 'rebind identity');
            const replacement = new cc.Vec2(0.125, 0.875); sprite._fillCenter = replacement;
            call('centerReplace', () => sprite._bindFillCenter());
            check(sprite._fillCenterView === replacement && descriptor(center, 'x').writable, 'replacement releases old view');
            const fake = { _native: null };
            check(call('frameBorrowGet', () => Reflect.apply(frame.get, fake, [])) === null, 'frame fallback');
            call('frameBorrowSet', () => Reflect.apply(frame.set, fake, [sentinel]));
            const selectedFrame = {}, frameOwner = { _native: { getFrame() { order.push('get'); return selectedFrame; }, setFrame(value) { check(value === selectedFrame, 'frame value'); order.push('set'); } } };
            check(call('frameSelectedGet', () => Reflect.apply(frame.get, frameOwner, [])) === selectedFrame, 'selected frame getter');
            call('frameSelectedSet', () => Reflect.apply(frame.set, frameOwner, [selectedFrame])); equal(order.splice(0), ['get', 'set'], 'selected frame methods');
            const local = { _native: null, _fillCenter: new cc.Vec2(3, 5), _fillCenterView: null, _releaseFillCenterView: cc.Sprite.prototype._releaseFillCenterView };
            let view = call('localBind', () => Reflect.apply(cc.Sprite.prototype._bindFillCenter, local, []));
            call('localX', () => { view.x = 7; }); call('localY', () => { view.y = 11; });
            equal(call('localRead', () => [view.x, view.y]), [7, 11], 'local cached coordinates');
            call('localRelease', () => Reflect.apply(cc.Sprite.prototype._releaseFillCenterView, local, []));
            equal([view.x, view.y], [7, 11], 'local snapshot'); view = null;
            const selectedBackend = { getFillCenterX() { order.push('x'); return 13; }, getFillCenterY() { order.push('y'); return 17; } };
            define(selectedBackend, 'setFillCenter', { get() { order.push('method'); return function (x, y) { check(this === selectedBackend && x === sentinel && y === 17, 'selected center args'); order.push('set'); throw sentinel; }; } });
            const selectedOwner = { _native: selectedBackend, _fillCenter: new cc.Vec2(), _fillCenterView: null, _releaseFillCenterView: cc.Sprite.prototype._releaseFillCenterView };
            const selectedCenter = call('selectedCenterBind', () => Reflect.apply(cc.Sprite.prototype._bindFillCenter, selectedOwner, [])); order.length = 0;
            const failedCenter = attempt('centerSetterError', () => { selectedCenter.x = sentinel; });
            check(failedCenter.threw && failedCenter.error === sentinel, 'raw center setter error'); equal(order.splice(0), ['method', 'y', 'set'], 'method before opposite coordinate');
            selectedOwner._native = null;
            check(call('centerCacheAfterError', () => selectedCenter.x) === sentinel, 'cache updated before failed setter');
            const defineProperties = descriptor(Object, 'defineProperties'), savedDefine = Object.defineProperties;
            const selectedX = descriptor(selectedCenter, 'x').get;
            define(selectedCenter, 'x', { configurable: true, get() { order.push('x'); return selectedX(); } });
            define(Object, 'defineProperties', { configurable: true, get() { order.push('define:get'); return function (...args) { order.push('define:call'); return Reflect.apply(savedDefine, Object, args); }; } });
            call('releaseSelection', () => Reflect.apply(cc.Sprite.prototype._releaseFillCenterView, selectedOwner, []));
            define(Object, 'defineProperties', defineProperties);
            equal(order.splice(0), ['define:get', 'x', 'define:call'], 'release callee before coordinate reads');
            if (state.sprite) {
                const fake = {}, assign = Object.assign;
                Object.assign = function (target, source) { check(target === fake && source === state.sprite.calls, 'actual borrowed assign'); order.push('assign'); return assign(target, source); };
                call('spriteBorrow', () => Reflect.apply(ctor, fake, [])); Object.assign = assign;
                equal(order.splice(0), ['assign'], 'borrowed assign call'); check(typeof fake.getNode === 'function' && !Object.hasOwn(fake, '_id'), 'borrowed sprite methods');
                sprite._releaseFillCenterView(); state.sprite.initialized.delete(sprite);
                const create = Object.create;
                Object.create = function (proto) { if (proto === state.sprite.methods) throw sentinel; return create(proto); };
                const failed = attempt('spriteCreateError', () => Reflect.apply(ctor, sprite, [])); Object.create = create;
                check(failed.threw && failed.error === sentinel && state.sprite.initialized.has(sprite), 'dedup before partial failure');
                call('spriteAfterError', () => Reflect.apply(ctor, sprite, [])); check(sprite._native === facade, 'failed initialized object not reconstructed');
            }
            sprite._destroyImmediate(); weak.push(new WeakRef(sprite)); sprite = center = facade = null;
            (() => {
                const owner = new cc.Sprite(), view = owner._fillCenter, cached = descriptor(view, 'x').get;
                weak.push(new WeakRef(owner), new WeakRef(view), new WeakRef(cached)); owner._destroyImmediate();
            })();
            cases.sprite = true;
        }
        if (state.materialFunctions) {
            const functions = state.materialFunctions, views = state.material.views;
            cases.materialNative = Object.values(functions).map(value => source(value));
            check(cases.materialNative.every(value => value === ['ON', 'BEFORE', 'OLD'].includes(mode)), 'material kernel signatures');
            check(functions.bind.name === 'bindNativeMaterialSlots' && functions.sync.length === 1 && functions.release.length === 1, 'material function names/lengths');
            const materialA = { id: 'a' }, materialB = { id: 'b' }, foreign = {};
            const old = { parent: materialA }, alias = { parent: materialA }, foreignInstance = { parent: materialB, _owner: foreign, _subModelIdx: 17 };
            let nativeShared = [materialA, materialB], nativeInstances = [alias, alias];
            const backend = {
                getSharedMaterialCount() { order.push('shared:count'); return nativeShared.length; },
                getMaterialInstanceCount() { order.push('instance:count'); return nativeInstances.length; },
                getMaterialInstanceSlot(i) { order.push('instance:' + i); return nativeInstances[i] ?? null; },
                getSharedMaterial(i) { order.push('shared:' + i); return nativeShared[i] ?? null; },
                setMaterial(value) { order.push('custom:' + (value?.id ?? 'null')); },
                setSharedMaterial(value, i) { order.push('set:' + i + ':' + (value?.id ?? 'null')); },
                writeMaterialSlot(shared, i, value) { check(shared === false, 'instance slot kind'); order.push('write:' + i); },
                resizeMaterials(size) { check(size === 0, 'release size'); order.push('resize'); },
            };
            let owner = { _native: backend, _materials: [], _materialInstances: [old], _customMaterial: materialA };
            old._owner = owner; old._subModelIdx = 0;
            call('materialSync', () => functions.sync(owner));
            equal(order.splice(0), ['shared:count', 'instance:count', 'instance:0', 'instance:1', 'shared:0', 'shared:1'], 'sync native order');
            check(old._owner === null && owner._materialInstances[0] === alias && owner._materialInstances[1] === alias && alias._owner === owner && alias._subModelIdx === 0, 'alias initial slot');
            nativeInstances = [null, alias]; call('materialAliasMove', () => functions.sync(owner)); order.length = 0;
            check(owner._materialInstances[0] === null && alias._owner === owner && alias._subModelIdx === 1, 'alias callback migration');
            nativeInstances = [null, foreignInstance]; call('materialForeign', () => functions.sync(owner)); order.length = 0;
            check(alias._owner === null && foreignInstance._owner === foreign && foreignInstance._subModelIdx === 17, 'foreign ownership preserved');
            nativeInstances = []; call('materialShrink', () => functions.sync(owner)); order.length = 0;
            check(owner._materialInstances.length === 0 && foreignInstance._owner === foreign, 'shrink without foreign detachment');
            nativeShared = [null, materialB, null]; owner._materials = new Array(3); owner._materials[1] = materialB;
            call('materialHoles', () => functions.sync(owner)); order.length = 0;
            check(owner._materials.length === 3 && !Object.hasOwn(owner._materials, 0) && !Object.hasOwn(owner._materials, 2), 'null native slots preserve holes');
            owner._materials = [materialA, materialB]; owner._materialInstances = [alias]; owner._customMaterial = materialA;
            nativeShared = [materialA, materialB]; nativeInstances = [alias];
            call('materialBind', () => functions.bind(owner));
            equal(order.splice(0), ['custom:a', 'set:1:b', 'write:0', 'shared:count', 'instance:count', 'instance:0', 'shared:0', 'shared:1'], 'bind snapshot order');
            check(alias._owner === owner && alias._subModelIdx === 0, 'bind owner');
            const max = Math.max; Math.max = function (a, b) { order.push('max'); return max(a, b); };
            call('materialMath', () => functions.sync(owner)); Math.max = max;
            equal(order.splice(0), ['shared:count', 'instance:count', 'max', 'instance:0', 'max', 'shared:0', 'shared:1'], 'actual Math.max per condition');
            const slots = owner._materials, instances = owner._materialInstances;
            const bindingA = { owner }, bindingB = { owner }; views.set(slots, bindingA); views.set(instances, bindingB);
            call('materialRelease', () => functions.release(owner));
            check(bindingA.owner === null && bindingB.owner === null && alias._owner === null && slots.length === 0 && instances.length === 0, 'release aliases and arrays'); equal(order.splice(0), ['resize'], 'release native call');
            const instance = { parent: materialA, _owner: owner, _subModelIdx: 0 };
            owner._materials = [materialA]; owner._materialInstances = [instance]; const binding = { owner }; views.set(owner._materials, binding);
            const resize = backend.resizeMaterials; backend.resizeMaterials = function () { throw sentinel; };
            let failed = attempt('materialReleaseError', () => functions.release(owner)); backend.resizeMaterials = resize;
            check(failed.threw && failed.error === sentinel && instance._owner === null && binding.owner === null && owner._materials.length === 1 && owner._materialInstances.length === 1, 'release partial state');
            const bad = { get _owner() { order.push('owner'); throw sentinel; } };
            owner._materialInstances = { [Symbol.iterator]() { let first = true; return { next() { if (first) { first = false; return { value: bad, done: false }; } return { done: true }; }, return() { order.push('return'); return { done: true }; } }; } };
            failed = attempt('materialIteratorError', () => functions.release(owner));
            check(failed.threw && failed.error === sentinel, 'raw iterator error'); equal(order.splice(0), ['owner', 'return'], 'iterator close');
            const noBackend = { _native: null, _materials: [materialA], _materialInstances: [] };
            call('materialNullRelease', () => functions.release(noBackend)); check(noBackend._materials.length === 0, 'null backend release');
            const lengths = [], sharedTarget = [], instanceTarget = [];
            const traced = { _native: null, get _materials() { lengths.push('shared:get'); return sharedTarget; }, get _materialInstances() { lengths.push('instance:get'); return instanceTarget; } };
            call('materialArraySelection', () => functions.release(traced));
            equal(lengths, ['shared:get', 'instance:get', 'instance:get', 'shared:get', 'instance:get'], 'chained assignment selection');
            owner = null; cases.materials = true;
            let parentMaterial = new cc.Material(), realRenderer = new cc.Sprite();
            realRenderer._native.setSharedMaterial(parentMaterial, 0, true);
            let realInstance = realRenderer._native.getMaterialInstance(0);
            const realOwner = { _native: { getSharedMaterialCount: () => 1, getMaterialInstanceCount: () => 1, getSharedMaterial: () => parentMaterial, getMaterialInstanceSlot: () => realInstance, resizeMaterials() {} }, _materials: [], _materialInstances: [] };
            call('materialRealSync', () => functions.sync(realOwner));
            check(call('materialRealParent', () => realInstance.parent) === parentMaterial && call('materialRealOwner', () => realInstance.owner) === realOwner, 'real instance parent/owner');
            call('materialRealRelease', () => functions.release(realOwner)); check(realInstance.owner === null, 'real instance released');
            realRenderer._destroyImmediate(); parentMaterial._destroyImmediate(); realInstance = parentMaterial = realRenderer = null;
            (() => {
                const owner = { _native: null, _materials: [], _materialInstances: [] }, binding = { owner };
                views.set(owner._materials, binding); weak.push(new WeakRef(owner), new WeakRef(owner._materials), new WeakRef(binding)); functions.release(owner);
            })();
        }
        if (state.view) {
            const a = { id: 'a' }, b = { id: 'b' }, first = { parent: a }, second = { parent: b };
            let shared = [], instances = [], writes = [];
            const backend = {
                getSharedMaterialCount: () => shared.length, getMaterialInstanceCount: () => instances.length,
                getSharedMaterial: i => shared[i] ?? null, getMaterialInstanceSlot: i => instances[i] ?? null,
                writeMaterialSlot(kind, i, value) { writes.push(['write', kind, i, value?.id ?? null]); const slots = kind ? shared : instances; if (slots.length <= i) slots.length = i + 1; slots[i] = value; },
                resizeMaterialArray(kind, size) { writes.push(['resize', kind, size]); (kind ? shared : instances).length = size; },
                resizeMaterials(size) { shared.length = instances.length = size; },
            };
            let owner = { _native: backend, _materials: [], _materialInstances: [] };
            let sharedView = call('viewCreateShared', () => state.view(owner, true)), view = call('viewCreateInstances', () => state.view(owner, false));
            check(Array.isArray(sharedView) && Array.isArray(view) && sharedView !== owner._materials && view !== owner._materialInstances, 'array proxy shape');
            check(call('viewIdentity', () => state.view(owner, true)) === sharedView, 'stable shared view');
            call('viewIndex', () => { sharedView[0] = a; }); check(shared[0] === a, 'shared write');
            call('viewPush', () => sharedView.push(b)); check(shared[1] === b && shared.length === 2, 'push resize');
            call('viewSplice', () => sharedView.splice(0, 1)); check(shared[0] === b && shared.length === 1, 'splice publication');
            const before = writes.length;
            call('viewNonIndices', () => { sharedView['01'] = a; sharedView['-0'] = b; sharedView['4294967295'] = a; sharedView[Symbol.for('material:key')] = b; });
            check(writes.length === before, 'noncanonical keys ignored');
            call('viewDefineInstance', () => Object.defineProperty(view, '0', { configurable: true, enumerable: true, writable: true, value: first }));
            check(instances[0] === first && first._owner === owner && first._subModelIdx === 0, 'instance descriptor write');
            call('viewAlias', () => { view[1] = first; }); check(first._subModelIdx === 0, 'alias callback retained');
            call('viewDeleteAlias', () => { delete view[0]; }); check(first._owner === owner && first._subModelIdx === 1 && instances[0] === null, 'delete moves callback slot');
            call('viewReplaceInstance', () => { view[1] = second; }); check(first._owner === null && second._owner === owner && second._subModelIdx === 1, 'replace owner transition');
            call('viewTruncate', () => { view.length = 0; }); check(second._owner === null && instances.length === 0, 'truncate detaches instance');
            const size = writes.length; check(call('viewDeleteAbsent', () => Reflect.deleteProperty(view, '7')) && writes.length === size, 'missing delete no publish');
            call('viewReadonly', () => Object.defineProperty(sharedView, '0', { configurable: false, writable: false, value: b }));
            const readonlyWrites = writes.length;
            check(!call('viewDefineRejected', () => Reflect.defineProperty(sharedView, '0', { value: a })) && !call('viewDeleteRejected', () => Reflect.deleteProperty(sharedView, '0')) && writes.length === readonlyWrites, 'failed reflection does not publish');
            owner._materials = [];
            const staleWrites = writes.length; call('viewStale', () => { sharedView[1] = a; }); check(writes.length === staleWrites, 'replaced array does not publish');
            state.materialFunctions.release(owner);
            const detachedWrites = writes.length; call('viewDetached', () => { view[0] = first; }); check(writes.length === detachedWrites && first._owner === null, 'released view does not republish');
            owner = sharedView = view = null;
            (() => { const owner = { _native: null, _materials: [], _materialInstances: [] }, view = state.view(owner, false); weak.push(new WeakRef(owner), new WeakRef(view)); state.materialFunctions.release(owner); })();
            cases.view = true;
        }
        if (direct) {
            let parent = new cc.Material(), renderer = new cc.Sprite();
            call('apiSetShared', () => renderer.setSharedMaterial(parent, 0)); check(call('apiGetShared', () => renderer.getSharedMaterial()) === parent, 'public shared material');
            const instance = call('apiColdInstance', () => renderer.getMaterialInstance());
            check(instance && instance.parent === parent && call('apiCachedInstance', () => renderer.getMaterialInstance()) === instance, 'public instance identity');
            check(call('apiRenderMaterial', () => renderer.getRenderMaterial()) === instance, 'render material');
            const shared = call('apiSharedView', () => renderer.sharedMaterials); check(Array.isArray(shared) && call('apiSharedIdentity', () => renderer.sharedMaterials) === shared, 'public shared array identity');
            const values = call('apiInstanceView', () => renderer.materials); check(values[0] === instance && instance.owner === renderer, 'public instance view');
            call('apiSetInstances', () => { renderer.materials = [instance]; }); check(renderer.getMaterialInstance() === instance, 'instance array replacement');
            call('apiSetSharedArray', () => { renderer.sharedMaterials = []; }); check(renderer.sharedMaterials.length === 0 && instance.owner === null, 'shared array shrink');
            const proto = state.materialAPI?.prototype || cc.UIRenderer.prototype;
            const fallback = Object.create(proto), base = state.materialAPI?.base;
            fallback._native = null;
            if (base) {
                const names = ['getSharedMaterial', 'setSharedMaterial', 'getMaterialInstance', 'setMaterialInstance', 'getRenderMaterial'], saved = names.map(name => descriptor(base, name));
                for (const name of names) define(base, name, { configurable: true, value(...args) { check(this === fallback, 'fallback receiver'); order.push([name, ...args]); return name.startsWith('get') ? sentinel : 113; } });
                check(call('apiFallbackShared', () => fallback.getSharedMaterial()) === sentinel, 'fallback shared return');
                check(call('apiFallbackSet', () => fallback.setSharedMaterial(null, 2)) === undefined, 'fallback void return');
                check(call('apiFallbackInstance', () => fallback.getMaterialInstance()) === sentinel, 'fallback instance');
                call('apiFallbackInstanceSet', () => fallback.setMaterialInstance(null));
                check(call('apiFallbackRender', () => fallback.getRenderMaterial()) === sentinel, 'fallback render');
                equal(order.splice(0), [['getSharedMaterial', 0], ['setSharedMaterial', null, 2, false], ['getMaterialInstance', 0], ['setMaterialInstance', null, 0], ['getRenderMaterial', 0]], 'default args/fallback order');
                names.forEach((name, i) => { if (saved[i]) define(base, name, saved[i]); else delete base[name]; });
            }
            renderer._destroyImmediate(); parent._destroyImmediate(); weak.push(new WeakRef(renderer)); renderer = parent = null;
            cases.api = true;
        }
        if (state.asset) {
            (() => {
            const assetCtor = jsb.Asset.prototype._ctor, materialCtor = jsb.Material.prototype._ctor, instanceCtor = jsb.MaterialInstance.prototype._ctor;
            cases.assetNative = [assetCtor, materialCtor, instanceCtor].map(source);
            check(cases.assetNative.every(value => value === ['ON', 'BEFORE', 'OLD'].includes(mode)), 'asset constructor signatures');
            check(assetCtor.length === 0 && materialCtor.length === 0 && instanceCtor.length === 1, 'asset constructor lengths');
            const asset = call('assetDirect', () => new cc.Asset()), material = call('materialDirect', () => new cc.Material());
            const instance = call('instanceDirect', () => new jsb.MaterialInstance({ parent: material }));
            check(asset.loaded && asset._ref === 0 && Object.getPrototypeOf(asset._callbackTable) === null && Object.keys(asset._callbackTable).length === 0 && asset._file === null, 'asset fields');
            check(material._props.length === 0 && Array.isArray(material._passes) && material._isCtorCalled, 'material fields');
            check(instance.parent === material && instance.owner === null && instance._subModelIdx === 0 && Array.isArray(instance._passes), 'instance defaults');
            const fake = { _registerPassesUpdatedListener() { order.push('passes'); }, _registerListeners() { order.push('listeners'); }, getPasses() { order.push('getPasses'); return sentinel; } };
            const info = { get parent() { order.push('parent'); return asset; }, get owner() { order.push('owner'); return material; }, get subModelIdx() { order.push('index'); return 7; } };
            call('instanceInfo', () => instanceCtor.call(fake, info));
            equal(order.splice(0), ['passes', 'listeners', 'parent', 'owner', 'index', 'getPasses'], 'instance initialization order');
            check(fake._parent === asset && fake._owner === material && fake._subModelIdx === 7 && fake._passes === sentinel, 'instance explicit fields');
            const partial = { _registerPassesUpdatedListener() { throw sentinel; } };
            let failed = attempt('materialPartialError', () => materialCtor.call(partial));
            check(failed.threw && failed.error === sentinel && Array.isArray(partial._props) && Array.isArray(partial._passes) && !Object.hasOwn(partial, '_isCtorCalled'), 'material registration partial state');
            const stopped = { loaded: false }; Object.defineProperty(stopped, '_ref', { value: 17, writable: false });
            failed = attempt('assetReadonly', () => assetCtor.call(stopped));
            check(failed.threw && failed.error instanceof TypeError && stopped.loaded && stopped._ref === 17 && !Object.hasOwn(stopped, '__nativeRefs'), 'asset readonly partial state');
            check(descriptor(state.asset.utilities, 'createMap').configurable === false, 'module map binding remains immutable');
            const objectCreate = Object.create, mapOrder = [];
            Object.create = function(proto) { check(proto === null, 'map null prototype'); return new Proxy({}, { set(target, name, value) { mapOrder.push('set:' + name); target[name] = value; return true; }, deleteProperty(target, name) { mapOrder.push('delete:' + name); return delete target[name]; } }); };
            try { call('assetObjectCreate', () => assetCtor.call(fake)); } finally { Object.create = objectCreate; }
            equal(mapOrder, ['set:.', 'set:/', 'delete:.', 'delete:/'], 'map dictionary operation order');
            const mapFailure = {};
            Object.create = () => new Proxy({}, { deleteProperty() { return false; } });
            try { failed = attempt('assetMapDeleteError', () => assetCtor.call(mapFailure)); } finally { Object.create = objectCreate; }
            check(failed.threw && failed.error instanceof TypeError && mapFailure.loaded && mapFailure.__editorExtras__.editorOnly && !Object.hasOwn(mapFailure, '_callbackTable') && !Object.hasOwn(mapFailure, '_file'), 'map delete partial state');
            const apply = descriptor(assetCtor, 'apply');
            define(assetCtor, 'apply', { configurable: true, get() { order.push('apply:get'); return function(receiver, args) { check(this === assetCtor && receiver === fake && Object.prototype.toString.call(args) === '[object Arguments]' && !Array.isArray(args) && args.length === 2 && args[0] === sentinel && args[1] === 5, 'actual arguments object'); order.push('apply:call'); }; } });
            try { call('materialApplyOverride', () => materialCtor.call(fake, sentinel, 5)); } finally { if (apply) define(assetCtor, 'apply', apply); else delete assetCtor.apply; }
            equal(order.splice(0), ['apply:get', 'apply:call', 'passes'], 'actual constructor apply order');
            weak.push(new WeakRef(asset), new WeakRef(material), new WeakRef(instance));
            cases.assetInitialization = true;
            })();
        }
        if (Object.keys(state.assets).length) {
            (() => {
                const names = ['TextureBase', 'SimpleTexture', 'Texture2D', 'ImageAsset', 'SceneAsset', 'EffectAsset', 'Font', 'TTFFont', 'BitmapFont', 'SpriteFrame', 'SpriteAtlas'];
                equal(Object.keys(state.assets).sort(), names.slice().sort(), '2D asset metadata inventory ' + Object.keys(state.assets).sort().join(','));
                cases.assetRuntime = {};
                for (const name of names) {
                    const packet = state.assets[name], ctor = packet.prototype._ctor, trace = [];
                    check(source(ctor) === ['ON', 'BEFORE', 'OLD'].includes(mode) && ctor.length === (name === 'ImageAsset' ? 1 : 0), 'asset runtime signature ' + name);
                    const fake = { _registerGFXSamplerUpdatedListener() { trace.push('sampler'); }, _registerListeners() { trace.push('texture'); }, reset(value) { trace.push(value); } };
                    call('derived:' + name, () => ctor.call(fake));
                    check(fake.loaded === true && fake._ref === 0, 'asset parent initialized ' + name);
                    if (name === 'TextureBase' || name === 'SimpleTexture' || name === 'Texture2D') check(fake._gfxSampler === null && fake._samplerInfo === null && fake._textureHash === 0, 'sampler defaults ' + name);
                    if (name === 'SimpleTexture' || name === 'Texture2D') check(fake._gfxTexture === null, 'texture default ' + name);
                    if (name === 'Texture2D') check(fake._mipmaps.length === 0, 'mipmap defaults');
                    if (name === 'ImageAsset') check(fake._width === 0 && fake._height === 0 && fake._nativeData._data === null && fake._nativeData.format === 0 && fake._nativeData.mipmapLevelDataSize.length === 0 && !fake._nativeData._compressed, 'image defaults');
                    if (name === 'SceneAsset') check(fake._scene === null, 'scene asset defaults');
                    if (name === 'EffectAsset') check(fake.hideInEditor === false, 'effect defaults');
                    if (name === 'SpriteFrame') check(fake.vertices === null, 'frame defaults');
                    equal(trace, name === 'TextureBase' ? ['sampler'] : ['SimpleTexture', 'Texture2D'].includes(name) ? ['sampler', 'texture'] : [], 'parent registration order ' + name);
                    cases.assetRuntime[name] = true;
                }
                for (const name of ['Texture2D', 'ImageAsset', 'SceneAsset', 'EffectAsset', 'TextAsset', 'Font', 'TTFFont', 'SpriteFrame', 'SpriteAtlas', 'RenderTexture', 'BitmapFont', 'LabelAtlas']) {
                    const value = call('realAsset:' + name, () => new jsb[name]()); check(value.loaded === true, 'real asset initialization ' + name); weak.push(new WeakRef(value));
                }
                const actualScene = new cc.Scene('Asset scene'), sceneAsset = new jsb.SceneAsset(), actualTexture = new jsb.Texture2D();
                call('realSceneSet', () => { sceneAsset.scene = actualScene; }); check(call('realSceneGet', () => sceneAsset.scene) === actualScene, 'native scene asset reference');
                call('realSceneClear', () => { sceneAsset.scene = null; }); check(sceneAsset.scene === null, 'native scene asset clear');
                call('realTextureCaches', () => { actualTexture.getGFXSampler(); actualTexture.getSamplerInfo(); actualTexture.getHash(); actualTexture.getGFXTexture(); });
                weak.push(new WeakRef(sceneAsset), new WeakRef(actualScene), new WeakRef(actualTexture));
                const image = { reset(value) { order.push(['reset', value, this._width, this._nativeData._compressed]); } };
                call('imageCtorSource', () => state.assets.ImageAsset.prototype._ctor.call(image, sentinel));
                equal(order.splice(0), [['reset', sentinel, 0, false]], 'source reset after initialization');
                for (const [type, name, field, initial] of [['TextureBase', 'getGFXSampler', '_gfxSampler', null], ['TextureBase', 'getSamplerInfo', '_samplerInfo', null], ['TextureBase', 'getHash', '_textureHash', 0], ['SimpleTexture', 'getGFXTexture', '_gfxTexture', null]]) {
                    const original = state.assets[type].methods[name], saved = descriptor(original, 'call'), cached = {}, owner = { [field]: initial }; let count = 0;
                    define(original, 'call', { configurable: true, get() { order.push('call:get'); return function(receiver) { check(this === original && receiver === owner && arguments.length === 1, 'cache native receiver'); ++count; return cached; }; } });
                    try {
                        check(call('cacheCold:' + name, () => state.assets[type].prototype[name].call(owner)) === cached, 'cold cache result');
                        check(call('cacheHot:' + name, () => state.assets[type].prototype[name].call(owner)) === cached && count === 1, 'hot cache identity');
                        if (name === 'getHash') { owner[field] = null; check(call('cacheHashNull', () => state.assets[type].prototype[name].call(owner)) === null && count === 1, 'hash strict zero'); }
                    } finally { if (saved) define(original, 'call', saved); else delete original.call; }
                    equal(order.splice(0), ['call:get'], 'cache call selected only on miss');
                }
                const texture = {}, sampler = {};
                call('textureUpdated', () => state.assets.SimpleTexture.prototype._onGFXTextureUpdated.call(texture, sentinel)); check(texture._gfxTexture === sentinel, 'texture cache updated');
                call('samplerUpdated', () => state.assets.TextureBase.prototype._onGFXSamplerUpdated.call(sampler, sentinel, texture)); check(sampler._gfxSampler === sentinel && sampler._samplerInfo === texture, 'sampler cache updated');
                const scene = descriptor(state.assets.SceneAsset.prototype, 'scene'), sceneOwner = { _scene: null, getScene() { order.push('getScene'); return sentinel; }, setScene(value) { check(this._scene === value, 'scene state before native setter'); order.push(value); } };
                check(call('sceneAssetCold', () => scene.get.call(sceneOwner)) === sentinel && call('sceneAssetHot', () => scene.get.call(sceneOwner)) === sentinel, 'scene asset cached identity');
                call('sceneAssetSet', () => scene.set.call(sceneOwner, texture)); equal(order.splice(0), ['getScene', texture], 'scene asset get/set order');
                const parent = state.assets.Texture2D.parent.prototype._ctor, saved = descriptor(parent, 'apply'), target = {};
                define(parent, 'apply', { configurable: true, get() { order.push('apply:get'); return function(receiver, args) { check(receiver === target && this === parent && !Array.isArray(args) && Object.prototype.toString.call(args) === '[object Arguments]' && args[0] === sentinel && args[1] === 7, 'texture constructor actual arguments'); order.push('apply:call'); }; } });
                try { call('textureApplyOverride', () => state.assets.Texture2D.prototype._ctor.call(target, sentinel, 7)); } finally { if (saved) define(parent, 'apply', saved); else delete parent.apply; }
                equal(order.splice(0), ['apply:get', 'apply:call'], 'texture apply order'); check(Array.isArray(target._mipmaps), 'texture child initialization after custom apply');
            })();
        }
        if (state.materialRuntime) {
            (() => {
                const proto = state.materialRuntime.prototype, passes = descriptor(proto, 'passes'), value = {};
                const fake = { _isCtorCalled: false, _ctor() { order.push('ctor'); this._isCtorCalled = true; }, getPasses() { order.push('passes'); return value; } };
                check(call('passesCold', () => passes.get.call(fake)) === value && call('passesHot', () => passes.get.call(fake)) === value, 'material lazy passes'); equal(order.splice(0), ['ctor', 'passes'], 'lazy passes order');
                const loaded = state.materialRuntime.loaded, saved = descriptor(loaded, 'call'), owner = { _props: value };
                define(loaded, 'call', { configurable: true, get() { order.push('call:get'); return function(receiver) { check(this === loaded && receiver === owner && owner._propsInternal === value && arguments.length === 1, 'material loaded receiver/state'); order.push('loaded'); return sentinel; }; } });
                try { check(call('materialLoaded', () => proto.onLoaded.call(owner)) === undefined, 'onLoaded void result'); } finally { if (saved) define(loaded, 'call', saved); else delete loaded.call; }
                equal(order.splice(0), ['call:get', 'loaded'], 'loaded native call order');
                const instanceProto = jsb.MaterialInstance.prototype;
                call('rebuildEmpty', () => instanceProto._onRebuildPSO.call({ _owner: null }));
                const listener = { get _onRebuildPSO() { order.push('method'); return function(index, material) { check(this === listener && material === instance && index === 3, 'rebuild receiver/args'); order.push('invoke'); return sentinel; }; } };
                const instance = { get _owner() { order.push('owner'); return listener; }, get _subModelIdx() { order.push('index'); return 3; } };
                check(call('rebuildOwned', () => instanceProto._onRebuildPSO.call(instance)) === undefined, 'rebuild void result'); equal(order.splice(0), ['owner', 'owner', 'method', 'index', 'invoke'], 'rebuild evaluation order');
                check(call('instanceDestroyBridge', () => instanceProto.destroy.call({ _destroy() { return sentinel; } })) === sentinel, 'instance destroy forwarding');
                const material = new cc.Material(), renderer = new cc.Sprite(); renderer.setSharedMaterial(material, 0); const real = renderer.getMaterialInstance();
                call('rebuildRealRenderer', () => real._onRebuildPSO());
                renderer._destroyImmediate(); material._destroyImmediate();
                cases.materialRuntime = true;
            })();
        }
        if (state.assets.ImageAsset?.image) {
            (() => {
                const imageProto = state.assets.ImageAsset.prototype, setup = state.assets.ImageAsset.image, window = setup.window;
                const nativeGet = descriptor(imageProto, '_nativeAsset'), dataGet = descriptor(imageProto, 'data').get, widthGet = descriptor(imageProto, 'width').get, heightGet = descriptor(imageProto, 'height').get;
                check(source(imageProto.reset) === ['ON', 'BEFORE', 'OLD'].includes(mode) && imageProto.reset.length === 1 && imageProto._setRawAsset.length === 1, 'image runtime signatures');
                const bytes = new Uint8Array([13, 17, 19, 255]), levels = [4], memorySource = { _data: bytes, width: 1, height: 1, format: 35, _compressed: false, mipmapLevelDataSize: levels };
                const owner = { nativeUrl: 'memory', isFormatFixed() { order.push('fixed'); return false; }, setWidth(value) { order.push(['width', value]); }, setHeight(value) { order.push(['height', value]); }, setData(value) { order.push(['data', value]); }, setMipmapLevelDataSize(value) { order.push(['levels', value]); }, _syncDataToNative: imageProto._syncDataToNative };
                call('imageResetMemory', () => imageProto.reset.call(owner, memorySource));
                equal(order.splice(0), ['fixed', ['width', 1], ['height', 1], ['data', bytes], ['levels', levels]], 'memory image sync order'); check(owner._nativeData === memorySource && owner._width === 1 && owner._height === 1 && owner.format === 35 && owner.url === 'memory', 'memory image state');
                check(call('imageMemoryData', () => dataGet.call(owner)) === bytes && call('imageWidth', () => widthGet.call(owner)) === 1 && call('imageHeight', () => heightGet.call(owner)) === 1, 'image memory getters');
                owner._nativeData = { width: 0, height: NaN }; owner._width = 7; owner._height = 9;
                check(call('imageFallbackSize', () => [widthGet.call(owner), heightGet.call(owner)]).join(',') === '7,9', 'image fallback size');
                const canvas = Object.create(window.HTMLCanvasElement.prototype); define(canvas, '_data', { value: { data: bytes }, configurable: true }); define(canvas, 'width', { value: 2 }); define(canvas, 'height', { value: 3 });
                owner._nativeData = canvas; call('imageCanvasSync', () => imageProto._syncDataToNative.call(owner));
                equal(order.splice(0), [['width', 2], ['height', 3], ['data', bytes]], 'canvas image sync'); check(call('imageCanvasData', () => dataGet.call(owner)) === canvas, 'native canvas identity');
                const element = Object.create(window.HTMLImageElement.prototype); define(element, '_data', { value: bytes }); define(element, '_mipmapLevelDataSize', { value: levels }); define(element, 'width', { value: 4 }); define(element, 'height', { value: 5 });
                owner._nativeData = element; call('imageElementSync', () => imageProto._syncDataToNative.call(owner)); equal(order.splice(0), [['width', 4], ['height', 5], ['data', bytes], ['levels', levels]], 'element image sync');
                const resetOwner = { format: 35, reset(value) { order.push(value); } }, memory = { format: 0 };
                call('imageNativeSetter', () => nativeGet.set.call(resetOwner, memory)); check(memory.format === 35, 'native setter fallback format'); equal(order.splice(0), [memory], 'native setter reset');
                call('imageNativeGetter', () => nativeGet.get.call(owner));
                const raw = {}; call('imageRawPrefix', () => imageProto._setRawAsset.call(raw, { toString() { order.push('string'); return 'x'; } }, false)); check(raw._native === '/x', 'raw path prefix'); equal(order.splice(0), ['string'], 'raw template conversion');
                call('imageRawDefault', () => imageProto._setRawAsset.call(raw, null)); check(raw._native === '', 'raw default empty');
                const consoleError = descriptor(console, 'error'), bad = { width: 1, height: 2, toString() { order.push('string'); return 'bad'; } };
                define(console, 'error', { configurable: true, value(value) { check(this === console, 'actual console receiver'); order.push(value); } });
                owner._nativeData = bad;
                try { call('imageBadArgument', () => imageProto._syncDataToNative.call(owner)); } finally { define(console, 'error', consoleError); }
                equal(order.splice(0), [['width', 1], ['height', 2], 'string', '[ImageAsset] setData bad argument bad'], 'bad image diagnostic order');
                const originalFeature = descriptor(setup.sys, 'hasFeature'), originalBitmap = descriptor(globalThis, 'ImageBitmap');
                function Bitmap() {} globalThis.ImageBitmap = Bitmap; setup.sys.hasFeature = function(feature) { check(this === setup.sys && feature === setup.sys.Feature.IMAGE_BITMAP, 'feature query receiver'); order.push('feature'); return true; };
                const bitmap = new Bitmap(), bitmapOwner = { _nativeData: bitmap };
                try { check(call('imageBitmapData', () => dataGet.call(bitmapOwner)) === bitmap, 'bitmap identity'); } finally { define(setup.sys, 'hasFeature', originalFeature); if (originalBitmap) define(globalThis, 'ImageBitmap', originalBitmap); else delete globalThis.ImageBitmap; }
                equal(order.splice(0), ['feature'], 'actual feature query');
                const asset = call('realImageSource', () => new jsb.ImageAsset(memorySource)), texture = new jsb.Texture2D();
                check(call('realImageData', () => asset.data) === bytes, 'real image data identity'); call('realTextureImage', () => { texture.image = asset; }); check(call('realTextureImageGet', () => texture.image) === asset, 'native texture image reference');
                call('realTextureUpload', () => texture.uploadData(bytes));
                weak.push(new WeakRef(asset), new WeakRef(texture));
                const destroyed = setup.destroyed, savedDestroy = descriptor(destroyed, 'call'), doomed = { data: element, _setRawAsset(value) { order.push(['raw', value]); } };
                define(element, 'src', { configurable: true, writable: true, value: 'image' }); define(element, 'destroy', { value() { order.push('element:destroy'); } });
                define(destroyed, 'call', { configurable: true, get() { order.push('destroy:call'); return function(receiver) { check(this === destroyed && receiver === doomed, 'image destroy base receiver'); return sentinel; }; } });
                try { check(call('imageElementDestroy', () => imageProto.destroy.call(doomed)) === sentinel, 'image destroy result'); } finally { if (savedDestroy) define(destroyed, 'call', savedDestroy); else delete destroyed.call; }
                check(element.src === '', 'image source cleared'); equal(order.splice(0), [['raw', ''], 'element:destroy', 'destroy:call'], 'image destroy order');
                const realImage = new jsb.ImageAsset(memorySource); check(call('realImageDestroy', () => realImage.destroy()) === true, 'native image destruction'); weak.push(Object.assign(new WeakRef(realImage), { label: 'destroyed-image' }));
                cases.imageTransfer = true;
            })();
        }
        if (state.assets.SimpleTexture?.transfer) {
            (() => {
                const packet = state.assets.SimpleTexture, setup = packet.transfer, upload = setup.upload, saved = descriptor(upload, 'call'), receiver = {};
                define(upload, 'call', { configurable: true, get() { order.push('call:get'); return function(owner, data, level, layer) { check(this === upload && owner === receiver, 'upload receiver'); order.push([data, level, layer]); return sentinel; }; } });
                const buffer = new ArrayBuffer(16), view = new Uint8Array(buffer, 4, 4);
                try { check(call('textureUploadView', () => packet.prototype.uploadData.call(receiver, view)) === undefined, 'upload void return'); } finally { if (saved) define(upload, 'call', saved); else delete upload.call; }
                equal(order.splice(0), ['call:get', [buffer, 0, 0]], 'typed view uses original backing buffer/default indices');
                const deps = ['image', 'other', 'image'], dependency = setup.depends, savedDeps = descriptor(dependency, 'getDeps'), cleanup = setup.macro.CLEANUP_IMAGE_CACHE;
                define(dependency, 'getDeps', { configurable: true, value(uuid) { order.push(uuid); return deps; } }); setup.macro.CLEANUP_IMAGE_CACHE = true;
                try { call('textureDependencyCleanup', () => packet.prototype._onAfterAssignImage.call({ _uuid: 'texture' }, { _uuid: 'image', decRef() { order.push('dec'); } })); } finally { if (savedDeps) define(dependency, 'getDeps', savedDeps); else delete dependency.getDeps; setup.macro.CLEANUP_IMAGE_CACHE = cleanup; }
                equal(deps, ['other'], 'dependency aliases removed'); equal(order.splice(0), ['texture', 'dec', 'dec'], 'dependency release order');
                check(Array.isArray(call('textureNoDependencies', () => dependency.getDeps('missing-image-transfer'))), 'empty dependency result');
                cases.textureUpload = true;
            })();
        }
        if (state.assets.Texture2D?.transfer) {
            (() => {
                const proto = state.assets.Texture2D.prototype, mipmaps = descriptor(proto, 'mipmaps'), image = descriptor(proto, 'image'), values = [{ _syncDataToNative() { order.push('first'); } }, { _syncDataToNative() { order.push('second'); } }];
                const owner = { setMipmaps(value) { check(this._mipmaps === value, 'mipmap state before native'); order.push('set'); } };
                call('textureMipmapsSet', () => mipmaps.set.call(owner, values)); equal(order.splice(0), ['first', 'second', 'set'], 'mipmap sync order'); check(call('textureMipmapsGet', () => mipmaps.get.call(owner)) === values && call('textureImageGet', () => image.get.call(owner)) === values[0], 'mipmap getter identity');
                const failed = attempt('textureMipmapsPartialError', () => mipmaps.set.call(owner, [{ _syncDataToNative() { throw sentinel; } }])); check(failed.threw && failed.error === sentinel && owner._mipmaps === values, 'mipmap failed before commit');
                const target = { set mipmaps(value) { order.push(value); } }; call('textureImageClear', () => image.set.call(target, null)); equal(order.splice(0), [[]], 'image clear publishes empty array');
                const transfer = state.assets.Texture2D.transfer;
                for (const [methodName, slot] of [['initDefault', 'initialized'], ['onLoaded', 'loaded']]) {
                    const native = transfer[slot], saved = descriptor(native, 'call'), value = [], receiver = { _mipmaps: value, getMipmaps() { order.push('getMipmaps'); return value; }, syncMipmapsForJS(arg) { check(arg === value, 'loaded mipmaps'); order.push('syncMipmaps'); } };
                    define(native, 'call', { configurable: true, get() { order.push('call'); return function(owner, uuid) { check(this === native && owner === receiver && (methodName !== 'initDefault' || uuid === 'id'), 'texture init/load args'); order.push(methodName); return sentinel; }; } });
                    try { check(call('texture:' + methodName, () => proto[methodName].call(receiver, 'id')) === undefined, 'texture init/load void result'); } finally { if (saved) define(native, 'call', saved); else delete native.call; }
                    equal(order.splice(0), methodName === 'initDefault' ? ['call', 'initDefault', 'getMipmaps'] : ['syncMipmaps', 'call', 'onLoaded'], 'texture native init/load order');
                }
                const base = state.assets.TextureBase, transferBase = base.transfer, nativeDestroy = transferBase.destroyed, legacy = transferBase.legacy, savedDirector = descriptor(legacy, 'director'), savedCall = descriptor(nativeDestroy, 'call');
                const tex = {}, sampler = {}, batcher = { get _releaseDescriptorSetCache() { order.push('release:get'); return function(a, b) { check(this === batcher && a === tex && b === sampler, 'batcher release args'); order.push('release'); }; } }, receiver = { getGFXTexture() { order.push('texture'); return tex; }, getGFXSampler() { order.push('sampler'); return sampler; } };
                define(legacy, 'director', { configurable: true, value: { get root() { order.push('root'); return { batcher2D: batcher }; } } });
                define(nativeDestroy, 'call', { configurable: true, value(owner) { check(this === nativeDestroy && owner === receiver, 'texture destroy base receiver'); order.push('destroy'); return sentinel; } });
                try { check(call('textureDestroyOrder', () => base.prototype.destroy.call(receiver)) === sentinel, 'texture destroy result'); } finally { define(legacy, 'director', savedDirector); if (savedCall) define(nativeDestroy, 'call', savedCall); else delete nativeDestroy.call; }
                equal(order.splice(0), ['root', 'root', 'release:get', 'texture', 'sampler', 'release', 'destroy'], 'texture destroy release order');
                const realTexture = new jsb.Texture2D(); check(call('realTextureDestroy', () => realTexture.destroy()) === true, 'native texture destruction'); weak.push(Object.assign(new WeakRef(realTexture), { label: 'destroyed-texture' }));
                cases.mipmapTransfer = true;
            })();
        }
        if (state.assetServices) {
            (() => {
                const proto = state.assetServices.prototype, url = descriptor(proto, 'nativeUrl'), fake = { _nativeUrl: '', _native: '', _uuid: 'image-transfer' };
                check(call('assetEmptyURL', () => url.get.call(fake)) === '', 'empty native URL'); fake._native = '/memory'; check(call('assetRawURL', () => url.get.call(fake)) === 'memory' && fake._nativeUrl === '', 'raw URL uncached'); fake._nativeUrl = sentinel; check(call('assetCachedURL', () => url.get.call(fake)) === sentinel, 'cached URL value');
                const owner = { _ref: 9007199254740992, addAssetRef() { order.push('add'); }, decAssetRef() { order.push('dec'); } };
                check(call('assetRefDecrement', () => proto.decRef.call(owner, false)) === owner && owner._ref === 9007199254740991, 'exact double decrement'); owner._ref = 3n; call('assetRefBigInt', () => proto.decRef.call(owner, false)); check(owner._ref === 2n, 'bigint decrement'); call('assetRefIncrement', () => proto.addRef.call(owner)); check(owner._ref === 3n && call('assetRefCount', () => descriptor(proto, 'refCount').get.call(owner)) === 3n, 'bigint increment/reference view'); equal(order.splice(0), ['dec', 'dec', 'add'], 'native reference notification order');
                const field = descriptor(proto, '_nativeAsset'), file = {}; call('assetFileSet', () => field.set.call(file, sentinel)); check(call('assetFileGet', () => field.get.call(file)) === sentinel, 'native asset file view');
                const legacy = state.assetServices.legacy, previous = descriptor(legacy, 'assetManager'), release = { tryRelease(asset) { check(asset === owner, 'release asset identity'); order.push('release'); } };
                define(legacy, 'assetManager', { configurable: true, value: { getReleaseManager() { order.push('manager'); return release; } } });
                owner._ref = 1;
                try { call('assetAutoRelease', () => proto.decRef.call(owner)); } finally { define(legacy, 'assetManager', previous); }
                equal(order.splice(0), ['dec', 'manager', 'release'], 'auto release after native decrement');
                fake._nativeUrl = ''; fake._native = '.png'; const named = call('assetNamedURL', () => url.get.call(fake)); check(typeof named === 'string' && fake._nativeUrl === named, 'named URL preserves actual transform');
                cases.assetTransfer = true;
            })();
        }
        if (state.assetServices) call('assetDeferredFlush', () => jsb.Node._requestDestruction());
        if (state.objectCommit) {
            (() => {
                const proto = state.objectCommit.prototype, immediate = proto._destroyImmediate, destruct = proto._destruct;
                check(source(immediate) === (mode === 'ON') && source(destruct) === (mode === 'ON') && immediate.length === 0 && destruct.length === 0, 'object cleanup signatures');
                const target = { _objFlags: 0, _onPreDestroy() { order.push('pre'); }, destruct() { order.push('native'); }, _destruct() { order.push('fields'); } };
                check(call('objectImmediateOrder', () => immediate.call(target)) === undefined && target._objFlags === 1, 'object immediate result/flag'); equal(order.splice(0), ['pre', 'native', 'fields'], 'object destruction order');
                const noPre = { _objFlags: 0, _onPreDestroy: null, _destruct() { order.push('fields'); } };
                call('objectOptionalPreDestroy', () => immediate.call(noPre)); equal(order.splice(0), ['fields'], 'null optional hook');
                const preFailure = { _objFlags: 0, _onPreDestroy() { throw sentinel; }, _destruct() { throw Error('fields after pre error'); } };
                let failed = attempt('objectPreDestroyError', () => immediate.call(preFailure)); check(failed.threw && failed.error === sentinel && preFailure._objFlags === 0, 'raw pre-destroy error');
                const nativeFailure = { _objFlags: 0, destruct() { order.push('native'); throw sentinel; }, _destruct() { throw Error('fields after native error'); } };
                failed = attempt('objectNativeDestructError', () => immediate.call(nativeFailure)); check(failed.threw && failed.error === sentinel && nativeFailure._objFlags === 0, 'native destruct error state'); equal(order.splice(0), ['native'], 'native failure partial order');
                const fieldFailure = { _objFlags: 0, destruct() { order.push('native'); }, _destruct() { order.push('fields'); throw sentinel; } };
                failed = attempt('objectDestructError', () => immediate.call(fieldFailure)); check(failed.threw && failed.error === sentinel && fieldFailure._objFlags === 0, 'field destruct error state'); equal(order.splice(0), ['native', 'fields'], 'field failure partial order');
                failed = attempt('objectNonCallablePreDestroy', () => immediate.call({ _objFlags: 0, _onPreDestroy: false })); check(failed.threw && failed.error instanceof TypeError, 'optional-call non-callable hook');
                let count = 0; const reentrant = { _objFlags: 0, _onPreDestroy() { order.push('pre'); if (++count === 1) immediate.call(this); }, destruct() { order.push('native'); }, _destruct() { order.push('fields'); } };
                call('objectReentrantImmediate', () => immediate.call(reentrant)); equal(order.splice(0), ['pre', 'pre', 'native', 'fields', 'native', 'fields'], 'reentrant hook order'); check(reentrant._objFlags === 1, 'reentrant final flag');
                const make = name => { const ctor = { [name]: function() {} }[name]; ctor.prototype = Object.create(proto); define(ctor.prototype, 'constructor', { configurable: true, writable: true, value: ctor }); const result = Object.create(ctor.prototype); Object.defineProperty(result, 'destruct', { configurable: true, value: null }); Object.defineProperty(result, '_objFlags', { configurable: true, enumerable: true, writable: true, value: 0 }); return result; };
                const value = Object.assign(make('GenericObjectFields'), { _objFlags: 0, _id: 'asset-id', text: 'text', payload: {}, action() {}, number: 7, flag: true, wide: 9n, token: sentinel });
                const symbol = Symbol('field'); value[symbol] = {}; define(value, 'hidden', { value: {}, writable: true });
                check(value._objFlags === 0, 'generic flags before ' + String(value._objFlags) + ' ' + JSON.stringify(Object.keys(value))); call('objectDefaultFields', () => immediate.call(value)); check(value._objFlags === 1 && value._id === '' && value.text === '' && value.payload === null && value.action === null && value.number === 7 && value.flag === true && value.wide === 9n && value.token === sentinel && value[symbol] && value.hidden, 'generic object fields and ID ' + JSON.stringify([String(value._objFlags),Object.getOwnPropertyDescriptor(value,"_objFlags"),value._id,value.text,value.payload===null,value.action===null,value.number,value.flag,String(value.wide),value.token===sentinel,!!value[symbol],!!value.hidden]));
                const ctor = value.constructor, cache = descriptor(ctor, '__destruct__'); check(cache && cache.writable && cache.configurable && !cache.enumerable && cache.value.length === 1 && source(cache.value) === (mode === 'ON'), 'generic cleanup cache descriptor');
                const second = Object.assign(make('UnusedCacheOwner'), { _objFlags: 0, _id: 'second', text: 'text', payload: {}, action() {}, added: {} }); Object.setPrototypeOf(second, ctor.prototype); call('objectCachedFields', () => immediate.call(second)); check(second._id === '' && second.text === '' && second.payload === null && second.added, 'generic cached rule selection');
                const readonly = make('GenericReadonly'); readonly._objFlags = 0; define(readonly, 'fixed', { enumerable: true, value: 'keep' }); define(readonly, 'value', { enumerable: true, get() { order.push('get'); return {}; }, set(value) { check(value === null, 'generic accessor reset'); order.push('set'); } });
                call('objectReadonlyFields', () => destruct.call(readonly)); call('objectReadonlyCached', () => destruct.call(readonly)); check(readonly.fixed === 'keep', 'sloppy generic readonly reset'); equal(order.splice(0), ['get', 'set', 'set'], 'generic getter cache order');
                for (const name of ['Asset', 'Material', 'ImageAsset', 'Texture2D', 'SpriteFrame', 'SceneAsset', 'SpriteAtlas', 'BitmapFont', 'TTFFont']) {
                    const asset = new jsb[name](); check(call('objectBaseDestroy:' + name, () => proto.destroy.call(asset)) === true, 'generic asset destroy request ' + name);
                    call('objectBaseCommit:' + name, () => jsb.Node._requestDestruction()); weak.push(new WeakRef(asset));
                }
                const originalThrow = descriptor(state.assets.TextureBase.transfer.legacy, '_throw'), legacy = state.assets.TextureBase.transfer.legacy;
                define(legacy, '_throw', { configurable: true, value(error) { check(error === sentinel, 'deferred raw error'); order.push('reported'); } });
                let cleanupFails = true;
                const request = { _objFlags: 0, _destroy() { order.push('native'); }, _destroyImmediate() { order.push('custom'); if (cleanupFails) throw sentinel; this._objFlags |= 1; } };
                try {
                    call('objectDeferredOverride', () => proto.destroy.call(request));
                    if (mode === 'ON') {
                        // R1 follows the measured Web failure boundary: propagate,
                        // retain the failed queue item, then retry explicitly.
                        failed = attempt('objectDeferredErrorPropagate', () => jsb.Node._requestDestruction());
                        check(failed.threw && failed.error === sentinel && !(request._objFlags & 1), 'deferred original error and uncommitted completion');
                        equal(order.splice(0), ['native', 'custom'], 'deferred failure is not reported and continued');
                        cleanupFails = false;
                        call('objectDeferredRetry', () => jsb.Node._requestDestruction());
                        check(!!(request._objFlags & 1), 'deferred retry completes');
                        equal(order.splice(0), ['custom'], 'failed queue item retried once');
                    } else {
                        call('objectDeferredErrorReport', () => jsb.Node._requestDestruction());
                        equal(order.splice(0), ['native', 'custom', 'reported'], 'historical deferred override/error report');
                    }
                } finally { define(legacy, '_throw', originalThrow); }
                const patchCall = (fn, receiver, action) => { const saved = descriptor(fn, 'call'); define(fn, 'call', { configurable: true, value(owner) { check(this === fn && owner === receiver, 'cleanup native call receiver'); return action(); } }); return () => { if (saved) define(fn, 'call', saved); else delete fn.call; }; };
                const frame = { clearTextureReferences() { order.push('clear'); }, _mesh: { destroy() { order.push('mesh'); } } }, frameSetup = state.assets.SpriteFrame.cleanup;
                const restoreFrame = frameSetup.before == null ? () => {} : patchCall(frameSetup.before, frame, () => { check(frame._mesh === null, 'mesh cleared before parent hook'); order.push('parent'); });
                try { call('framePreDestroy', () => state.assets.SpriteFrame.prototype._onPreDestroy.call(frame)); } finally { restoreFrame(); }
                equal(order.splice(0), frameSetup.before == null ? ['clear', 'mesh'] : ['clear', 'mesh', 'parent'], 'frame pre-destroy order'); check(frame._mesh === null, 'frame mesh released');
                const mesh = { destroy() { throw sentinel; } }, failedFrame = { clearTextureReferences() {}, _mesh: mesh };
                failed = attempt('frameMeshError', () => state.assets.SpriteFrame.prototype._onPreDestroy.call(failedFrame)); check(failed.threw && failed.error === sentinel && failedFrame._mesh === mesh, 'frame mesh failure state');
                const atlas = { _spriteFrames: {} }, atlasSetup = state.assets.SpriteAtlas.cleanup, restoreClear = patchCall(atlasSetup.clear, atlas, () => { order.push('clear'); });
                const restoreAtlas = atlasSetup.before == null ? () => {} : patchCall(atlasSetup.before, atlas, () => { check(atlas._spriteFrames === undefined, 'atlas view cleared before parent'); order.push('parent'); });
                try { call('atlasPreDestroy', () => state.assets.SpriteAtlas.prototype._onPreDestroy.call(atlas)); } finally { restoreClear(); restoreAtlas(); }
                equal(order.splice(0), atlasSetup.before == null ? ['clear'] : ['clear', 'parent'], 'atlas pre-destroy order'); check(atlas._spriteFrames === undefined, 'atlas view released');
                for (const [methodName, key] of [['_destroy', 'destroyed'], ['clearNativeData', 'cleared']]) {
                    const native = state.assets.BitmapFont.cleanup[key], saved = descriptor(native, 'apply'), owner = { _atlasView: {}, _configRevision: 7, _configView: {} };
                    define(native, 'apply', { configurable: true, get() { order.push('apply'); return function(receiver, args) { check(this === native && receiver === owner && Array.isArray(args) && args.length === 2 && args[0] === sentinel && args[1] === 3, 'bitmap actual apply/rest args'); return sentinel; }; } });
                    try { check(call('bitmapCleanup:' + methodName, () => state.assets.BitmapFont.prototype[methodName].call(owner, sentinel, 3)) === sentinel, 'bitmap cleanup return'); } finally { if (saved) define(native, 'apply', saved); else delete native.apply; }
                    check(owner._atlasView === undefined && owner._configRevision === undefined && owner._configView === undefined, 'bitmap cached views cleared'); equal(order.splice(0), ['apply'], 'bitmap apply selection');
                }
                cases.objectCommit = true;
                if (mode === 'ON') {
                    // These boundaries throw in the frozen Web lifecycle probe.
                    let failHook = 'destroy', destroyed = 0;
                    class CleanupTransport extends cc.Component {
                        onDisable() { if (failHook === 'disable') throw sentinel; }
                        onDestroy() { ++destroyed; if (failHook === 'destroy') throw sentinel; }
                    }
                    cc._decorator.ccclass('R1CleanupTransport')(CleanupTransport);
                    const host = new cc.Node('cleanup transport'); director.getScene().addChild(host);
                    const first = host.addComponent(CleanupTransport); first.destroy();
                    failed = attempt('componentDestroyOriginalException', () => jsb.Node._requestDestruction());
                    check(failed.threw && failed.error === sentinel && first.isValid && first.node === host && destroyed === 1, 'onDestroy failure propagates before release');
                    failHook = '';
                    call('componentDestroyOriginalRetry', () => jsb.Node._requestDestruction());
                    check(!first.isValid && destroyed === 2, 'onDestroy failed queue item retries');
                    const second = host.addComponent(CleanupTransport); failHook = 'disable';
                    failed = attempt('componentDisableOriginalException', () => second._destroyImmediate());
                    check(failed.threw && failed.error === sentinel && second.isValid && destroyed === 2, 'onDisable failure prevents destroy hook and completion');
                    failHook = ''; call('componentDisableOriginalRetry', () => second._destroyImmediate());
                    check(!second.isValid && destroyed === 3, 'onDisable cleanup retry'); host._destroyImmediate();
                    let failEnable = true, activeEvents = 0;
                    class EnableTransport extends cc.Component { onEnable() { if (failEnable) throw sentinel; } }
                    cc._decorator.ccclass('R1EnableTransport')(EnableTransport);
                    const inactive = new cc.Node('enable transport'); inactive.active = false; director.getScene().addChild(inactive);
                    inactive.addComponent(EnableTransport);
                    inactive.on(cc.Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, () => { ++activeEvents; });
                    failed = attempt('componentEnableOriginalException', () => { inactive.active = true; });
                    check(failed.threw && failed.error === sentinel && activeEvents === 0, 'failed activation does not publish a following active event');
                    failEnable = false; inactive.active = false; inactive.active = true; inactive._destroyImmediate();
                    const eventOwner = new cc.Node('cleanup event transport'); director.getScene().addChild(eventOwner);
                    let laterEvent = false;
                    eventOwner.on(cc.Node.EventType.NODE_DESTROYED, () => { throw sentinel; });
                    eventOwner.on(cc.Node.EventType.NODE_DESTROYED, () => { laterEvent = true; });
                    eventOwner.destroy();
                    failed = attempt('nodeDestroyEventOriginalException', () => jsb.Node._requestDestruction());
                    check(failed.threw && failed.error === sentinel && eventOwner.isValid && !laterEvent, 'native cleanup event preserves original exception and stops listeners');
                    eventOwner.off(cc.Node.EventType.NODE_DESTROYED);
                    call('nodeDestroyEventOriginalRecovery', () => jsb.Node._requestDestruction());
                    check(!eventOwner.isValid, 'explicit event cleanup recovery');
                    cases.cleanupActivationTransport = true;
                }
            })();
        }
        cases.math = true;
        color = rect = null;
        (() => {
            const color = new cc.Color(13, 17, 19, 23), rect = new cc.Rect(3, 5, 7, 11);
            const colorCopy = call('colorCollection', () => color.clone()), rectCopy = call('rectCollection', () => rect.clone());
            weak.push(new WeakRef(color), new WeakRef(rect), new WeakRef(colorCopy), new WeakRef(rectCopy));
        })();
        if (override && state.colorAdjusted) check(state.colorWrites > 0, 'actual channel setter');
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const retained = weak.filter(value => value.deref()), collected = retained.length === 0;
        cases.legacyDestroyRetention = false;
        if (cases.legacyDestroyRetention) check(retained.length === 1 && retained[0].label === 'destroyed-texture', 'previous-player legacy queue retention');
        else check(collected, 'wrapper collection ' + retained.map(value => value.label || value.deref().constructor?.name).join(','));
        check(!state.probed, 'metadata not probed');
        if (override && direct) check(state.reads > 0, 'actual method.apply getter');
        check(!Object.hasOwn(jsb, 'NativeNodeRuntime') && !Object.hasOwn(jsb, 'ScriptComponent'), 'private types');
        for (const name of ['Label', 'Graphics', 'Mask', 'Sprite']) {
            const node = new cc.Node('Live renderer ' + name); node.active = false;
            director.getScene().addChild(node); node.addComponent(cc[name]);
        }
        cases.liveAtShutdown = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, direct, cases, collected, getterNotProbed: !state.probed, observations }), marker + '.' + id + '.json');
        console.log('OBJECT_COMMIT ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
