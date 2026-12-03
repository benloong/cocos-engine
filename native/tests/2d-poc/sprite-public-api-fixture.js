function observeSpritePublicAPI() {
    const install = jsb.Node._installNativeShell;
    globalThis.__spriteDiagnosticState = null;
    globalThis.__spriteDiagnosticApi = null;
    globalThis.__rendererColorTest = null;
    if (install?.length !== 5) return;
    const wrapped = function (...args) {
        const result = Reflect.apply(install, this, args);
        if (args[1]?.diagnosticsState && result?.state) globalThis.__spriteDiagnosticState = result.state;
        if (args[1]?.sprite?.api) globalThis.__spriteDiagnosticApi = args[1].sprite.api;
        if (args[1]?.colorView && result?.detach) globalThis.__rendererColorTest = { ...result, bindings: args[1].colorView.bindings };
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: install.length }); jsb.Node._installNativeShell = wrapped;
}
function installSpritePublicAPIFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Sprite public API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('SPRITE_PUBLIC_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'sprite-public-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('sprite API failure'), token = { tag: 'token' }, proto = cc.Sprite.prototype;
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const scalar = value => value === token ? 'token' : typeof value === 'number' && Number.isNaN(value) ? 'NaN'
            : typeof value === 'symbol' || typeof value === 'bigint' ? String(value) : value;
        const save = name => results.push({ name, trace: trace.splice(0) });
        const backend = new Proxy({}, { get(_owner, key) {
            trace.push('select:' + String(key));
            return function (...args) { trace.push(['call:' + String(key), this === backend, args.map(scalar)]); return String(key).endsWith('Count') ? 0 : token; };
        } });
        const make = () => ({ _native: backend, _customMaterial: null, _materials: [], _materialInstances: [], _mask: null, _syncMaterial: proto._syncMaterial });
        const fields = [['spriteAtlas', '_atlas', 'setAtlas'], ['trim', '_isTrimmedMode', 'setTrim'], ['grayscale', '_useGrayscale', 'setGrayscale'],
            ['type', '_type', 'setType'], ['fillType', '_fillType', 'setFillType'], ['sizeMode', '_sizeMode', 'setSizeMode'],
            ['srcBlendFactor', '_srcBlendFactor', 'setSrcBlendFactor'], ['dstBlendFactor', '_dstBlendFactor', 'setDstBlendFactor']];
        for (const [name, field] of fields) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            check(descriptor.get.name === 'get ' + name && descriptor.set.name === 'set ' + name && descriptor.get.length === 0 && descriptor.set.length === 1, name + ' accessor identity');
            check(attempt(name + '-nonconstructible', () => new descriptor.set(token)).error instanceof TypeError, 'accessor nonconstructible');
            for (const state of [null, undefined, false, 0, backend]) {
                const value = make(); value._native = state;
                const result = attempt(name + '-set-' + String(state === backend ? 'backend' : state), () => descriptor.set.call(value, token));
                check(value[field] === token, 'write before optional backend');
                check(!!result.threw === (name !== 'spriteAtlas' && (state === false || state === 0)), 'nullish behavior');
                check(call(name + '-get-' + results.length, () => descriptor.get.call(value)) === token, 'borrowed getter');
                results.push({ name, threw: !!result.threw, error: result.error?.name }); save(name + '-trace');
            }
            const value = make(); Object.defineProperty(value, field, { set() { throw raw; } });
            check(attempt(name + '-write-error', () => descriptor.set.call(value, token)).error === raw, 'raw private write'); save(name + '-write-error');
            const readFailure = make(); Object.defineProperty(readFailure, field, { get() { throw raw; } });
            check(attempt(name + '-read-error', () => descriptor.get.call(readFailure)).error === raw, 'raw private read');
            const nativeFailure = make(); Object.defineProperty(nativeFailure, '_native', { get() { throw raw; } });
            const selected = attempt(name + '-native-read-error', () => descriptor.set.call(nativeFailure, token));
            check(nativeFailure[field] === token && (name === 'spriteAtlas' ? !selected.threw : selected.error === raw), 'partial write before native read');
        }

        const trimAccessors = Object.getOwnPropertyDescriptor(proto, 'trim');
        const receiver = Symbol('borrowed Sprite receiver');
        const wide = (1n << 200n) + 17n;
        const symbolPrototype = Symbol.prototype;
        const originalField = Object.getOwnPropertyDescriptor(symbolPrototype, '_isTrimmedMode');
        const originalBackend = Object.getOwnPropertyDescriptor(symbolPrototype, '_native');
        const borrowedBackend = { setTrim (value) {
            check(this === borrowedBackend && arguments.length === 1 && value === wide, 'backend keeps the raw value and receiver');
            trace.push('backend-call');
        } };
        try {
            Object.defineProperty(symbolPrototype, '_isTrimmedMode', { configurable: true,
                get () { 'use strict'; check(this === receiver, 'getter sees the raw receiver'); trace.push('get-field'); return wide; },
                set (value) { 'use strict'; check(this === receiver && value === wide, 'setter sees the raw value and receiver'); trace.push('write-field'); },
            });
            Object.defineProperty(symbolPrototype, '_native', { configurable: true,
                get () { 'use strict'; check(this === receiver, 'native property sees the raw receiver'); trace.push('get-backend'); return borrowedBackend; },
            });
            check(call('ordinary-field-primitive-get', () => trimAccessors.get.call(receiver)) === wide, 'getter returns the original BigInt');
            check(call('ordinary-field-primitive-set', () => trimAccessors.set.call(receiver, wide, token)) === undefined, 'setter uses only its first argument');
            check(trace.join() === 'get-field,write-field,get-backend,backend-call', 'field write precedes the backend read and call');
            save('ordinary-field-raw-values');
        } finally {
            if (originalField) Object.defineProperty(symbolPrototype, '_isTrimmedMode', originalField);
            else delete symbolPrototype._isTrimmedMode;
            if (originalBackend) Object.defineProperty(symbolPrototype, '_native', originalBackend);
            else delete symbolPrototype._native;
        }
        const readonly = Object.freeze({ _isTrimmedMode: false });
        const readonlyResult = attempt('ordinary-field-readonly', () => trimAccessors.set.call(readonly, true));
        check(readonlyResult.error instanceof TypeError && readonly._isTrimmedMode === false, 'readonly field rejects the write');
        results.push({ name: 'ordinary-field-readonly', error: readonlyResult.error.message });

        const nested = { get _isTrimmedMode () { trace.push('nested'); return wide; } };
        const reentrant = { get _isTrimmedMode () {
            trace.push('outer');
            check(trimAccessors.get.call(nested) === wide, 'nested read preserves its own result');
            return receiver;
        } };
        check(call('ordinary-field-reentrant-read', () => {
            const originalArray = Object.getOwnPropertyDescriptor(globalThis, 'Array');
            try {
                Object.defineProperty(globalThis, 'Array', { configurable: true, get () { throw raw; } });
                return trimAccessors.get.call(reentrant);
            } finally {
                Object.defineProperty(globalThis, 'Array', originalArray);
            }
        }) === receiver && trace.join() === 'outer,nested', 'field reads preserve raw returns and ignore the current Array global');
        save('ordinary-field-reentrant-read');
        for (const name of ['fillStart', 'fillRange']) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            for (const input of [-Infinity, Infinity, NaN, -0, 0n, 1n, Symbol('clamp'), { valueOf() { trace.push('valueOf'); return 0.25; } }]) {
                const value = make(); value['_' + name] = 'before';
                const result = attempt(name + '-clamp-' + results.length, () => descriptor.set.call(value, input));
                results.push({ name, value: scalar(value['_' + name]), negativeZero: Object.is(value['_' + name], -0), threw: !!result.threw, error: result.error?.name }); save('clamp-trace');
            }
            const originalMath = Object.getOwnPropertyDescriptor(globalThis, 'Math'), value = make();
            let reads = 0, stored = 'before';
            Object.defineProperty(value, '_' + name, { get() { trace.push('field-read'); return stored; }, set(input) { trace.push(['field-write', scalar(input)]); stored = input; } });
            value._native = new Proxy({}, { get(_owner, key) { trace.push('native-select:' + key); stored = token; return function (input) { trace.push(['native-call', input === token]); }; } });
            const outer = { get min() { trace.push('min'); return function (...args) { trace.push(['min-call', this === outer, args]); return 0.8; }; } };
            const inner = { get max() { trace.push('max'); return function (...args) { trace.push(['max-call', this === inner, args]); return 0.4; }; } };
            try {
                Object.defineProperty(globalThis, 'Math', { configurable: true, get() { trace.push('Math'); return ++reads === 1 ? outer : inner; } });
                call(name + '-dynamic-Math', () => descriptor.set.call(value, 0.2));
            } finally { Object.defineProperty(globalThis, 'Math', originalMath); }
            check(reads === 2 && stored === token, 'dynamic Math and field reread'); save(name + '-dynamic-Math');
            const failing = make(), actualMath = globalThis.Math;
            failing['_' + name] = 'before';
            try {
                globalThis.Math = { get min() { trace.push('min'); return null; }, get max() { trace.push('max'); return function () { trace.push('max-call'); return 0.5; }; } };
                check(attempt(name + '-noncallable-min', () => descriptor.set.call(failing, 0.2)).error instanceof TypeError, 'noncallable min');
                check(failing['_' + name] === 'before', 'no write after clamp failure');
            } finally { globalThis.Math = actualMath; }
            save(name + '-clamp-failure');
        }

        const range = Object.getOwnPropertyDescriptor(proto, 'fillRange');
        const savedMath = Object.getOwnPropertyDescriptor(globalThis, 'Math');
        const rawRange = { _native: { setFillRange (value) { check(value === wide, 'backend receives the raw clamped value'); trace.push('backend'); } } };
        const mockMath = {
            max (lower, value) { check(this === mockMath && lower === -1 && value === wide, 'max receives the original value'); trace.push('max'); return receiver; },
            min (upper, value) { check(this === mockMath && upper === 1 && value === receiver, 'min receives the raw max result'); trace.push('min'); return wide; },
        };
        try {
            Object.defineProperty(globalThis, 'Math', { configurable: true, value: mockMath });
            call('clamp-raw-math-results', () => range.set.call(rawRange, wide));
        } finally {
            Object.defineProperty(globalThis, 'Math', savedMath);
        }
        check(rawRange._fillRange === wide && trace.join() === 'max,min,backend', 'raw clamp result is stored and sent to the backend');
        save('clamp-raw-math-results');

        const missingMath = attempt('clamp-missing-Math', () => {
            try {
                delete globalThis.Math;
                return range.set.call(rawRange, 0.25);
            } finally {
                Object.defineProperty(globalThis, 'Math', savedMath);
            }
        });
        check(missingMath.error instanceof ReferenceError && missingMath.error.message === 'Math is not defined' && rawRange._fillRange === wide,
            'missing Math stops the write with the original ReferenceError');

        const invalidRangeBackend = { _native: { get setFillRange () { trace.push('select-invalid'); return false; } },
            get _fillRange () { trace.push('reread'); throw raw; },
            set _fillRange (value) { check(value === 0.25, 'range is clamped before the backend lookup'); trace.push('write'); },
        };
        check(attempt('clamp-reread-before-call-check', () => range.set.call(invalidRangeBackend, 0.25)).error === raw &&
            trace.join() === 'write,select-invalid,reread', 'the field reread precedes rejection of a noncallable backend');
        save('clamp-reread-before-call-check');
        const frame = Object.getOwnPropertyDescriptor(proto, 'spriteFrame'), frameOwner = { _spriteFrame: token,
            _syncFrame() { trace.push('frame-sync'); }, get node() { throw Error('Release must not emit editor event'); } };
        call('frame-same', () => frame.set.call(frameOwner, token));
        call('frame-changed', () => frame.set.call(frameOwner, null)); check(frameOwner._spriteFrame === null, 'frame update');
        check(call('frame-get', () => frame.get.call(frameOwner)) === null, 'frame getter');
        check(trace.length === (typeof jsb.Node._createScriptComponent === 'function' ? 0 : 1), 'legacy frame sync branch'); save('frame-path');

        const metadata = globalThis.__spriteDiagnosticApi;
        if (metadata) {
            const previousEditor = Object.getOwnPropertyDescriptor(metadata, 'editor');
            const previousEvents = Object.getOwnPropertyDescriptor(metadata, 'events');
            const emitter = { get emit () {
                trace.push('emit-read');
                return function (event, owner) {
                    check(this === emitter && arguments.length === 2 && event === receiver && owner === editorOwner, 'frame event preserves its receiver and arguments');
                    trace.push('emit');
                };
            } };
            let stored = wide;
            const editorOwner = {
                get _spriteFrame () { trace.push('frame-read'); return stored; },
                set _spriteFrame (value) { trace.push('frame-write'); stored = value; },
                get node () { trace.push('node'); return emitter; },
            };
            try {
                Object.defineProperty(metadata, 'editor', { configurable: true, get () { trace.push('editor'); return wide; } });
                Object.defineProperty(metadata, 'events', { configurable: true, get () {
                    trace.push('events');
                    return { get SPRITE_FRAME_CHANGED () { trace.push('event'); return receiver; } };
                } });
                call('frame-editor-unchanged', () => frame.set.call(editorOwner, wide));
                check(trace.join() === 'frame-read', 'identical wide values skip field writes and Editor checks');
                call('frame-editor-changed', () => frame.set.call(editorOwner, wide + (1n << 128n)));
                check(stored === wide + (1n << 128n) && trace.join() === 'frame-read,frame-read,frame-write,editor,node,emit-read,events,event,emit',
                    'the frame write precedes the Editor event and preserves the wide value');
                save('frame-editor-path');
            } finally {
                Object.defineProperty(metadata, 'editor', previousEditor);
                Object.defineProperty(metadata, 'events', previousEvents);
            }
        }
        const center = Object.getOwnPropertyDescriptor(proto, 'fillCenter');
        const centerOwner = { _bindFillCenter() { trace.push('bind'); return token; } };
        check(call('center-get', () => center.get.call(centerOwner)) === token, 'center selected bind'); save('center-get');
        check(call('center-get-raw', () => center.get.call({ _bindFillCenter () { return wide; } })) === wide, 'center getter keeps the raw bind result');
        for (const state of [null, undefined, false, 0, backend]) {
            let reads = 0;
            const value = { get _native() { trace.push('native'); ++reads; return state; }, _fillCenter: { set(input) { trace.push(['fallback-set', input === token]); return raw; } } };
            const input = state === backend ? { get x() { trace.push('x'); return 1; }, get y() { trace.push('y'); return 2; } } : token;
            check(call('center-set-' + String(state === backend ? 'backend' : state), () => center.set.call(value, input)) === undefined, 'center ignores return');
            check(reads === (state === backend ? 2 : 1), 'native truthy gate reread'); save('center-set');
        }
        const badCenter = { get x() { trace.push('x'); return 1; }, get y() { trace.push('y'); throw raw; } };
        check(attempt('center-y-error', () => center.set.call({ _native: backend }, badCenter)).error === raw, 'center raw getter error'); save('center-y-error');
        const centerWithoutMethod = { get setFillCenter () { trace.push('select-invalid-center'); return false; } };
        check(attempt('center-coordinates-before-call-check', () => center.set.call({ _native: centerWithoutMethod }, {
            get x () { trace.push('read-x'); return wide; },
            get y () { trace.push('read-y'); throw raw; },
        })).error === raw && trace.join() === 'select-invalid-center,read-x,read-y', 'coordinate error precedes rejection of a noncallable backend method');
        save('center-coordinates-before-call-check');
        const rawCenter = {
            get x () { trace.push('raw-x'); return receiver; },
            get y () { trace.push('raw-y'); return wide; },
        };
        const rawCenterBackend = { setFillCenter (x, y) {
            check(this === rawCenterBackend && arguments.length === 2 && x === receiver && y === wide, 'backend sees both original coordinates');
            trace.push('raw-center');
        } };
        call('center-raw-coordinate-list', () => {
            const oldConstructor = Object.getOwnPropertyDescriptor(Array.prototype, 'constructor');
            try {
                Object.defineProperty(Array.prototype, 'constructor', { configurable: true, get () { throw raw; } });
                return center.set.call({ _native: rawCenterBackend }, rawCenter);
            } finally {
                Object.defineProperty(Array.prototype, 'constructor', oldConstructor);
            }
        });
        check(trace.join() === 'raw-x,raw-y,raw-center', 'coordinate collection preserves raw values without consulting Array species');
        save('center-raw-coordinate-list');
        const atlasOwner = { get _atlas() { trace.push('atlas'); return { get getSpriteFrame() { trace.push('select-frame'); return function (name) { trace.push(['frame-call', name]); return token; }; } }; },
            set spriteFrame(value) { trace.push(['frame-write', value === token]); } };
        call('atlas-selected', () => proto.changeSpriteFrameFromAtlas.call(atlasOwner, 'selected')); save('atlas-selected');
        const liveAtlas = {
            getSpriteFrame (name) {
                check(this === liveAtlas && arguments.length === 1 && name === wide, 'atlas receives the raw first argument');
                trace.push('raw-frame');
                return wide;
            },
        };
        let atlasReads = 0;
        const rawAtlasOwner = {
            get _atlas () { return atlasReads++ === 0 ? {} : liveAtlas; },
            set spriteFrame (value) { check(value === wide, 'atlas writes the raw frame'); trace.push('raw-frame-write'); },
        };
        check(call('atlas-raw-frame', () => proto.changeSpriteFrameFromAtlas.call(rawAtlasOwner, wide, token)) === undefined &&
            atlasReads === 2 && trace.join() === 'raw-frame,raw-frame-write', 'atlas selects the second read and writes through the public setter');
        save('atlas-raw-frame');
        Object.defineProperty(atlasOwner, 'spriteFrame', { set() { throw raw; } });
        check(attempt('atlas-write-error', () => proto.changeSpriteFrameFromAtlas.call(atlasOwner, 'selected')).error === raw, 'atlas raw setter error'); save('atlas-error');
        const state = globalThis.__spriteDiagnosticState;
        if (metadata) {
            const debug = Object.getOwnPropertyDescriptor(metadata, 'debug');
            const warn = Object.getOwnPropertyDescriptor(metadata, 'warn');
            try {
                Object.defineProperty(metadata, 'debug', { configurable: true, get () { trace.push('debug'); return true; } });
                Object.defineProperty(metadata, 'warn', { configurable: true, get () {
                    trace.push('warn');
                    return function (id) {
                        'use strict';
                        check(this === undefined && arguments.length === 1 && id === 16377, 'warning uses the original receiver and ID');
                        trace.push('warn-call');
                        return wide;
                    };
                } });
                check(call('atlas-debug-warning', () => proto.changeSpriteFrameFromAtlas.call({ _atlas: null })) === undefined &&
                    trace.join() === 'debug,warn,warn-call', 'atlas warning return is ignored');
                save('atlas-debug-warning');
            } finally {
                Object.defineProperty(metadata, 'debug', debug);
                Object.defineProperty(metadata, 'warn', warn);
            }
        }
        if (state) {
            call('atlas-default-warning', () => proto.changeSpriteFrameFromAtlas.call({ _atlas: null }, 'unused'));
            const previous = state.ccWarn;
            try {
                state.ccWarn = function (message) { trace.push(message); };
                call('atlas-missing-warning', () => proto.changeSpriteFrameFromAtlas.call({ _atlas: null }, 'unused')); save('atlas-warning');
                state.ccWarn = function () { throw raw; };
                check(attempt('atlas-warning-error', () => proto.changeSpriteFrameFromAtlas.call({ _atlas: null }, 'unused')).error === raw, 'warning raw error');
            } finally { state.ccWarn = previous; }
        }
        const material = Object.getOwnPropertyDescriptor(proto, 'customMaterial');
        for (const input of [null, token]) {
            const value = make(); value._mask = { setType(type) { trace.push(['mask-type', type]); } };
            call('material-set-' + String(input === token), () => material.set.call(value, input));
            check(call('material-get-' + String(input === token), () => material.get.call(value)) === input, 'material identity'); save('material');
        }
        const materialOwner = make(); materialOwner._syncMaterial = function () { throw raw; };
        check(attempt('material-override-error', () => material.set.call(materialOwner, token)).error === raw && materialOwner._customMaterial === token, 'selected override after write');
        const maskFailure = make(); maskFailure._mask = { setType() { throw raw; } };
        check(attempt('material-mask-error', () => proto._syncMaterial.call(maskFailure)).error === raw, 'mask raw error'); save('mask-error');
        const changed = make();
        changed._native = { ...Object.fromEntries(['getSharedMaterialCount', 'getMaterialInstanceCount'].map(key => [key, function () { return 0; }])),
            setMaterial(input) { trace.push(['material-input', input === token]); changed._customMaterial = null; } };
        changed._customMaterial = token; changed._mask = { setType(value) { trace.push(['changed-mask', value]); } };
        call('material-reread-after-backend', () => proto._syncMaterial.call(changed)); save('material-reread');
        const currentMaterials = make();
        const removedInstance = { _owner: currentMaterials, _subModelIdx: 0 };
        const nextInstance = { parent: token };
        currentMaterials._materialInstances[0] = removedInstance;
        const fakeCount = { valueOf () { trace.push('instance-count-coercion'); return 1; } };
        const nativeMaterials = {
            get setMaterial () {
                trace.push('choose-material');
                return function (input) {
                    check(input === wide && this === nativeMaterials && arguments.length === 1, 'material backend sees the original input');
                    trace.push('set-material');
                };
            },
            getSharedMaterialCount () { trace.push('count-shared'); return 1; },
            getMaterialInstanceCount () { trace.push('count-instances'); return fakeCount; },
            getMaterialInstanceSlot (index) { trace.push(['instance', index]); return nextInstance; },
            getSharedMaterial (index) { trace.push(['shared', index]); return token; },
        };
        Object.defineProperty(currentMaterials, '_native', { get () { trace.push('read-native'); return nativeMaterials; } });
        call('material-refresh-views', () => material.set.call(currentMaterials, wide));
        check(material.get.call(currentMaterials) === wide && currentMaterials._materials[0] === token &&
            currentMaterials._materialInstances[0] === nextInstance && removedInstance._owner === null &&
            nextInstance._owner === currentMaterials && nextInstance._subModelIdx === 0 &&
            trace.includes('instance-count-coercion'), 'material view preserves identities, owners and numeric coercion');
        save('material-views');
        call('material-number-coercion-error', () => {
            const originalMax = Math.max;
            try {
                Math.max = function () { return wide; };
                const failed = make();
                let typeError;
                try { proto._syncMaterial.call(failed); } catch (error) { typeError = error; }
                check(typeError instanceof TypeError && typeError.message === 'Cannot convert a BigInt value to a number',
                    'material array bound uses ToNumber on the actual maximum');
            } finally {
                Math.max = originalMax;
            }
        });
        check(call('material-refresh', () => proto.changeMaterialForDefine.call(make())) === undefined, 'deprecated retained API return'); save('refresh');
        const originalRefresh = Object.getOwnPropertyDescriptor(Symbol.prototype, 'refreshMaterial');
        try {
            Object.defineProperty(Symbol.prototype, 'refreshMaterial', {
                configurable: true,
                value () {
                    'use strict';
                    check(this === raw && arguments.length === 0, 'refresh receives the original Symbol');
                    return wide;
                },
            });
            check(call('material-refresh-primitive', () => proto.changeMaterialForDefine.call({ _native: raw }, wide)) === undefined,
                'refresh keeps the primitive backend and ignores the return');
        } finally {
            if (originalRefresh) Object.defineProperty(Symbol.prototype, 'refreshMaterial', originalRefresh);
            else delete Symbol.prototype.refreshMaterial;
        }
        const host = new cc.Node('real-sprite-material'); host.active = false;
        const sprite = host.addComponent(cc.Sprite), actualMaterial = call('real-material-new', () => new cc.Material());
        call('real-material-set', () => { sprite.customMaterial = actualMaterial; });
        check(call('real-material-get', () => sprite.customMaterial) === actualMaterial, 'real material identity');
        call('real-material-clear', () => { sprite.customMaterial = null; }); check(sprite.customMaterial === null, 'real material clear');
        call('real-material-refresh', () => sprite.changeMaterialForDefine());
        const nativeDescriptor = Object.getOwnPropertyDescriptor(sprite, '_native');
        const view = sprite.color;
        const publicColor = Object.getOwnPropertyDescriptor(cc.UIRenderer.prototype, 'color');
        const storedColor = Object.getOwnPropertyDescriptor(cc.UIRenderer.prototype, '_color');
        for (const descriptor of [publicColor, storedColor]) {
            check(descriptor.get.name === 'get' && descriptor.get.length === 0 && descriptor.set.name === 'set' &&
                descriptor.set.length === 1 && descriptor.configurable && !descriptor.enumerable, 'color accessor descriptor shape');
        }
        const oldSymbolColor = Object.getOwnPropertyDescriptor(Symbol.prototype, '_color');
        try {
            Object.defineProperty(Symbol.prototype, '_color', {
                configurable: true,
                get () { 'use strict'; check(this === raw, 'color getter strict receiver'); return wide; },
                set (value) { 'use strict'; check(this === raw && value === wide, 'color setter strict receiver and raw value'); },
            });
            check(call('color-owner-primitive-get', () => publicColor.get.call(raw)) === wide, 'color getter preserves the raw result');
            call('color-owner-primitive-set', () => publicColor.set.call(raw, wide));
        } finally {
            if (oldSymbolColor) Object.defineProperty(Symbol.prototype, '_color', oldSymbolColor);
            else Reflect.deleteProperty(Symbol.prototype, '_color');
        }
        let packed = { valueOf () { trace.push('coerce'); return -1.75; } };
        const colorBackend = {
            getColorBits () { check(this === colorBackend, 'color fetch receiver'); trace.push('bits'); return packed; },
            get setColorRGBA () {
                trace.push('select-rgba');
                return function (...values) {
                    check(this === colorBackend, 'color publication receiver');
                    trace.push(values);
                };
            },
        };
        try {
            Object.defineProperty(sprite, '_native', { ...nativeDescriptor, value: colorBackend });
            check(call('color-view-sync-number', () => view._data[0]) === 255 &&
                trace.join() === 'bits,coerce,coerce,coerce,coerce', 'color synchronizes ToUint32 for each channel');
            save('color-view-sync-number');
            call('color-view-publish-byte', () => { view._data[2] = 9; });
            check(JSON.stringify(trace) === JSON.stringify(['bits', 'coerce', 'coerce', 'coerce', 'coerce', 'select-rgba', [255, 255, 9, 255]]),
                'byte write synchronizes before publishing four channels');
            save('color-view-publish-byte');
            const source = {};
            for (const [index, name] of ['r', 'g', 'b', 'a'].entries()) {
                Object.defineProperty(source, name, { get () { trace.push(name); return index + 1; } });
            }
            call('color-view-write-owner', () => { sprite.color = source; });
            check(sprite.color === view && JSON.stringify(trace) === JSON.stringify(['r', 'g', 'b', 'a', 'select-rgba', [1, 2, 3, 4]]),
                'assigning color preserves view identity and channel order');
            save('color-view-write-owner');
            let lazyView;
            const lazyOwner = {
                _native: colorBackend,
                get _colorValue () { trace.push('view-read'); return lazyView; },
                set _colorValue (value) { trace.push('view-write'); lazyView = value; },
            };
            call('color-owner-lazy-view', () => storedColor.set.call(lazyOwner, source));
            check(lazyView instanceof cc.Color &&
                JSON.stringify(trace) === JSON.stringify(['view-read', 'view-write', 'view-read', 'r', 'g', 'b', 'a', 'select-rgba', [1, 2, 3, 4]]),
                'lazy setter installs and rereads the view before copying channels');
            save('color-owner-lazy-view');
            packed = wide;
            const error = attempt('color-view-wide-error', () => view._data[0]).error;
            check(error instanceof TypeError && error.message === 'Cannot convert a BigInt value to a number', 'packed color rejects BigInt');
            save('color-view-wide-error');
        } finally {
            Object.defineProperty(sprite, '_native', nativeDescriptor);
        }
        const callbacks = globalThis.__rendererColorTest;
        if (callbacks) {
            const { create, write, detach, bindings } = callbacks;
            check(write.name === 'writeNativeColor' && write.length === 2 &&
                detach.name === 'detachNativeColor' && detach.length === 1, 'color callback signatures');
            packed = 0x05040302;
            const TypedBytes = globalThis.Uint8ClampedArray;
            function ColorBytes (length) {
                trace.push(['allocate-bytes', new.target === ColorBytes, length]);
                return new TypedBytes(length);
            }
            let standalone;
            try {
                globalThis.Uint8ClampedArray = ColorBytes;
                standalone = call('color-view-create-with-constructor', () => create({ _native: colorBackend }));
            } finally {
                globalThis.Uint8ClampedArray = TypedBytes;
            }
            check(standalone instanceof cc.Color && JSON.stringify(trace) === JSON.stringify([
                ['allocate-bytes', true, 4], ['allocate-bytes', true, 4],
            ]), 'color creation uses the live typed array constructor in order');
            save('color-view-create-with-constructor');
            const binding = bindings.get(standalone);
            const bytes = binding.bytes;
            const typedProxy = standalone._data;
            const nonIndex = '0\0';
            Object.defineProperty(bytes, nonIndex, { configurable: true, writable: true, value: wide });
            check(call('color-view-nul-key-get', () => typedProxy[nonIndex]) === wide && trace.join() === 'bits',
                'an embedded NUL does not turn a property into a byte index');
            save('color-view-nul-key-get');
            call('color-view-nul-key-set', () => { typedProxy[nonIndex] = 64; });
            check(bytes[nonIndex] === 64 && JSON.stringify(trace) === JSON.stringify(['bits', 'select-rgba', [2, 3, 4, 5]]),
                'a non-index write preserves the original property and byte data');
            save('color-view-nul-key-set');
            const property = Symbol('raw color view property');
            const get = Reflect.get;
            try {
                Reflect.get = function (target, key, receiver) {
                    if (target === bytes && key === property) {
                        check(this === Reflect && receiver === bytes, 'dynamic Reflect.get receives the typed target');
                        return wide;
                    }
                    return arguments.length === 2 ? get(target, key) : get(target, key, receiver);
                };
                check(call('color-view-proxy-raw-get', () => typedProxy[property]) === wide && trace.join() === 'bits',
                    'proxy trap returns the original Reflect result after one synchronization');
                save('color-view-proxy-raw-get');
            } finally {
                Reflect.get = get;
            }
            Object.defineProperty(bytes, property, { configurable: true, value (first, second) {
                check(this === bytes && arguments.length === 2 && first === raw && second === wide,
                    'wrapped byte method keeps raw arguments and the typed receiver');
                trace.push('method');
                return wide;
            } });
            check(call('color-view-proxy-raw-method', () => Reflect.apply(typedProxy[property], null, [raw, wide])) === wide &&
                trace.join() === 'bits,bits,method', 'proxy byte method preserves the original return');
            save('color-view-proxy-raw-method');
            check(call('color-view-proxy-fill', () => typedProxy.fill(7)) === typedProxy &&
                JSON.stringify(trace) === JSON.stringify(['bits', 'bits', 'select-rgba', [7, 7, 7, 7]]),
                'byte method returning the backing array returns the proxy and publishes');
            save('color-view-proxy-fill');
            Object.defineProperty(binding, 'bytes', { configurable: true, get () { trace.push('bytes'); return bytes; } });
            check(call('color-view-observed-byte-storage', () => standalone.r) === 2 &&
                trace.join() === 'bits,bytes,bytes,bytes,bytes', 'observable storage is read for every channel');
            save('color-view-observed-byte-storage');
            check(call('color-view-detach', () => detach(standalone)) === undefined && binding.owner === null && !bindings.has(standalone) &&
                standalone._data === bytes && trace.join() === 'bits,bytes,bytes,bytes,bytes,bytes', 'detach synchronizes and restores plain byte storage');
            save('color-view-detach');
            check(call('color-view-detach-twice', () => Reflect.construct(detach, [standalone])) instanceof detach &&
                trace.length === 0, 'detached view can be detached again with the original callable shape');
        }
        host._destroyImmediate(); actualMaterial.destroy();
        driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, diagnostics: !!state }), sampleFile);
        console.log('SPRITE_PUBLIC ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
