function installPrefabComponentFieldsFixture(cc, setterIdentity) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab component fields'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_COMPONENT_FIELDS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-component-fields-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], results = [], objects = [], assets = [], trace = [], raw = Symbol('component fields');
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = n2d.Component.prototype, originalMethod = Object.getOwnPropertyDescriptor(native, 'setEnabled');
        const method = originalMethod.value, originalCall = Object.getOwnPropertyDescriptor(method, 'call'), builtinCall = method.call;
        const originalBoolean = Object.getOwnPropertyDescriptor(globalThis, 'Boolean'), boolean = globalThis.Boolean;
        const originalThrow = Object.getOwnPropertyDescriptor(cc.cclegacy, '_throw');
        let mode = '', recording = false, current = null, constructors = 0;
        const live = new cc.Node('live constructor host'); director.getScene().addChild(live); check(live.activeInHierarchy, 'active native constructor host');
        class User extends cc.Component {
            constructor() {
                super(); objects.push(this); this.peer = null;
                if (!recording) return;
                current = this; ++constructors; trace.push('ctor');
                if (mode === 'constructor-error') throw raw;
                if (mode === 'proxy-flags' || mode === 'bound-flags') {
                    const descriptor = Object.getOwnPropertyDescriptor(this, '_objFlags');
                    const set = mode === 'bound-flags' ? descriptor.set.bind(this) : new Proxy(descriptor.set, {
                        apply(target, receiver, args) {
                            trace.push('proxy-flags');
                            return Reflect.apply(target, receiver, args);
                        },
                    });
                    Object.defineProperty(this, '_objFlags', { ...descriptor, set });
                }
                for (const field of ['_enabled', '_objFlags']) {
                    if (mode !== (field === '_enabled' ? 'own-enabled' : 'own-flags') && mode !== (field === '_enabled' ? 'enabled-error' : 'flags-error')) continue;
                    const property = Object.getOwnPropertyDescriptor(this, field);
                    Object.defineProperty(this, field, { configurable: true, enumerable: true, get: property.get, set(value) { trace.push(field + ':' + value); if (mode.endsWith('-error')) throw raw; property.set.call(this, value); } });
                }
                if (mode === 'gc') jsb.garbageCollect();
                if (mode === 'mounted' || mode === 'mounted-error' || mode === 'mounted-report') { check(live._mountComponent(this, 2 | 4 | 64), 'mount actual constructor identity'); check(jsb.Node._componentActivation(this, null, false), 'activate actual constructor identity'); }
            }
            onLoad() { if (recording) trace.push('load'); }
            onEnable() { if (recording) trace.push('enable'); }
            onDisable() { if (recording) { trace.push('disable'); if (mode === 'mounted-error' || mode === 'mounted-report') throw raw; } }
        }
        cc._decorator.property()(User.prototype, 'peer'); cc._decorator.ccclass('PrefabComponentFieldsUser')(User);
        // Isolate component state from owner reassignment. The mounted case
        // deliberately retains the actual owner supplied by its constructor.
        User.__values__ = User.__values__.filter(name => name !== 'node');
        const source = new User(); source.peer = source; source._enabled = false; source._objFlags = 8;
        const asset = new cc.Prefab(); assets.push(asset); asset.data = source;
        const driver = { invoke() { this.action(); } }, call = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); };
        const restore = () => {
            Object.defineProperty(native, 'setEnabled', originalMethod);
            if (originalCall) Object.defineProperty(method, 'call', originalCall); else delete method.call;
            Object.defineProperty(globalThis, 'Boolean', originalBoolean);
            Object.defineProperty(cc.cclegacy, '_throw', originalThrow);
        };
        director.pause(); call('compile', () => asset.compileCreateFunction());
        const modes = setterIdentity ? ['normal', 'own-enabled', 'own-flags', 'proxy-flags', 'bound-flags', 'gc', 'flags-error', 'recover']
            : ['normal', 'own-enabled', 'own-flags', 'boolean', 'method', 'method-getter', 'call', 'call-getter', 'boolean-getter', 'gc', 'mounted', 'mounted-error', 'mounted-report', 'constructor-error', 'flags-error', 'enabled-error', 'recover'];
        for (mode of modes) {
            call(mode, () => {
                trace.length = 0; constructors = 0;
                if (mode === 'boolean') globalThis.Boolean = value => { if (recording) trace.push('boolean:' + value); return boolean(value); };
                if (mode === 'boolean-getter') Object.defineProperty(globalThis, 'Boolean', { configurable: true, get() { if (recording) trace.push('get-boolean'); return boolean; } });
                if (mode === 'method') native.setEnabled = function (value) { if (recording) trace.push('method:' + value); return Reflect.apply(method, this, [value]); };
                if (mode === 'method-getter') Object.defineProperty(native, 'setEnabled', { configurable: true, get() { if (recording) trace.push('get-method'); return method; } });
                if (mode === 'call') Object.defineProperty(method, 'call', { configurable: true, value(receiver, value) { if (recording) trace.push('call:' + value); return Reflect.apply(method, receiver, [value]); } });
                if (mode === 'call-getter') Object.defineProperty(method, 'call', { configurable: true, get() { if (recording) trace.push('get-call'); return builtinCall; } });
                const disableFailed = mode === 'mounted-error' || mode === 'mounted-report';
                if (disableFailed) cc.cclegacy._throw = error => { check(error === raw, 'original lifecycle exception'); trace.push('report'); if (mode === 'mounted-error') throw error; };
                recording = true; let value, thrown;
                try { value = asset._createFunction(); } catch (error) { thrown = error; } finally { recording = false; restore(); }
                check(thrown === (disableFailed || mode.endsWith('-error') ? raw : undefined), 'original constructor or setter exception');
                if (value) {
                    check(value === current && value instanceof User && value.peer === value && constructors === 1, 'actual ScriptComponent identity and cycle');
                    check(!value._enabled && (value._objFlags & 8) !== 0, 'component state copied');
                    if (mode === 'mounted') check(value.node === live && (value._objFlags & 0x4000) !== 0 && trace.join() === 'ctor,load,enable,disable', 'runtime flags and original activation order');
                    else check(value.node === null, 'fresh component stays unattached');
                }
                if (mode === 'flags-error') check(current._enabled, 'flags error stops subsequent enabled write');
                if (mode === 'proxy-flags') check(trace.join() === 'ctor,proxy-flags', 'wrapped setter invoked exactly once');
                // Release propagates onDisable to the caller before reporting or writing later fields.
                if (disableFailed) check(current.peer === null && !current._enabled && trace.join() === 'ctor,load,enable,disable', 'native lifecycle exception stops later fields');
                results.push({ mode, trace: trace.slice(), constructors, failed: !!thrown });
            });
        }
        call('native-types', () => {
            const names = ['UITransform','UIOpacity','Sprite','Label','Mask','Graphics','RichText','Widget','Button','Toggle','ToggleContainer','Camera','RenderRoot2D','Canvas'];
            for (const name of names) {
                const original = new cc[name](); objects.push(original); original._enabled = false; original._objFlags = 8;
                const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = original; prefab.compileCreateFunction();
                const value = prefab._createFunction(); objects.push(value);
                check(value instanceof cc[name] && !value._enabled && (value._objFlags & 8) !== 0 && value.node === null, 'native base state: ' + name);
            }
            results.push({ mode: 'native-types', types: names });
        });
        current = driver.action = null; for (const object of objects.reverse()) object._destroyImmediate(); live._destroyImmediate(); for (const prefab of assets) prefab.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json'); jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_COMPONENT_FIELDS ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
