function installRendererRestorationFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Renderer restoration'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RENDERER_RESTORE_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], nodes = [], assets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'renderer-restore-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action;
            check(runNativePointerCallback(driver, 'invoke', [], driver), name);
            return driver.result;
        };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const normalize = value => typeof value === 'bigint' ? String(value) + 'n' : typeof value === 'symbol' ? String(value) : value;
        const save = name => results.push({ name, trace: trace.splice(0) });
        const fields = { _materials: [], _materialInstances: [], _customMaterial: null, priority: 7,
            _color: { r: 1, g: 2, b: 3, a: 4 }, _fillColor: { r: 8 }, _strokeColor: { r: 9 },
            _fillCenter: { x: 0.2, y: 0.8 }, _isTrimmedMode: true, _useGrayscale: false, _type: 1,
            _fillType: 2, _fillStart: 0.1, _fillRange: 0.7, _sizeMode: 0, _srcBlendFactor: 2, _dstBlendFactor: 3,
            _spriteFrame: null, _font: null, _fontFamily: '', _isSystemFontUsed: false,
            _fontSize: 22, _contentWidth: 91, _actualFontSize: 21, _outlineColor: { r: 5 }, _shadowColor: { r: 6 },
            _shadowOffset: { x: 3, y: 4 }, _cacheMode: 0, _letterTexture: null, _fontColor: { r: 11, g: 12, b: 13, a: 14 }, _imageAtlas: null };
        const make = Type => {
            const backend = new Proxy({}, { get(_target, name) {
                trace.push('select:' + String(name));
                return function (...args) {
                    trace.push([String(name), args.map(normalize)]);
                    if (name === 'getSharedMaterialCount' || name === 'getMaterialInstanceCount') return 0;
                    if (name === 'getLetterTexture') return null;
                    return Symbol('ignored backend result');
                };
            } });
            // A plain receiver deliberately exercises borrowed methods and observable reads.
            const value = { ...fields, _materials: [], _materialInstances: [], _native: backend };
            for (const name of ['_updateColor', '_syncFrame', '_syncFont', '_acquireLetterTexture', '_releaseLetterTexture'])
                if (typeof Type.prototype[name] === 'function') value[name] = Type.prototype[name];
            value._bindFillCenter = function () { trace.push('bind-center'); };
            return value;
        };
        for (const name of ['Sprite', 'Label', 'Graphics', 'RichText', 'UIRenderer', 'Mask']) {
            const Type = cc[name], value = make(Type), restore = Type.prototype._restoreNativeProperties;
            if (typeof restore !== 'function' && (name === 'UIRenderer' || name === 'Mask')) { results.push({ name, available: false }); continue; }
            check(typeof restore === 'function', name + ' restore exists');
            check(call(name + '-borrowed-restore', () => restore.call(value)) === undefined, name + ' ignores backend return');
            save(name);
            const raw = Symbol(name + ' getter failure');
            const key = name === 'Sprite' ? '_fillCenter' : name === 'Label' ? '_font' : name === 'RichText' ? '_fontColor' : name === 'Graphics' ? 'priority' : '_materials';
            Object.defineProperty(value, key, { configurable: true, get() { trace.push('throw:' + key); throw raw; } });
            check(attempt(name + '-raw-getter-error', () => restore.call(value)).error === raw, name + ' raw error');
            save(name + '-error');
        }
        for (const args of [[], [null, null], [undefined, 0.5], [0.25, undefined]]) {
            const value = make(cc.Sprite);
            Object.defineProperty(value, '_fillCenter', { get() { trace.push('center'); return { get x() { trace.push('x'); return 0.3; }, get y() { trace.push('y'); return 0.6; } }; } });
            call('sprite-default-' + results.length, () => cc.Sprite.prototype._restoreNativeProperties.apply(value, args));
            save('sprite-defaults');
        }
        const wide = (1n << 207n) + 13n, coordinateToken = Symbol('fill coordinate');
        const rawSprite = make(cc.Sprite);
        Object.defineProperty(rawSprite, '_fillCenter', { get () {
            trace.push('read-center');
            return { get x () { throw Error('supplied coordinate should not be read'); }, get y () { trace.push('read-y'); return coordinateToken; } };
        } });
        Object.defineProperty(rawSprite, '_spriteFrame', { get () { trace.push('read-frame'); return wide; } });
        call('sprite-raw-restoration', () => cc.Sprite.prototype._restoreNativeProperties.call(rawSprite, wide));
        const centerCall = trace.find(entry => Array.isArray(entry) && entry[0] === 'setFillCenter');
        const frameCall = trace.find(entry => Array.isArray(entry) && entry[0] === 'setFrame');
        check(trace[0] === 'read-center' && trace[1] === 'read-y' &&
            centerCall?.[1][0] === normalize(wide) && centerCall[1][1] === normalize(coordinateToken) &&
            frameCall?.[1][0] === normalize(wide), 'restoration preserves raw frame and fill coordinates');
        save('sprite-raw-restoration');

        const materials = make(cc.Sprite);
        let instanceReads = 0, customMaterial = null;
        materials._materials.slice = function () {
            trace.push('slice-shared');
            return { length: 2, get 0() { throw Error('shared slot zero is covered by the custom material'); },
                get 1() { trace.push('read-shared'); return coordinateToken; } };
        };
        materials._materialInstances.slice = function () {
            trace.push('slice-instances');
            return { length: 1, get 0() { trace.push('read-instance'); return instanceReads++ === 0 ? coordinateToken : wide; } };
        };
        Object.defineProperty(materials, '_customMaterial', { get () { trace.push('read-custom'); return customMaterial; } });
        materials._native = {
            setMaterial (value) { check(value === null, 'initial custom material'); trace.push('set-custom'); customMaterial = wide; },
            setSharedMaterial (value, index) { check(value === coordinateToken && index === 1, 'original shared slot'); trace.push('set-shared'); },
            writeMaterialSlot (shared, index, value) { check(shared === false && index === 0 && value === wide, 'reread instance slot'); trace.push('set-instance'); },
            getSharedMaterialCount () { return 0; },
            getMaterialInstanceCount () { return 0; },
        };
        call('ui-renderer-raw-material-restore', () => cc.UIRenderer.prototype._restoreNativeProperties.call(materials));
        check(trace.join() === 'slice-shared,slice-instances,read-custom,set-custom,read-custom,read-shared,set-shared,read-instance,read-instance,set-instance',
            'material restoration snapshots both lists before publishing and rereads the instance');
        save('ui-renderer-raw-material-restore');
        for (const [name, hook] of [['Sprite', '_updateColor'], ['Sprite', '_bindFillCenter'], ['Sprite', '_syncFrame'], ['Label', '_updateColor'], ['Label', '_acquireLetterTexture'], ['RichText', '_syncFont']]) {
            const value = make(cc[name]), sentinel = Symbol('selected override');
            Object.defineProperty(value, hook, { get() { trace.push('select-override:' + hook); return function () { check(this === value, 'override receiver'); throw sentinel; }; } });
            check(attempt(name + '-override-' + hook, () => cc[name].prototype._restoreNativeProperties.call(value)).error === sentinel, 'selected override raw error');
            save(name + '-override');
        }
        for (const name of ['Sprite', 'Label']) {
            for (const backend of [null, undefined, false, 0]) {
                const value = make(cc[name]); value._native = backend;
                const result = attempt(name + '-color-nullish-' + String(backend), () => value._updateColor());
                results.push({ name: 'color-nullish', type: name, backend: String(backend), threw: !!result.threw, error: result.error?.name });
                trace.length = 0;
            }
        }
        for (const name of ['Label', 'RichText']) {
            for (const input of [16, 9007199254740993n, Symbol('font-size'), { toString() { trace.push('size-string'); return '17'; } }]) {
                const value = make(cc[name]); value._fontSize = input;
                value._fontFamily = { toString() { trace.push('family-string'); return 'serif'; } };
                const result = attempt(name + '-font-coercion-' + results.length, () => value._syncFont());
                results.push({ name: name + '-font-coercion', threw: !!result.threw, error: result.error?.name });
                save('font-coercion-trace');
            }
            const value = make(cc[name]); value._native = null;
            Object.defineProperty(value, '_fontSize', { get() { throw Error('optional arguments must be skipped'); } });
            call(name + '-font-optional', () => value._syncFont()); save('font-optional');
        }
        for (const refCount of [0, 1, '0', 0n]) {
            const value = make(cc.Label);
            value._letterTexture = { decRef(arg) { check(value._letterTexture === null, 'clear before decRef'); trace.push(['decRef', arg]); },
                get refCount() { trace.push('refCount'); return refCount; }, destroy() { trace.push('destroy'); } };
            call('letter-release-' + String(refCount) + '-' + typeof refCount, () => value._releaseLetterTexture());
            save('release');
        }
        const raw = Symbol('decRef failure'), release = make(cc.Label);
        release._letterTexture = { decRef() { throw raw; } };
        check(attempt('letter-release-error', () => release._releaseLetterTexture()).error === raw && release._letterTexture === null, 'release partial write');
        const acquire = make(cc.Label); acquire._cacheMode = cc.Label.CacheMode.CHAR;
        acquire._native = { getLetterTexture() { trace.push('getLetterTexture'); return { addRef() { trace.push('addRef'); } }; } };
        call('letter-acquire-existing', () => acquire._acquireLetterTexture());
        check(acquire._letterTexture && trace.includes('addRef'), 'acquire existing'); save('acquire-existing');
        acquire._letterTexture = null; acquire._font = new cc.BitmapFont(); assets.push(acquire._font);
        call('letter-acquire-bitmap-skip', () => acquire._acquireLetterTexture()); check(acquire._letterTexture === null, 'bitmap skip'); save('bitmap-skip');
        for (const name of ['Sprite', 'Label', 'Graphics']) {
            const descriptor = Object.getOwnPropertyDescriptor(cc[name].prototype, 'priority');
            const parent = Object.getPrototypeOf(cc[name].prototype), previous = Object.getOwnPropertyDescriptor(parent, 'priority');
            try {
                Object.defineProperty(parent, 'priority', { configurable: true, get() { trace.push('super-get'); return 23; },
                    set(value) { trace.push(['super-set', normalize(value)]); } });
                const value = make(cc[name]); delete value.priority;
                check(call(name + '-priority-super-get', () => descriptor.get.call(value)) === 23, 'dynamic super getter');
                call(name + '-priority-super-set', () => descriptor.set.call(value, 13)); save(name + '-priority');
                if (name === 'Sprite') {
                    Object.defineProperty(parent, 'priority', { configurable: true, get () { return wide; },
                        set (input) { check(this === value && input === coordinateToken, 'raw super setter argument'); trace.push('raw-super-set'); } });
                    check(call('sprite-raw-priority-get', () => descriptor.get.call(value)) === wide, 'raw super priority getter');
                    call('sprite-raw-priority-set', () => descriptor.set.call(value, coordinateToken));
                    check(trace[0] === 'raw-super-set' && trace[1] === 'select:setPriority' &&
                        trace[2]?.[1][0] === normalize(coordinateToken), 'priority writes to super before publishing the original value');
                    save('sprite-raw-priority');
                }
                Object.defineProperty(parent, 'priority', { configurable: true, get() { throw raw; }, set() { throw raw; } });
                check(attempt(name + '-priority-super-get-error', () => descriptor.get.call(value)).error === raw, 'super getter raw error');
                check(attempt(name + '-priority-super-set-error', () => descriptor.set.call(value, 13)).error === raw, 'super setter raw error');
                Object.defineProperty(parent, 'priority', { configurable: true, writable: false, value: 1 });
                check(attempt(name + '-priority-super-readonly', () => descriptor.set.call(value, 13)).error instanceof TypeError, 'readonly super write');
            } finally { if (previous) Object.defineProperty(parent, 'priority', previous); else delete parent.priority; }
        }
        const parent = Object.getPrototypeOf(cc.Sprite.prototype);
        const previousCleanup = Object.getOwnPropertyDescriptor(parent, '_onPreDestroy');
        const spriteCleanup = cc.Sprite.prototype._onPreDestroy;
        const parentFailure = Symbol('parent cleanup'), materialFailure = Symbol('material cleanup'), centerFailure = Symbol('center cleanup');
        const cleanupOwner = {
            _materials: [{}],
            _materialInstances: [],
            _native: { resizeMaterials () { trace.push('release-materials'); throw materialFailure; } },
            _releaseFillCenterView () { check(this === cleanupOwner, 'center cleanup receiver'); trace.push('release-center'); },
        };
        try {
            Object.defineProperty(parent, '_onPreDestroy', { configurable: true, get () {
                check(this === cleanupOwner, 'parent cleanup lookup receiver');
                trace.push('lookup-parent');
                throw parentFailure;
            } });
            check(attempt('sprite-cleanup-parent-failure', () => spriteCleanup.call(cleanupOwner)).error === parentFailure &&
                trace.join() === 'lookup-parent,release-center', 'parent exception survives fill center cleanup');
            save('sprite-cleanup-parent-failure');
            cleanupOwner._releaseFillCenterView = function () { trace.push('release-center'); throw centerFailure; };
            check(attempt('sprite-cleanup-final-failure', () => spriteCleanup.call(cleanupOwner)).error === centerFailure &&
                trace.join() === 'lookup-parent,release-center', 'the cleanup exception overrides the earlier exception');
            save('sprite-cleanup-final-failure');
            cleanupOwner._releaseFillCenterView = function () { trace.push('release-center'); };
            const onParent = function () { check(this === cleanupOwner, 'parent cleanup invocation receiver'); trace.push('call-parent'); };
            Object.defineProperty(onParent, 'call', { get () { throw Error('super must invoke the selected function directly'); } });
            Object.defineProperty(parent, '_onPreDestroy', { configurable: true, value: onParent });
            check(attempt('sprite-cleanup-material-failure', () => spriteCleanup.call(cleanupOwner)).error === materialFailure &&
                trace.join() === 'call-parent,release-materials,release-center' && cleanupOwner._materials.length === 1,
                'material failure keeps partial state and still releases the fill center');
            save('sprite-cleanup-material-failure');
        } finally {
            if (previousCleanup) Object.defineProperty(parent, '_onPreDestroy', previousCleanup);
            else Reflect.deleteProperty(parent, '_onPreDestroy');
        }
        const componentProto = cc.Component.prototype;
        const oldComponentCleanup = Object.getOwnPropertyDescriptor(componentProto, '_onPreDestroy');
        const base = {
            _colorValue: {},
            constructor: cc.UIRenderer,
            _materials: [{}],
            _materialInstances: [],
            _native: { resizeMaterials (count) { check(count === 0, 'release renderer native slots'); trace.push('release-materials'); } },
        };
        try {
            const cleanup = function () { throw Error('renderer should use the selected .call'); };
            Object.defineProperty(cleanup, 'call', { get () {
                trace.push('select-parent-call');
                return function (target) { check(this === cleanup && target === base, 'renderer parent call receivers'); trace.push('call-parent'); };
            } });
            Object.defineProperty(componentProto, '_onPreDestroy', { ...oldComponentCleanup, configurable: true, value: cleanup });
            call('renderer-cleanup-parent-override', () => cc.UIRenderer.prototype._onPreDestroy.call(base));
            check(trace.join() === 'select-parent-call,call-parent,release-materials' && base._native === null && base._materials.length === 0,
                'renderer invokes parent then clears its own material and backend state');
            save('renderer-cleanup-parent-override');
        } finally {
            if (oldComponentCleanup) Object.defineProperty(componentProto, '_onPreDestroy', oldComponentCleanup);
            else Reflect.deleteProperty(componentProto, '_onPreDestroy');
        }
        // Real components exercise native field publication, material bindings and texture creation.
        for (const name of typeof cc.Node._withComponentRestore === 'function' ? ['Sprite', 'Label', 'Graphics', 'RichText', 'Mask'] : []) {
            const node = new cc.Node('restore-' + name); node.active = false; nodes.push(node);
            const component = new cc[name]();
            if (typeof component._restoreNativeProperties !== 'function') { check(name === 'Mask', 'legacy restore availability'); component._destroyImmediate(); continue; }
            if (name === 'Label') { component._fontFamily = 'Arial'; component._cacheMode = cc.Label.CacheMode.CHAR; }
            call(name + '-real-restore', () => component._restoreNativeProperties());
            if (name === 'Label') {
                check(component._letterTexture, 'CHAR texture created');
                call('letter-real-release', () => component._releaseLetterTexture());
                check(component._letterTexture === null, 'CHAR texture released');
                call('letter-real-reacquire', () => component._acquireLetterTexture());
            }
            if (typeof cc.Node._withComponentRestore !== 'function') { component._destroyImmediate(); continue; }
            if (name === 'Label' || name === 'RichText') {
                for (const input of [null, undefined, 77, Symbol('text'), { toString() { trace.push('string-convert'); return 'restored'; } }]) {
                    call(name + '-string-' + typeof input, () => { component.string = input; });
                    check(typeof component.string === 'string', 'public string normalization');
                    save(name + '-string');
                }
                const bad = { toString() { throw raw; } };
                check(attempt(name + '-string-error', () => { component._string = bad; }).error === raw, 'string conversion raw error');
                const original = Object.getOwnPropertyDescriptor(globalThis, 'String');
                try {
                    Object.defineProperty(globalThis, 'String', { configurable: true, get() { trace.push('String'); return function (value) { trace.push(['String-input', typeof value]); return 'selected String'; }; } });
                    call(name + '-string-global-override', () => { component.string = 19; });
                    check(component.string === 'selected String', 'dynamic String selection'); save(name + '-String-global');
                } finally { Object.defineProperty(globalThis, 'String', original); }
            }
            call(name + '-real-mount', () => cc.Node._withComponentRestore(() => { node._components = [component]; }));
            check(component.node === node, name + ' mounted');
            const clone = call(name + '-real-clone', () => cc.instantiate(node)); nodes.push(clone);
            check(clone !== node && clone.getComponent(cc[name]), name + ' clone component');
            results.push({ name: name + '-real', mounted: true, clone: true });
        }
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        for (const asset of assets) asset.destroy();
        driver.action = driver.result = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('RENDERER_RESTORE ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
