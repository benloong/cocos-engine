function installColorViewsObserver(override) {
    const setup = jsb.Node._installNativeShell, state = globalThis.__colorViews = { reads: 0, probed: false };
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        const packet = args[1]?.colorView;
        if (packet) {
            state.packet = packet;
            if (override) {
                const get = packet.bindings.get;
                Object.defineProperty(packet.bindings, 'get', { configurable: true, get() { ++state.reads; return get; } });
            }
        }
        const before = state.reads, result = Reflect.apply(setup, this, args);
        if (packet) state.functions = result || packet.functions;
        state.probed ||= state.reads !== before;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installColorViewsFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene, restart = ['ON', 'OLD'].includes(mode);
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Color views'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COLOR_VIEWS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const state = globalThis.__colorViews, marker = jsb.fileUtils.getWritablePath() + 'color-views-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, weak = [], sentinel = Symbol('error'), descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const equal = (actual, expected, label) => check(JSON.stringify(actual) === JSON.stringify(expected), label);
        const rgba = value => [value.r, value.g, value.b, value.a];
        const functions = state.functions;
        if (functions) {
            cases.native = Object.values(functions).map(value => Function.prototype.toString.call(value).includes('[native code]'));
            check(cases.native.every(value => value === (mode === 'ON')), 'native exports');
            check(functions.create.name === 'nativeColorView' && functions.create.length === 1 && functions.write.length === 2 && functions.detach.length === 1, 'function signatures');
            let bits = 0x80402010, reads = 0, writes = 0;
            const backend = { getColorBits() { check(this === backend, 'backend get this'); ++reads; return bits; },
                setColorRGBA(r, g, b, a) { check(this === backend, 'backend set this'); ++writes; bits = (r | g << 8 | b << 16 | a << 24) >>> 0; } };
            let owner = { _native: backend }, view = call('create', () => functions.create(owner));
            let data = view._data;
            check(view instanceof cc.Color && data instanceof Uint8ClampedArray && !ArrayBuffer.isView(data), 'proxy shape');
            const property = descriptor(view, '_data'); check(property.configurable && property.enumerable && property.writable, 'data descriptor');
            equal(call('read', () => rgba(view)), [16, 32, 64, 128], 'native read');
            check(call('constructor', () => data.constructor) === Uint8ClampedArray, 'constructor not wrapped');
            equal(call('iterate', () => Array.from(data)), [16, 32, 64, 128], 'iterator binding');
            call('scalar', () => { view.r = 71.5; }); check((bits & 255) === 72, 'clamped scalar publication');
            call('bulkSet', () => data.set([3, 5, 7, 11])); check(bits === 0x0b070503, 'bulk publication');
            check(call('fill', () => data.fill(13, 1, 3)) === data, 'fill identity'); equal(rgba(view), [3, 13, 13, 11], 'fill values');
            check(call('copyWithin', () => data.copyWithin(0, 2)) === data, 'copy identity'); equal(rgba(view), [13, 11, 13, 11], 'copy values');
            check(call('reverse', () => data.reverse()) === data, 'reverse identity'); equal(rgba(view), [11, 13, 11, 13], 'reverse values');
            check(call('sort', () => data.sort((a, b) => b - a)) === data, 'sort identity'); equal(rgba(view), [13, 13, 11, 11], 'sort values');
            const mapped = call('map', () => data.map(value => value + 1)); check(mapped !== data && ArrayBuffer.isView(mapped), 'map result'); equal(Array.from(mapped), [14, 14, 12, 12], 'map values');
            const alias = call('subarray', () => data.subarray(0, 2)), count = writes;
            call('aliasWrite', () => { alias[0] = 37; }); check(writes === count, 'raw alias does not publish');
            check(call('aliasRefresh', () => view.r) === 13 && alias[0] === 13, 'native authority refreshes alias');
            check(call('wrapperIdentity', () => data.fill !== data.fill), 'uncached method wrappers');
            const before = writes; call('colorSet', () => view.set(17, 19, 23, 29)); check(writes === before + 4 && bits === 0x1d171311, 'per-channel publication');
            const copied = call('clone', () => view.clone()); equal(rgba(copied), [17, 19, 23, 29], 'color clone');
            call('write', () => functions.write(view, { r: 31, g: 37, b: 41, a: 43 })); check(bits === 0x2b29251f, 'write view');
            const getter = backend.getColorBits; backend.getColorBits = () => { throw sentinel; };
            let failed = attempt('readError', () => view.g); check(failed.threw && failed.error === sentinel, 'raw read error'); backend.getColorBits = getter;
            const setter = backend.setColorRGBA; backend.setColorRGBA = () => { throw sentinel; };
            failed = attempt('publishError', () => data.fill(61)); check(failed.threw && failed.error === sentinel, 'raw publish error'); backend.setColorRGBA = setter;
            check(call('afterPublishError', () => view.r) === 31, 'refresh after failed publication');
            const order = [];
            failed = attempt('valueError', () => functions.write(view, { get r() { order.push('r'); return 71; }, get g() { order.push('g'); throw sentinel; } }));
            check(failed.threw && failed.error === sentinel && bits === 0x2b29251f, 'read before bulk write'); equal(order.splice(0), ['r', 'g'], 'value read order');
            const raw = state.packet.bindings.get(view).bytes, get = Reflect.get, apply = Reflect.apply, string = globalThis.String;
            const has = descriptor(state.packet.writes, 'has'), symbol = Symbol('method');
            const selected = function (a, b) { check(this === raw && a === 3 && b === 5, 'selected method receiver'); order.push('method'); return 101; };
            Reflect.get = function (target, key, receiver) { if (target === raw && key === symbol) { order.push('get'); return selected; } return get(target, key, receiver); };
            Reflect.apply = function (fn, receiver, args) { order.push('apply'); return apply(fn, receiver, args); };
            globalThis.String = function (value) { order.push('String'); return string(value); };
            define(state.packet.writes, 'has', { configurable: true, get() { order.push('has:get'); return function (key) { check(this === state.packet.writes && key === string(symbol), 'writes has receiver'); order.push('has:call'); return false; }; } });
            check(call('reflectSelections', () => data[symbol](3, 5)) === 101, 'selected result');
            Reflect.get = get; Reflect.apply = apply; globalThis.String = string;
            if (has) define(state.packet.writes, 'has', has); else delete state.packet.writes.has;
            equal(order.splice(0), ['get', 'apply', 'method', 'has:get', 'String', 'has:call'], 'actual Reflect/String/Set order');
            const proxyType = globalThis.Proxy; globalThis.Proxy = function () { throw sentinel; };
            failed = attempt('proxyError', () => functions.create(owner)); globalThis.Proxy = proxyType; check(failed.threw && failed.error === sentinel, 'actual Proxy constructor');
            const defineDesc = descriptor(Object, 'defineProperty'), binding = state.packet.bindings.get(view), bytes = descriptor(binding, 'bytes'), cachedFill = data.fill;
            define(binding, 'bytes', { configurable: true, get() { order.push('bytes'); return raw; } });
            define(Object, 'defineProperty', { configurable: true, get() { order.push('define:get'); return function (...args) { order.push('define:call'); return apply(define, Object, args); }; } });
            owner._native = null;
            call('detachOrder', () => functions.detach(view));
            define(Object, 'defineProperty', defineDesc); define(binding, 'bytes', bytes);
            equal(order.splice(0), ['define:get', 'bytes', 'define:call'], 'detach callee before bytes');
            check(ArrayBuffer.isView(view._data) && !state.packet.bindings.has(view) && binding.owner === null, 'detached snapshot');
            const detachedWrites = writes;
            check(call('cachedAfterDetach', () => cachedFill(79)) === data, 'cached method retains original proxy');
            equal(rgba(view), [79, 79, 79, 79], 'retained byte target'); check(writes === detachedWrites, 'detached does not publish');
            call('detachAgain', () => functions.detach(view));
            const unknown = new cc.Color();
            failed = attempt('writeUnknown', () => functions.write(unknown, cc.Color.WHITE)); check(failed.threw && failed.error instanceof TypeError, 'unknown binding error');
            const fake = { _native: null }, noBackend = call('nullBackend', () => functions.create(fake));
            call('writeNullBackend', () => functions.write(noBackend, { r: 83, g: 89, b: 97, a: 101 })); equal(rgba(noBackend), [83, 89, 97, 101], 'null backend local bytes');
            functions.detach(noBackend); cases.proxy = true; cases.getterReads = reads > 0; cases.writes = writes;
            owner = view = data = null;
            (() => {
                const owner = { _native: backend }, view = functions.create(owner), method = view._data.reverse;
                weak.push(new WeakRef(owner), new WeakRef(view), new WeakRef(method)); functions.detach(view);
            })();
        }
        if (['ON', 'BEFORE', 'OLD'].includes(mode)) {
            let sprite = new cc.Sprite(), view = sprite._colorValue, data = view._data;
            call('realSet', () => data.set([107, 109, 113, 127]));
            equal(call('realRead', () => rgba(view)), [107, 109, 113, 127], 'real component view');
            const retained = call('realMethod', () => data.fill);
            sprite._destroyImmediate();
            check(ArrayBuffer.isView(view._data), 'real component detach');
            call('realDetached', () => retained(131)); equal(rgba(view), [131, 131, 131, 131], 'real detached target');
            weak.push(new WeakRef(sprite)); sprite = view = data = null; cases.real = true;
        } else {
            const plain = new cc.Color(3, 5, 7, 11);
            call('portableWrite', () => { plain.r = 17; }); equal(call('portableRead', () => rgba(plain)), [17, 5, 7, 11], 'portable color');
            cases.portable = true;
        }
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = weak.every(value => !value.deref()); check(collected, 'view/owner/method collection');
        check(!state.probed, 'metadata not probed'); if (override && functions) check(state.reads > 0, 'actual weak map getter');
        check(!Object.hasOwn(jsb, 'NativeColorView') && !Object.hasOwn(jsb, 'NativeNodeRuntime'), 'private runtime');
        const live = new cc.Node('Live color at VM shutdown');
        director.getScene().addChild(live); live.addComponent(cc.Sprite).color = new cc.Color(137, 139, 149, 151);
        cases.liveAtShutdown = true;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, cases, collected, getterNotProbed: !state.probed, observations }), marker + '.' + id + '.json');
        console.log('COLOR_VIEWS ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
