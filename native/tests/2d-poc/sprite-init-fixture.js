function installSpriteInitObserver(override) {
    for (const name of ['_dispatchSpriteConstruction', '_dispatchSpriteShell']) {
        if (name in n2d.Sprite || name in n2d.Sprite.prototype) {
            throw Error('SPRITE_INIT_FAILED internal constructor callback is exposed before SDK initialization');
        }
    }
    const setup = jsb.Node._installNativeShell;
    const state = globalThis.__spriteInit = { packets: {}, reads: 0, colorWrites: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.backendFacade) {
            state.spriteFacade = true;
            state.spriteBackend = args[1].backendFacade.backend;
        }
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
        state.probed ||= state.reads !== before || state.colorWrites !== writes;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installSpriteInitFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SPRITE_INIT_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'sprite-init-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, weak = [], direct = typeof jsb.Node._createUIComponent === 'function';
        const state = globalThis.__spriteInit, sentinel = Symbol('error'), descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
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
            if (native && state.spriteBackend) ((nativeFacade) => {
                const method = Object.getPrototypeOf(nativeFacade).getFrame;
                const backend = state.spriteBackend.getFrame.value;
                const previousApply = descriptor(backend, 'apply'), wide = (1n << 208n) + 7n;
                const trace = [], override = {};
                let expectedReceiver = sentinel, result = wide;
                check(method.length === 0 && method.name === '' && method.prototype.constructor === method, 'Sprite facade function shape');
                check(call('spriteFacadeDefault', () => method.call(nativeFacade)) === null, 'generated Sprite frame call');
                const owner = { get receiver () {
                    check(this === owner || Object.getPrototypeOf(this) === Alternate.prototype, 'Sprite facade receiver getter this');
                    trace.push('receiver'); return expectedReceiver;
                } };
                function Alternate() {}
                define(Alternate.prototype, 'receiver', descriptor(owner, 'receiver'));
                const alternate = new Proxy(Alternate, {
                    get (target, name, receiver) {
                        if (name === 'prototype') trace.push('newTarget.prototype');
                        return Reflect.get(target, name, receiver);
                    },
                });
                try {
                    define(backend, 'apply', { configurable: true, get () {
                        trace.push('apply');
                        return function (receiver, values) {
                            check(this === backend && receiver === expectedReceiver && values.length === 2 &&
                                values[0] === wide && values[1] === sentinel, 'Sprite facade raw arguments');
                            trace.push('call');
                            return result;
                        };
                    } });
                    check(call('spriteFacadeRawValue', () => method.call(owner, wide, sentinel)) === wide, 'Sprite facade raw return');
                    equal(trace.splice(0), ['apply', 'receiver', 'call'], 'Sprite facade method selection');
                    const constructed = call('spriteFacadeConstruct', () => Reflect.construct(method, [wide, sentinel], alternate));
                    check(Object.getPrototypeOf(constructed) === Alternate.prototype, 'Sprite facade constructor primitive return');
                    equal(trace.splice(0), ['newTarget.prototype', 'apply', 'receiver', 'call'], 'Sprite facade constructor order');
                    result = override;
                    check(call('spriteFacadeConstructObject', () => Reflect.construct(method, [wide, sentinel], alternate)) === override, 'Sprite facade constructor object return');
                    equal(trace.splice(0), ['newTarget.prototype', 'apply', 'receiver', 'call'], 'Sprite facade object return order');
                    result = sentinel;
                    const previousReceiver = descriptor(Symbol.prototype, 'receiver');
                    try {
                        define(Symbol.prototype, 'receiver', { configurable: true, get () {
                            'use strict';
                            check(typeof this === 'object' && this.valueOf() === sentinel, 'Sprite facade boxes its receiver');
                            return expectedReceiver;
                        } });
                        check(call('spriteFacadeBoxReceiver', () => Reflect.apply(method, sentinel, [wide, sentinel])) === sentinel, 'Sprite facade symbol return');
                    } finally {
                        if (previousReceiver) define(Symbol.prototype, 'receiver', previousReceiver);
                        else Reflect.deleteProperty(Symbol.prototype, 'receiver');
                    }
                    equal(trace.splice(0), ['apply', 'call'], 'Sprite facade boxed receiver order');
                    define(backend, 'apply', { configurable: true, get () { throw sentinel; } });
                    check(attempt('spriteFacadeApplyError', () => method.call(owner)).error === sentinel && trace.length === 0, 'Sprite facade early apply error');
                } finally {
                    if (previousApply) define(backend, 'apply', previousApply);
                    else Reflect.deleteProperty(backend, 'apply');
                }
                cases.spriteFacade = true;
                nativeFacade = null;
            })(facade);
            if (native && state.sprite) {
                const access = descriptor(sprite, '_atlas');
                check(access.enumerable && access.configurable && access.get.name === 'get' && access.get.length === 0 &&
                    access.set.name === 'set' && access.set.length === 1, 'atlas descriptor');
                check(attempt('atlasConstructGetter', () => Reflect.construct(access.get, [])).error instanceof TypeError, 'atlas getter is nonconstructible');
                check(attempt('atlasConstructSetter', () => Reflect.construct(access.set, [])).error instanceof TypeError, 'atlas setter is nonconstructible');
                const asset = new cc.SpriteAtlas();
                check(call('atlasEmpty', () => sprite.spriteAtlas) === null, 'atlas initial value');
                call('atlasAssign', () => { sprite.spriteAtlas = asset; });
                check(call('atlasIdentity', () => sprite.spriteAtlas) === asset, 'atlas wrapper identity');
                call('atlasClear', () => { sprite.spriteAtlas = null; });
                check(sprite.spriteAtlas === null, 'atlas cleared');
                const other = {}, wide = (1n << 193n) + 3n;
                check(call('atlasBorrowGet', () => Reflect.apply(access.get, other, [])) === undefined, 'borrowed atlas getter');
                call('atlasBorrowSet', () => Reflect.apply(access.set, other, [wide]));
                equal(Object.keys(other), ['_atlas'], 'borrowed atlas property');
                check(other._atlas === wide && descriptor(other, '_atlas').writable && descriptor(other, '_atlas').configurable, 'borrowed atlas original value');
                call('atlasBorrowNoArgs', () => Reflect.apply(access.set, other, []));
                check(Object.hasOwn(other, '_atlas') && other._atlas === undefined, 'borrowed atlas missing argument');
                const proxy = new Proxy({}, { defineProperty(_target, key, desc) {
                    check(key === '_atlas' && desc.value === sentinel && desc.enumerable && desc.configurable && desc.writable, 'atlas define trap arguments');
                    throw sentinel;
                } });
                check(attempt('atlasBorrowProxyError', () => Reflect.apply(access.set, proxy, [sentinel])).error === sentinel, 'atlas proxy original error');
                const globalAtlas = descriptor(globalThis, '_atlas');
                try {
                    call('atlasBorrowSymbolReceiver', () => Reflect.apply(access.set, sentinel, [wide]));
                    check(descriptor(globalThis, '_atlas')?.value === globalAtlas?.value, 'Symbol receiver does not assign globally');
                    call('atlasBorrowNullReceiver', () => Reflect.apply(access.set, null, [sentinel]));
                    check(globalThis._atlas === sentinel, 'null atlas receiver uses global');
                    call('atlasBorrowUndefinedReceiver', () => Reflect.apply(access.set, undefined, [wide]));
                    check(globalThis._atlas === wide, 'undefined atlas receiver uses global');
                } finally {
                    if (globalAtlas) define(globalThis, '_atlas', globalAtlas);
                    else Reflect.deleteProperty(globalThis, '_atlas');
                }
                asset._destroyImmediate();
                cases.spriteAtlas = true;
                cases.spriteAtlasOperations = !!state.sprite.operations;
            }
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
            if (native && state.sprite) {
                const wideFrame = (1n << 190n) + 51n;
                let frameValue = wideFrame;
                const backend = {
                    get getFrame () {
                        order.push('get:select');
                        return function () { check(this === backend && arguments.length === 0, 'frame getter call shape'); order.push('get:call'); return frameValue; };
                    },
                    get setFrame () {
                        order.push('set:select');
                        return function (value) { check(this === backend && arguments.length === 1, 'frame setter call shape'); order.push('set:call'); frameValue = value; };
                    },
                };
                const owner = { get _native () { check(this === owner, 'Sprite frame backend receiver'); order.push('backend'); return backend; } };
                check(call('frameWideGet', () => Reflect.apply(frame.get, owner, [])) === wideFrame, 'raw frame getter');
                call('frameWideSet', () => Reflect.apply(frame.set, owner, [wideFrame, sentinel]));
                check(frameValue === wideFrame, 'raw first frame setter argument');
                call('frameMissingSet', () => Reflect.apply(frame.set, owner, []));
                check(frameValue === undefined && call('frameUndefinedGet', () => Reflect.apply(frame.get, owner, [])) === null, 'undefined frame normalization');
                frameValue = sentinel;
                check(call('frameSymbolGet', () => Reflect.apply(frame.get, owner, [])) === sentinel, 'symbol frame getter');
                equal(order.splice(0), ['backend', 'get:select', 'get:call', 'backend', 'set:select', 'set:call',
                    'backend', 'set:select', 'set:call', 'backend', 'get:select', 'get:call', 'backend', 'get:select', 'get:call'], 'frame selection order');
                const primitiveBackend = Symbol('backend'), primitiveOwner = Symbol('owner');
                const previousNative = descriptor(Symbol.prototype, '_native'), previousGet = descriptor(Symbol.prototype, 'getFrame');
                try {
                    define(Symbol.prototype, '_native', { configurable: true, get () {
                        'use strict'; check(this === primitiveOwner, 'strict primitive frame receiver'); return primitiveBackend;
                    } });
                    define(Symbol.prototype, 'getFrame', { configurable: true, get () {
                        'use strict'; check(this === primitiveBackend, 'strict frame method getter receiver');
                        return function () { 'use strict'; check(this === primitiveBackend, 'strict frame method call receiver'); return wideFrame; };
                    } });
                    check(call('framePrimitiveReceiver', () => Reflect.apply(frame.get, primitiveOwner, [])) === wideFrame, 'primitive frame result');
                } finally {
                    if (previousNative) define(Symbol.prototype, '_native', previousNative); else Reflect.deleteProperty(Symbol.prototype, '_native');
                    if (previousGet) define(Symbol.prototype, 'getFrame', previousGet); else Reflect.deleteProperty(Symbol.prototype, 'getFrame');
                }
                check(attempt('frameNullReceiver', () => Reflect.apply(frame.get, null, [])).error?.message === 'Cannot convert undefined or null to object', 'strict frame null error');
                check(attempt('frameMethodError', () => Reflect.apply(frame.set, { _native: { setFrame () { throw sentinel; } } }, [])).error === sentinel, 'frame callback original error');
                cases.spriteFrame = true;
            }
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
            if (native && state.sprite) (() => {
                const bind = cc.Sprite.prototype._bindFillCenter;
                const release = cc.Sprite.prototype._releaseFillCenterView;
                const wide = (1n << 197n) + 9n, trace = [];
                const local = { _fillCenter: { x: wide, y: sentinel }, _fillCenterView: null, _releaseFillCenterView: release };
                let accesses = 0;
                const backend = { get getFillCenterX () {
                    trace.push('method');
                    return function () { check(this === backend, 'center native receiver'); trace.push('call'); return wide; };
                } };
                define(local, '_native', { configurable: true, get () {
                    check(this === local, 'center owner receiver');
                    trace.push('native');
                    return ++accesses === 1 ? true : backend;
                } });
                const defineProperties = Object.defineProperties, descriptorKeys = [];
                let value;
                try {
                    Object.defineProperties = function (target, definitions) {
                        check(this === Object && target === local._fillCenter, 'center defineProperties receiver and target');
                        descriptorKeys.push(Object.keys(definitions.x), Object.keys(definitions.y));
                        return Reflect.apply(defineProperties, this, [target, definitions]);
                    };
                    value = call('centerRawBind', () => Reflect.apply(bind, local, []));
                } finally {
                    Object.defineProperties = defineProperties;
                }
                equal(descriptorKeys, [['configurable', 'enumerable', 'get', 'set'], ['configurable', 'enumerable', 'get', 'set']],
                    'center descriptor key order');
                check(call('centerNativeSelection', () => value.x) === wide, 'center native result remains raw');
                equal(trace, ['native', 'native', 'method', 'call'], 'center getter repeats native lookup');
                define(local, '_native', { value: null });
                check(call('centerRawCacheRead', () => value.x) === wide && value.y === sentinel, 'initial center cache retains raw coordinates');
                call('centerRawCacheWrite', () => { value.x = sentinel; value.y = wide; });
                call('centerRawSnapshot', () => Reflect.apply(release, local, []));
                check(value.x === sentinel && value.y === wide && descriptor(value, 'x').writable && !descriptor(value, 'x').get,
                    'center snapshot retains raw coordinates');
                const same = { _fillCenter: wide, _fillCenterView: wide };
                check(call('centerExactSameValue', () => Reflect.apply(bind, same, [])) === wide, 'center same-value short circuit');
                const zero = { _fillCenter: -0, _fillCenterView: 0 };
                check(Object.is(call('centerSignedZero', () => Reflect.apply(bind, zero, [])), -0), 'center signed zero short circuit');
                cases.spriteCenterRaw = true;
            })();
            if (state.sprite) (() => {
                const ops = descriptor(state.sprite, 'operations'), assign = Object.assign;
                const labels = [];
                const wideReceiver = (1n << 205n) + 7n;
                function AlternateSpriteShell() {}
                const target = new Proxy(AlternateSpriteShell, {
                    get (ctorTarget, name, receiver) {
                        if (name === 'prototype') labels.push('prototype');
                        return Reflect.get(ctorTarget, name, receiver);
                    },
                });
                try {
                    define(state.sprite, 'operations', { configurable: true, get () {
                        check(this === state.sprite, 'Sprite operations getter receiver');
                        labels.push('operations');
                        return ops?.value;
                    } });
                    Object.assign = function (object, methods) {
                        check(this === Object && methods === state.sprite.calls, 'Sprite shell borrowed assign arguments');
                        const label = object === sentinel ? 'symbol' : object === wideReceiver ? 'wide'
                            : Object.is(object, -0) ? '-0' : object === null ? 'null' : object === undefined ? 'undefined' : 'object';
                        labels.push(label);
                        return {};
                    };
                    for (const [receiver, name] of [[sentinel, 'symbol'], [wideReceiver, 'wide'], [-0, '-0'], [null, 'null'], [undefined, 'undefined']]) {
                        check(call('spriteShellReceiver:' + name, () => Reflect.apply(ctor, receiver, [])) === undefined, 'Sprite shell borrowed result');
                        equal(labels.splice(0), ['operations', name], 'Sprite shell borrowed order');
                    }
                    const calls = descriptor(state.sprite, 'calls');
                    try {
                        define(state.sprite, 'calls', { configurable: true, get () { return wideReceiver; } });
                        check(call('spriteShellReceiver:assignSource', () => Reflect.apply(ctor, sentinel, [])) === undefined,
                            'Sprite shell forwards the raw borrowed assignment source');
                        equal(labels.splice(0), ['operations', 'symbol'], 'Sprite shell raw assignment order');
                    } finally {
                        define(state.sprite, 'calls', calls);
                    }
                    const initialized = state.sprite.initialized;
                    const oldHas = descriptor(initialized, 'has'), oldAdd = descriptor(initialized, 'add');
                    const bindingInfo = descriptor(jsb.Node, '_componentBindingInfo');
                    try {
                        define(initialized, 'has', { configurable: true, value (value) {
                            check(this === initialized && arguments.length === 1 && value === wideReceiver, 'Sprite initialized lookup preserves receiver');
                            labels.push('has');
                            return sentinel;
                        } });
                        check(call('spriteShellReceiver:initialized', () => Reflect.apply(ctor, wideReceiver, [])) === undefined,
                            'Sprite shell skips an initialized receiver');
                        equal(labels.splice(0), ['operations', 'has'], 'Sprite shell does not query an initialized receiver');
                        define(initialized, 'has', { configurable: true, value: () => false });
                        define(jsb.Node, '_componentBindingInfo', { ...bindingInfo, value (value) {
                            check(this === jsb.Node && arguments.length === 1 && value === wideReceiver, 'Sprite binding info preserves receiver');
                            labels.push('info');
                            return { id: 'borrowed' };
                        } });
                        define(initialized, 'add', { configurable: true, value (value) {
                            check(this === initialized && arguments.length === 1 && value === wideReceiver, 'Sprite initialized insertion preserves receiver');
                            labels.push('add');
                            throw sentinel;
                        } });
                        check(attempt('spriteShellReceiver:bindingError', () => Reflect.apply(ctor, wideReceiver, [])).error === sentinel,
                            'Sprite shell preserves the binding error');
                        equal(labels.splice(0), ['operations', 'info', 'add'], 'Sprite shell stops at initialized insertion');
                        define(initialized, 'add', { configurable: true, value (value) {
                            check(value === wideReceiver, 'Sprite borrowed insertion value');
                            labels.push('add');
                        } });
                        const primitivePrototype = BigInt.prototype;
                        const native = descriptor(primitivePrototype, '_native'), id = descriptor(primitivePrototype, '_id');
                        let borrowedFacade;
                        try {
                            define(primitivePrototype, '_native', {
                                configurable: true,
                                get () { 'use strict'; check(this === wideReceiver, 'Sprite borrowed native getter'); labels.push('native-get'); return borrowedFacade; },
                                set (value) { 'use strict'; check(this === wideReceiver, 'Sprite borrowed native setter'); labels.push('native-set'); borrowedFacade = value; },
                            });
                            define(primitivePrototype, '_id', { configurable: true, set (value) {
                                'use strict';
                                check(this === wideReceiver && value === 'borrowed' && borrowedFacade.receiver === wideReceiver, 'Sprite borrowed facade identity');
                                labels.push('id');
                                throw sentinel;
                            } });
                            check(attempt('spriteShellReceiver:writeError', () => Reflect.apply(ctor, wideReceiver, [])).error === sentinel,
                                'Sprite shell preserves the field setter error');
                            equal(labels.splice(0), ['operations', 'info', 'add', 'native-set', 'native-get', 'id'], 'Sprite borrowed facade write order');
                        } finally {
                            if (native) define(primitivePrototype, '_native', native); else Reflect.deleteProperty(primitivePrototype, '_native');
                            if (id) define(primitivePrototype, '_id', id); else Reflect.deleteProperty(primitivePrototype, '_id');
                        }
                    } finally {
                        if (oldHas) define(initialized, 'has', oldHas); else Reflect.deleteProperty(initialized, 'has');
                        if (oldAdd) define(initialized, 'add', oldAdd); else Reflect.deleteProperty(initialized, 'add');
                        define(jsb.Node, '_componentBindingInfo', bindingInfo);
                    }
                    const constructed = call('spriteShellConstruct', () => Reflect.construct(ctor, [], target));
                    check(Object.getPrototypeOf(constructed) === AlternateSpriteShell.prototype, 'Sprite shell constructed receiver');
                    equal(labels.splice(0), ['prototype', 'operations', 'object'], 'Sprite shell constructed order');
                    define(state.sprite, 'operations', { configurable: true, get () { throw sentinel; } });
                    check(attempt('spriteShellOperationsError', () => Reflect.apply(ctor, {}, [])).error === sentinel, 'Sprite shell packet error identity');
                    check(labels.length === 0, 'Sprite shell stops before borrowed work');
                } finally {
                    Object.assign = assign;
                    if (ops) define(state.sprite, 'operations', ops); else Reflect.deleteProperty(state.sprite, 'operations');
                }
                cases.spriteShellCall = true;
            })();
            if (native && state.sprite) (() => {
                const setup = state.sprite, savedType = descriptor(setup, 'type'), reflectConstruct = Reflect.construct;
                const rawType = (1n << 196n) + 3n, trace = [];
                let probe, entity;
                try {
                    define(setup, 'type', { configurable: true, get () {
                        check(this === setup, 'Sprite entity type getter receiver');
                        trace.push('type');
                        return rawType;
                    } });
                    Reflect.construct = function (target, args, newTarget) {
                        check(this === Reflect && target === setup.entity && args.length === 1 && args[0] === rawType &&
                            newTarget.name === 'BoundRenderEntity', 'Sprite entity construct arguments');
                        trace.push('construct');
                        entity = reflectConstruct(target, [savedType.value], newTarget);
                        return entity;
                    };
                    probe = call('spriteEntityConstructOverride', () => new cc.Sprite());
                    equal(trace, ['type', 'construct'], 'Sprite entity construct order');
                    check(probe._renderEntity === entity && entity._uint32SharedBuffer.buffer === entity._uint8SharedBuffer.buffer,
                        'Sprite returned entity and shared buffer identity');
                } finally {
                    Reflect.construct = reflectConstruct;
                    define(setup, 'type', savedType);
                    if (probe) probe._destroyImmediate();
                }
                cases.spriteEntityConstruct = true;
            })();
            if (state.sprite) {
                const infoDescriptor = descriptor(jsb.Node, '_componentBindingInfo');
                const wideId = (1n << 211n) + 19n;
                let actualId, checkedReads = 0, overridden;
                try {
                    define(jsb.Node, '_componentBindingInfo', {
                        ...infoDescriptor,
                        value (receiver) {
                            const info = Reflect.apply(infoDescriptor.value, this, [receiver]);
                            if (!info) return info;
                            actualId = info.id;
                            return define(info, 'id', { configurable: true, get () {
                                ++checkedReads;
                                return wideId;
                            } });
                        },
                    });
                    overridden = call('spriteRawId', () => new cc.Sprite());
                    check(overridden._id === wideId && checkedReads === 1, 'raw binding info field and single getter read');
                } finally {
                    define(jsb.Node, '_componentBindingInfo', infoDescriptor);
                    if (overridden) {
                        overridden._id = actualId;
                        overridden._destroyImmediate();
                    }
                }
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
        const collected = weak.every(value => !value.deref());
        if (!collected) throw Error('wrapper collection: ' + weak.flatMap((value, index) => value.deref() ? [index] : []).join(','));
        check(!state.probed, 'metadata not probed');
        if (override && direct) check(state.reads > 0, 'actual method.apply getter');
        check(!Object.hasOwn(jsb, 'NativeNodeRuntime') && !Object.hasOwn(jsb, 'ScriptComponent'), 'private types');
        for (const name of ['Label', 'Graphics', 'Mask', 'Sprite']) {
            const node = new cc.Node('Live renderer ' + name); node.active = false;
            director.getScene().addChild(node); node.addComponent(cc[name]);
        }
        cases.liveAtShutdown = true;
        const surface = {
            constructor: Object.getOwnPropertyNames(n2d.Sprite).sort(),
            prototype: Object.getOwnPropertyNames(n2d.Sprite.prototype).sort(),
            published: cc.Sprite === n2d.Sprite,
        };
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, direct, cases, collected, getterNotProbed: !state.probed, observations, surface }), marker + '.' + id + '.json');
        console.log('SPRITE_INIT ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
