function installPipelineDecodeObserver(override, codecProfile) {
    const original = jsb.Node._installNativeShell, state = globalThis.__pipelineDecode = { observations: [], reads: 0 };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.renderPipelineServices;
        const first = !state.done && !state.setup && setup;
        if (first) {
            state.setup = setup;
            state.codecProfile = codecProfile;
            if (codecProfile.startsWith('registered-codec')) {
                const { inflate, decompress } = setup.layoutCodec;
                if (inflate !== setup.zlib.Inflate || decompress !== inflate.prototype.decompress ||
                    !Function.prototype.toString.call(inflate).includes('registered-inflate-fixture') ||
                    !Function.prototype.toString.call(decompress).includes('registered-decompress-fixture')) {
                    throw Error('expected rewritten engine codec identities');
                }
            } else if (codecProfile === 'legacy-codec') {
                if (Object.hasOwn(setup, 'layoutCodec')) throw Error('expected an old pipeline services packet');
                Object.setPrototypeOf(setup, Object.create(Object.getPrototypeOf(setup), {
                    layoutCodec: { get() { throw Error('inherited codec registration getter ran'); } },
                }));
            }
        }
        const result = Reflect.apply(original, this, args);
        if (first) {
            if (result?.init) {
                const init = result.init;
                result.init = new Proxy(init, { apply(target, receiver, values) {
                    result.init = init;
                    const restores = [];
                    if (override) {
                        const factory = state.setup.namespace.Factory;
                        for (const [owner, name] of [[state.setup.namespace, 'Factory'], [factory, 'init']]) {
                            const descriptor = Object.getOwnPropertyDescriptor(owner, name), value = owner[name];
                            Object.defineProperty(owner, name, { configurable: true, get() { ++state.reads; return value; } });
                            restores.push(() => Object.defineProperty(owner, name, descriptor));
                        }
                    }
                    const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
                    try { state.observations.push('actualPipelineInit'); if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('pipeline init observation'); return driver.value; }
                    finally { for (const restore of restores.reverse()) restore(); }
                } });
            }
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installPipelineDecodeFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native layout decoder'), unloaded, launched);
        setTimeout(() => { try { run(); } catch (error) { console.error('PIPELINE_DECODE_FAILED ' + error.stack); cc.game.end(); } }, 250); return true;
    };
    function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, state = globalThis.__pipelineDecode; state.done = true;
        const observations = state.observations.slice(), corpus = JSON.parse(jsb.fileUtils.getStringFromFile('pipeline-decode-corpus.json'));
        check(corpus.length === 514 && (mode === 'OFF' || state.setup?.zlib), 'actual engine codec metadata');
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), publicNative = source(cc.rendering.init);
        check(publicNative === (mode !== 'OFF'), 'public services selection');
        check(JSON.stringify(observations) === JSON.stringify(publicNative ? ['actualPipelineInit'] : []), 'startup observation');
        if (override && publicNative) check(state.reads === 2, 'actual startup getters');
        const zlib = state.setup?.zlib || fixtureZlib(), raw = Symbol('decoder'), order = [], Inflate = zlib.Inflate;
        let received, called = 0;
        const factory = { get init() { order.push('init-get'); return function (device, data) { check(this === factory && device === raw && arguments.length === 2, 'factory receiver/arguments'); ++called; received = data; order.push('init'); return raw; }; } };
        const setup = { ...state.setup, zlib, namespace: { get Factory() { order.push('Factory'); return factory; } } };
        const api = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: setup }) || legacyPipelineServices(setup);
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const digest = bytes => { let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return value >>> 0; };
        function layout(text) {
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', bytes = new Uint8Array(text.length * 3 / 4 + 8);
            bytes.fill(255, 0, 4); let bits = 0, value = 0, index = 8;
            for (const character of text) { if (character === '=') break; value = (value << 6) | chars.indexOf(character); bits += 6; if (bits >= 8) { bits -= 8; bytes[index++] = (value >>> bits) & 255; } }
            return bytes.slice(0, index).buffer;
        }
        let stored, dynamic;
        const outcomes = [];
        for (const [index, value] of corpus.entries()) {
            const buffer = layout(value.bytes), before = called; order.length = 0;
            const result = attempt('corpus-' + index, () => api.init(raw, buffer));
            if (value.error) { check(result.threw && result.error.name === value.error.name && result.error.message === value.error.message && called === before, 'legacy error corpus-' + index); outcomes.push({ error: value.error }); }
            else { check(!result.threw && result.value === undefined && received instanceof ArrayBuffer && received.byteLength === value.capacity && digest(new Uint8Array(received)) === value.digest && called === before + 1, 'decoded bytes/capacity corpus-' + index); outcomes.push({ capacity: value.capacity, digest: value.digest }); }
            if (value.label.size === 100000 && value.label.pattern === 0 && value.label.level === 0) stored = buffer;
            if (value.label.size === 100000 && value.label.pattern === 0 && value.label.level === 6 && !value.label.variant && value.label.strategy === 0) dynamic = buffer;
        }
        check(stored && dynamic, 'stored and dynamic fixtures'); order.length = 0;
        const typed = Uint8Array.prototype, typedParent = Object.getPrototypeOf(typed), bufferDescriptor = Object.getOwnPropertyDescriptor(typedParent, 'buffer');
        const patch = (owner, name, descriptor, action) => { const previous = Object.getOwnPropertyDescriptor(owner, name); Object.defineProperty(owner, name, { configurable: true, ...descriptor }); try { return action(); } finally { if (previous) Object.defineProperty(owner, name, previous); else delete owner[name]; } };
        patch(typed, 'buffer', { get() { order.push('buffer'); return bufferDescriptor.get.call(this); } }, () => call('bufferGetterOrder', () => api.init(raw, stored)));
        check(JSON.stringify(order.splice(0)) === JSON.stringify(['Factory', 'init-get', 'buffer', 'init']), 'Factory selected before actual buffer getter');
        let reads = 0; const set = typed.set;
        patch(typed, 'set', { value: function (...args) { ++reads; return Reflect.apply(set, this, args); } }, () => call('typedSetOverride', () => api.init(raw, stored))); check(reads > 0, 'actual typed set override');
        patch(typed, 'subarray', { get() { ++reads; throw raw; } }, () => { const before = called, result = attempt('subarrayGetterFailure', () => api.init(raw, stored)); check(result.threw && result.error === raw && called === before, 'subarray raw error'); });
        const ctor = Uint8Array; reads = 0;
        patch(ctor, Symbol.species, { get() { ++reads; return ctor; } }, () => call('typedSpeciesOverride', () => api.init(raw, stored))); check(reads > 0, 'actual species getter');
        const number = Number; reads = 0;
        patch(globalThis, 'Number', { get() { ++reads; return number; } }, () => call('numberGlobalGetter', () => api.init(raw, dynamic))); check(reads > 0, 'actual Number lookup');
        const decompress = Inflate.prototype.decompress; reads = 0;
        patch(Inflate.prototype, 'decompress', { get() { ++reads; return decompress; } }, () => call('decompressGetter', () => api.init(raw, dynamic))); check(reads === 1, 'decompress getter not pre-probed');
        reads = 0;
        patch(Inflate.prototype, 'input', { set(value) { ++reads; Object.defineProperty(this, 'input', { value, configurable: true, writable: true }); } }, () => call('inflaterFieldSetter', () => api.init(raw, dynamic))); check(reads === 1, 'actual inherited constructor setter');
        reads = 0;
        patch(Object.prototype, 'bufferSize', { get() { ++reads; return 0; } }, () => call('inheritedOptionGetter', () => api.init(raw, dynamic))); check(reads === 1, 'actual inherited option getter');
        let constructions = 0;
        const customSetup = { ...setup, zlib: { Inflate: new Proxy(Inflate, { construct(target, values, newTarget) { ++constructions; return Reflect.construct(target, values, newTarget); } }) } };
        const custom = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: customSetup }) || legacyPipelineServices(customSetup);
        call('inflaterProxy', () => custom.init(raw, dynamic)); check(constructions === 1, 'actual constructor Proxy');
        const nativeSetup = { ...setup, zlib: { Inflate: Uint8Array } };
        const nativeCtor = jsb.Node._installNativeShell?.length === 5 && jsb.Node._installNativeShell(undefined, { renderPipelineServices: nativeSetup }) || legacyPipelineServices(nativeSetup);
        const missingMethod = attempt('nativeConstructorOverride', () => nativeCtor.init(raw, stored)); check(missingMethod.threw && missingMethod.error instanceof TypeError, 'unknown native constructor preserved');
        if (state.codecProfile) {
            const output = Uint8Array.of(8, 9);
            patch(Inflate.prototype, 'decompress', { value() {
                check(this instanceof Inflate && arguments.length === 0, 'custom decompressor receiver and arguments');
                return output;
            } }, () => call('decompressDataOverride', () => api.init(raw, stored)));
            check(received === output.buffer, 'custom decompressor output');
            const create = options => jsb.Node._installNativeShell(undefined, { renderPipelineServices: options });
            let registrationReads = 0;
            const malformedSetup = { ...setup, get layoutCodec() { ++registrationReads; throw raw; } };
            const malformed = create(malformedSetup);
            call('codecAccessorFallback', () => malformed.init(raw, stored));
            check(registrationReads === 0, 'registration accessor must not run');
            if (state.codecProfile.startsWith('registered-codec')) {
                const packet = { inflate: Inflate, decompress };
                const snapshotted = create({ ...setup, layoutCodec: packet });
                packet.inflate = null;
                packet.decompress = null;
                call('codecSnapshot', () => snapshotted.init(raw, stored));
            }
        }
        const result = { mode, override, publicNative, observations, outcomes, overrides: true };
        const marker = jsb.fileUtils.getWritablePath() + 'pipeline-decode-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('PIPELINE_DECODE ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
