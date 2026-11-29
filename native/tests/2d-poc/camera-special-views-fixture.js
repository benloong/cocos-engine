function observeCameraSpecialViews() {
    const state = globalThis.__cameraSpecialViews = { descriptor: Object.getOwnPropertyDescriptor, define: Object.defineProperties };
    Object.getOwnPropertyDescriptor = function (target, name) {
        const value = state.descriptor(target, name);
        if (target === jsb.CameraComponent?.prototype && name === 'visibility') state.mask = value;
        return value;
    };
    Object.defineProperties = function (target, properties) {
        if (target === jsb.CameraComponent?.prototype && properties._color && properties._rect && properties.visibility) state.views = properties;
        return state.define(target, properties);
    };
}
function installCameraSpecialViewsFixture(cc, mode) {
    const state = globalThis.__cameraSpecialViews;
    Object.getOwnPropertyDescriptor = state.descriptor; Object.defineProperties = state.define;
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Camera special views'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CAMERA_VIEWS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const native = mode === 'ON', observations = [], math = [], camera = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'camera-views-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const signature = value => ({ name: value.name, length: value.length, keys: Reflect.ownKeys(value).map(String) });
        const color = {};
        for (const [channel, value] of [['a', 255], ['b', 33], ['g', 22], ['r', 11]]) Object.defineProperty(color, channel, { get() { trace.push(channel); return { valueOf() { trace.push(channel + ':number'); return value; } }; } });
        const bits = call('color-to-bits', () => cc.Color.toUint32(color));
        check(bits === 4280358411, 'packed color bits'); math.push({ bits, trace: trace.splice(0), signature: signature(cc.Color.toUint32) });
        const raw = Symbol('camera view failure');
        const bad = { get a() { trace.push('a'); return 1n; }, get b() { throw raw; } };
        const badBits = attempt('color-bigint-error', () => cc.Color.toUint32(bad));
        check(badBits.error instanceof TypeError && trace.join() === 'a', 'bitwise bigint rejects before next channel'); math.push({ error: badBits.error.name, message: badBits.error.message, trace: trace.splice(0) });
        const symbolColor = { get a() { throw raw; } };
        check(attempt('color-raw-error', () => cc.Color.toUint32(symbolColor)).error === raw, 'color raw getter identity');
        const rect = new cc.Rect();
        const input = {}; for (const [index, name] of ['x', 'y', 'width', 'height'].entries()) Object.defineProperty(input, name, { get() { trace.push(name); return index + 2; } });
        check(call('rect-set-object', () => rect.set(input)) === rect, 'Rect.set return');
        math.push({ values: [rect.x, rect.y, rect.width, rect.height], trace: trace.splice(0), set: signature(rect.set), equals: signature(rect.equals) });
        call('rect-set-scalar', () => rect.set(-0, NaN, undefined, null));
        math.push({ values: [rect.x, rect.y, rect.width, rect.height], negative: Object.is(rect.x, -0) });
        const first = {}, second = {};
        for (const name of ['x', 'y', 'width', 'height']) {
            Object.defineProperty(first, name, { get() { trace.push('self:' + name); return name === 'x' ? 1 : 0; } });
            Object.defineProperty(second, name, { get() { trace.push('other:' + name); return 0; } });
        }
        check(!call('rect-equals-short-circuit', () => cc.Rect.prototype.equals.call(first, second)), 'Rect.equals early exit');
        math.push({ trace: trace.splice(0) });
        check(call('rect-equals', () => rect.equals(new cc.Rect())), 'Rect equality');
        check(attempt('rect-null-error', () => rect.set(null)).error instanceof TypeError, 'Rect null input');
        const partial = {};
        Object.defineProperty(partial, 'y', { value: 0, writable: false });
        check(attempt('rect-partial-error', () => cc.Rect.prototype.set.call(partial, 1, 2, 3, 4)).error instanceof TypeError && partial.x === 1 && !Object.hasOwn(partial, 'width'), 'Rect partial write');
        math.push({ partialX: partial.x });
        math.push({ constructor: signature(cc.Rect), factory: signature(cc.rect), constructorIdentity: cc.Rect.prototype.constructor === cc.Rect, factoryIdentity: cc.rect.prototype.constructor === cc.rect });
        const constructed = call('rect-constructor', () => new cc.Rect(input));
        check(constructed.x === 2 && constructed.height === 5, 'Rect constructor object overload'); math.push({ trace: trace.splice(0) });
        check(call('rect-factory', () => cc.rect(1, 2, 3, 4)).width === 3, 'Rect factory');
        check(call('rect-factory-new', () => new cc.rect(1, 2, 3, 4)) instanceof cc.Rect, 'Rect factory construction');
        check(attempt('rect-call-rejected', () => cc.Rect()).error instanceof TypeError, 'Rect requires new');
        check(attempt('rect-constructor-null', () => new cc.Rect(null)).error instanceof TypeError, 'Rect null constructor input');
        class DerivedRect extends cc.Rect {}
        check(call('rect-derived', () => new DerivedRect(1, 2, 3, 4)) instanceof DerivedRect, 'Rect subclass');
        function Alternate() {}
        const alternate = call('rect-new-target', () => Reflect.construct(cc.Rect, [1, 2, 3, 4], Alternate));
        check(alternate instanceof Alternate && alternate.width === 3, 'Rect newTarget');
        Alternate.prototype = 1;
        const primitivePrototype = call('rect-primitive-prototype', () => Reflect.construct(cc.Rect, [1], Alternate));
        check(Object.getPrototypeOf(primitivePrototype) === Object.prototype && primitivePrototype.height === 0, 'Rect primitive prototype');
        let partialInstance;
        function Partial() {}
        Object.defineProperty(Partial.prototype, 'x', { set(value) { partialInstance = this; Object.defineProperty(this, 'x', { value, configurable: true, enumerable: true, writable: true }); } });
        Object.defineProperty(Partial.prototype, 'y', { value: 0, writable: false });
        const constructorError = attempt('rect-constructor-partial-error', () => Reflect.construct(cc.Rect, [1, 2, 3, 4], Partial));
        check(constructorError.error instanceof TypeError && partialInstance.x === 1 && !Object.hasOwn(partialInstance, 'width'), 'Rect constructor partial state');
        math.push({ partial: partialInstance.x });
        const parent = Object.getPrototypeOf(cc.Rect);
        Object.setPrototypeOf(cc.Rect, function (...args) { trace.push(['parent', args.length, new.target === cc.Rect]); return { parent: true }; });
        try {
            const changedParent = call('rect-dynamic-parent', () => new cc.Rect(1, 2, 3, 4));
            const clonedParent = call('rect-clone-dynamic-parent', () => cc.Rect.prototype.clone.call(constructed));
            check(changedParent.parent && clonedParent.parent && changedParent.x === 1 && clonedParent.x === 2, 'Rect dynamic parent result');
        } finally { Object.setPrototypeOf(cc.Rect, parent); }
        math.push({ trace: trace.splice(0) });
        const restored = cc.deserialize({ __type__: 'cc.Rect', x: constructed.x, y: constructed.y, width: constructed.width, height: constructed.height });
        check(restored instanceof cc.Rect && restored.x === constructed.x && cc.js.getClassByName('cc.Rect') === cc.Rect && cc.js.getClassById(cc.js.getClassId(cc.Rect)) === cc.Rect, 'Rect serialization/registry identity');
        const direct = !!state.views;
        let weak;
        if (direct) {
            const proto = cc.Camera.prototype;
            const get = (name, receiver) => Object.getOwnPropertyDescriptor(proto, name).get.call(receiver);
            const set = (name, receiver, value) => Object.getOwnPropertyDescriptor(proto, name).set.call(receiver, value);
            const shape = Object.keys(state.views).map(name => { const value = Object.getOwnPropertyDescriptor(proto, name); return [name, value.configurable, value.enumerable, value.get?.name, value.get?.length, value.set?.name, value.set?.length]; });
            check(Object.getOwnPropertyDescriptor(proto, 'visibility').get === Object.getOwnPropertyDescriptor(proto, '_visibility').get, 'visibility getter alias'); camera.push({ shape });
            const fake = Object.create(proto), rendered = { marker: true };
            fake._native = { getCamera() { trace.push('getCamera'); return rendered; }, getColor() { trace.push('getColor'); return 0x09080706; }, setColor(value) { trace.push(['setColor', value]); },
                getViewport() { trace.push('getViewport'); return { x: 1, y: 2, width: 3, height: 4 }; }, setViewport(value) { trace.push(['setViewport', value.x, value.y, value.width, value.height]); },
                getTargetTexture() { trace.push('getTexture'); return 0; }, setTargetTexture(value) { trace.push(['setTexture', value]); }, createCamera() { trace.push('createCamera'); } };
            fake._colorValue = new cc.Color(); fake._lastColor = undefined; fake._lastViewport = new cc.Rect(); fake._rectValue = new cc.Rect();
            check(call('camera-get', () => fake.camera) === rendered && call('camera-alias', () => fake._camera) === rendered, 'camera alias');
            const view = call('color-view', () => fake.clearColor);
            check(view === fake._colorValue && view.r === 6 && view.a === 9, 'color cache');
            call('color-view-cached', () => fake._color);
            call('color-write', () => { fake.clearColor = new cc.Color(1, 2, 3, 4); });
            camera.push({ rgba: [view.r, view.g, view.b, view.a], trace: trace.splice(0) });
            const viewport = call('viewport-view', () => fake.rect); check(viewport === fake._rectValue && viewport.x === 1 && viewport.height === 4, 'viewport cache');
            call('viewport-cached', () => fake._rect);
            call('viewport-write', () => { fake.rect = new cc.Rect(5, 6, 7, 8); });
            camera.push({ viewport: [fake.rect.x, fake.rect.y, fake.rect.width, fake.rect.height], trace: trace.splice(0) });
            check(call('texture-null', () => fake.targetTexture) === null, 'falsy target texture'); call('texture-write', () => { fake.targetTexture = 7; });
            fake._native = null;
            check(call('optional-native-color', () => fake._color) === fake._colorValue, 'optional native color');
            check(call('optional-native-viewport', () => fake._rect) === fake._rectValue, 'optional native viewport');
            check(call('optional-native-texture', () => fake._targetTexture) === null, 'optional native texture');
            camera.push({ trace: trace.splice(0) });
            const maskGet = state.mask.get, maskSet = state.mask.set;
            const previousGetCall = Object.getOwnPropertyDescriptor(maskGet, 'call'), previousSetCall = Object.getOwnPropertyDescriptor(maskSet, 'call');
            Object.defineProperty(maskGet, 'call', { configurable: true, get() { trace.push('get.call'); return function (receiver) { trace.push(['get', receiver === fake]); return 0xffffffff; }; } });
            Object.defineProperty(maskSet, 'call', { configurable: true, get() { trace.push('set.call'); return function (receiver, value) { trace.push(['set', receiver === fake, value]); }; } });
            try {
                call('visibility-signed-write', () => set('visibility', fake, -1));
                check(call('visibility-signed-read', () => get('visibility', fake)) === -1, 'signed visibility');
                call('visibility-unsigned-write', () => set('_visibility', fake, 0xffffffff));
                check(call('visibility-unsigned-read', () => get('_visibility', fake)) === 0xffffffff, 'unsigned visibility');
                const conversion = { valueOf() { trace.push('number'); return -2; } };
                call('visibility-conversion-order', () => set('visibility', fake, conversion));
                const bigintError = attempt('visibility-bigint-error', () => set('visibility', fake, -1n));
                check(bigintError.error instanceof TypeError && fake._signedVisibility === true, 'visibility partial state'); camera.push({ bigintMessage: bigintError.error.message });
            } finally {
                if (previousGetCall) Object.defineProperty(maskGet, 'call', previousGetCall); else delete maskGet.call;
                if (previousSetCall) Object.defineProperty(maskSet, 'call', previousSetCall); else delete maskSet.call;
            }
            camera.push({ trace: trace.splice(0) });
            fake._native = { get getColor() { throw raw; } };
            check(attempt('native-getter-error', () => fake._color).error === raw, 'native getter error identity');
            const post = Object.create(proto), target = {};
            let reads = 0;
            Object.defineProperty(post, '_camera', { configurable: true, get() { trace.push(['camera', ++reads]); return target; } });
            call('postprocess-write', () => { post.postProcess = 17; });
            call('postprocess-enabled', () => { post.usePostProcess = true; });
            check(call('postprocess-read', () => post.postProcess) === 17 && call('postprocess-enabled-read', () => post.usePostProcess) === true, 'post fields');
            check(reads === 4 && target.postProcess === 17 && target.usePostProcess === true, 'post camera lookup order');
            camera.push({ trace: trace.splice(0), post: target });
            fake._native = { createCamera() { trace.push('create'); }, setColor(value) { trace.push(['color', value]); }, setViewport(value) { trace.push(['viewport', value.x]); } };
            call('create-method', () => proto._createCamera.call(fake));
            call('restore-method', () => proto._restoreNativeProperties.call(fake));
            fake.node = { emit(...args) { trace.push(['emit', args[0], args[1] === fake]); } };
            call('target-event', () => proto._onTargetTextureChanged.call(fake));
            fake.node = null; call('target-event-optional', () => proto._onTargetTextureChanged.call(fake));
            Object.defineProperty(fake, 'camera', { configurable: true, get() { trace.push('camera'); return target; } }); fake._postProcess = 23; fake._usePostProcess = false;
            call('camera-created-method', () => proto._onCameraCreated.call(fake));
            camera.push({ trace: trace.splice(0), post: target });
            let real = new cc.Camera();
            call('real-visibility', () => { real.visibility = -7; check(real.visibility === -7, 'real signed mask'); real.visibility = 0x80000000; check(real.visibility === 0x80000000, 'real unsigned mask'); });
            call('real-color', () => { real.clearColor = new cc.Color(9, 8, 7, 6); check(real.clearColor.r === 9 && real.clearColor.a === 6, 'real color'); });
            call('real-viewport', () => { real.rect = new cc.Rect(0.1, 0.2, 0.6, 0.7); check(Math.abs(real.rect.x - 0.1) < 1e-6, 'real viewport'); });
            const realOwner = new cc.Node('created-camera'); realOwner.active = false; realOwner._components = [real]; realOwner._components;
            call('real-create-camera', () => proto._createCamera.call(real));
            check(real.camera && real._renderCamera === real.camera, 'actual render camera creation callback');
            call('real-postprocess', () => { real.postProcess = null; real.usePostProcess = true; check(real.camera.usePostProcess === true, 'actual render camera post state'); });
            const node = new cc.Node('camera-clone'); node.active = false; node.addComponent(cc.Camera); node.addComponent(cc.Canvas);
            const cloned = call('real-canvas-camera-clone', () => cc.instantiate(node)); check(cloned.getComponent(cc.Camera) && cloned.getComponent(cc.Canvas), 'actual Camera clone');
            cloned._destroyImmediate(); node._destroyImmediate();
            realOwner._destroyImmediate(); weak = new WeakRef(real); real = null;
        }
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        if (weak) check(!weak.deref(), 'Camera wrapper collection');
        director.resume();
        console.log('CAMERA_VIEWS ' + JSON.stringify({ native, restarted, direct, observations, math, camera, collected: !weak || !weak.deref() }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
