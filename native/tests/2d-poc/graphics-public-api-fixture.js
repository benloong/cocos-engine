function observeGraphicsPublicAPI() {
    const install = jsb.Node._installNativeShell; globalThis.__graphicsDiagnosticState = null;
    if (install?.length !== 5) return;
    const wrapped = function (...args) {
        const result = Reflect.apply(install, this, args);
        if (args[1]?.diagnosticsState && result?.state) globalThis.__graphicsDiagnosticState = result.state;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: install.length }); jsb.Node._installNativeShell = wrapped;
}
function installGraphicsPublicAPIFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Graphics public API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('GRAPHICS_PUBLIC_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], proto = cc.Graphics.prototype;
        const marker = jsb.fileUtils.getWritablePath() + 'graphics-public-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('graphics failure'), token = {};
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const scalar = value => value === token ? 'token' : value === undefined ? 'undefined' : typeof value === 'symbol' || typeof value === 'bigint' ? String(value) : value;
        const save = name => results.push({ name, trace: trace.splice(0) });
        const backend = new Proxy({}, { get(_owner, key) { trace.push('select:' + String(key)); return function (...args) {
            trace.push(['call:' + String(key), this === backend, args.map(scalar)]); return String(key).endsWith('Count') ? 0 : token;
        }; } });
        const make = () => ({ _native: backend, _nativeDestroyed: false, isValid: true, _pathOverride: undefined, _mask: null,
            _materials: [], _materialInstances: [], _customMaterial: null, _ensureNative() { trace.push('ensure'); return backend; },
            _syncNativeStyles() { trace.push('styles'); }, updateMaterial() { trace.push('update-material'); } });
        const paths = [['moveTo', 2], ['lineTo', 2], ['close', 0], ['rect', 4], ['roundRect', 5], ['circle', 3], ['ellipse', 4], ['arc', 3], ['bezierCurveTo', 6], ['quadraticCurveTo', 4]];
        for (const [name, length] of paths) {
            check(proto[name].name === name && proto[name].length === length, 'public method signature');
            check(attempt(name + '-nonconstructible', () => new proto[name]()).error instanceof TypeError, 'method nonconstructible');
            for (const state of [null, undefined, false, 0, backend]) {
                const owner = { get impl() { trace.push('impl'); return state; } };
                const result = attempt(name + '-optional-' + observations.length, () => proto[name].call(owner, 1, 2, 3, undefined, undefined, undefined, token));
                check(!!result.threw === (state === false || state === 0), 'optional impl call');
                if (!result.threw) check(result.value === undefined, 'ignored backend return'); save('path');
            }
            const owner = { get impl() { throw raw; } };
            check(attempt(name + '-impl-error', () => proto[name].call(owner)).error === raw, 'raw impl error');
        }
        call('arc-explicit-null', () => proto.arc.call({ impl: backend }, 1, 2, 3, null, null, null)); save('arc-null');
        const impl = Object.getOwnPropertyDescriptor(proto, 'impl');
        for (const value of [undefined, null, false, 0, token, backend]) {
            const owner = make(); owner._pathOverride = value;
            check(call('impl-get-' + observations.length, () => impl.get.call(owner)) === (value === undefined ? backend : value), 'impl identity'); save('impl-get');
            call('impl-set-' + observations.length, () => impl.set.call(owner, value));
            check(owner._pathOverride === (value === backend ? undefined : value), 'impl normalization'); save('impl-set');
        }
        const reread = make(); let reads = 0;
        Object.defineProperty(reread, '_pathOverride', { get() { trace.push('override:' + ++reads); return reads === 1 ? token : backend; } });
        check(call('impl-reread', () => impl.get.call(reread)) === backend && reads === 2, 'impl field reread'); save('impl-reread');
        const dead = { _nativeDestroyed: true, get _native() { throw raw; }, set _pathOverride(_value) { throw raw; } };
        call('impl-destroyed-no-write', () => impl.set.call(dead, token));
        for (const override of [undefined, null, false, backend]) {
            for (const name of ['clear', 'fill', 'stroke', 'fillRect']) {
                const owner = make(); owner._pathOverride = override;
                owner.rect = function (...args) { trace.push(['rect-override', args.map(scalar)]); };
                owner.fill = function () { trace.push('fill-override'); };
                const result = attempt(name + '-override-' + observations.length, () => proto[name].call(owner, 1, 2, 3, 4, token));
                check(!!result.threw === (name === 'clear' && override === false), 'clear vs drawing semantics'); save('draw');
            }
        }
        const failedRect = make(); failedRect._pathOverride = token;
        failedRect.rect = function () { trace.push('rect-error'); throw raw; }; failedRect.fill = function () { throw Error('fill after error'); };
        check(attempt('fillRect-rect-error', () => proto.fillRect.call(failedRect, 1, 2, 3, 4)).error === raw, 'rect failure short circuit'); save('fillRect-error');
        const reentrantRect = make(); reentrantRect._pathOverride = token;
        reentrantRect.fill = function () { throw Error('stale fill method'); };
        reentrantRect.rect = function () { trace.push('rect-reentrant'); this.fill = function () { trace.push('new-fill'); }; };
        call('fillRect-reentrant-fill', () => proto.fillRect.call(reentrantRect, 1, 2, 3, 4)); save('fillRect-reentrant');
        for (const owner of [{ _nativeDestroyed: true }, { _nativeDestroyed: false, isValid: false }, { _nativeDestroyed: false, isValid: true, _native: backend }]) {
            const expected = owner._native || null;
            check(call('ensure-existing-' + observations.length, () => proto._ensureNative.call(owner)) === expected, 'ensure validity'); save('ensure');
        }
        check(call('ensure-destroyed-short-circuit', () => proto._ensureNative.call({ _nativeDestroyed: true, get isValid() { throw raw; } })) === null, 'destroyed skips validity getter');
        const nativeReread = { _nativeDestroyed: false, isValid: true }; let nativeReads = 0;
        Object.defineProperty(nativeReread, '_native', { get() { trace.push('ensure-native:' + ++nativeReads); return nativeReads === 1 ? backend : token; } });
        check(call('ensure-native-reread', () => proto._ensureNative.call(nativeReread)) === token && nativeReads === 2, 'ensure final native reread'); save('ensure-reread');
        const originalGraphics = n2d.Graphics;
        try {
            n2d.Graphics = function () { trace.push('construct-backend'); return backend; };
            const owner = make(); owner._native = null; owner._mask = { setGraphics(value) { trace.push(['mask-bind', value === backend]); } };
            check(call('ensure-create', () => proto._ensureNative.call(owner)) === backend, 'created backend identity'); save('ensure-create');
            const partial = make(); partial._native = null; partial._syncNativeStyles = function () { trace.push('style-failure'); throw raw; };
            check(attempt('ensure-style-error', () => proto._ensureNative.call(partial)).error === raw && partial._native === backend, 'created backend survives style failure'); save('ensure-partial');
            n2d.Graphics = function () { throw raw; };
            const failed = make(); failed._native = null;
            check(attempt('ensure-constructor-error', () => proto._ensureNative.call(failed)).error === raw && failed._native === null, 'constructor raw error');
        } finally { n2d.Graphics = originalGraphics; }
        const styleOwner = make(); let colorReads = 0;
        for (const name of ['lineWidth', 'fillColor', 'strokeColor', 'lineJoin', 'lineCap', 'miterLimit']) Object.defineProperty(styleOwner, '_' + name, { get() { trace.push('field:' + name); return token; } });
        Object.defineProperty(styleOwner, 'color', { get() { trace.push('color:' + ++colorReads); return { r: 1, g: 2, b: 3, a: 4 }; } });
        call('sync-styles', () => proto._syncNativeStyles.call(styleOwner)); check(colorReads === 4, 'color re-read per channel'); save('styles');
        for (const name of ['color', 'fillColor', 'strokeColor']) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name), owner = make();
            owner['_' + name] = { set(value) { trace.push(['view-set', value === token]); } };
            check(call(name + '-get', () => descriptor.get.call(owner)) === owner['_' + name], 'view identity');
            call(name + '-set', () => descriptor.set.call(owner, token)); save('value');
            owner['_' + name] = { set() { throw raw; } };
            check(attempt(name + '-set-error', () => descriptor.set.call(owner, token)).error === raw, 'view raw error'); save('value-error');
        }
        const colorOwner = make(); colorOwner._color = { set() { trace.push('color-view-write'); } };
        const colorInput = { get r() { trace.push('input-r'); return 1; }, get g() { trace.push('input-g'); throw raw; } };
        check(attempt('color-channel-error', () => Object.getOwnPropertyDescriptor(proto, 'color').set.call(colorOwner, colorInput)).error === raw, 'color raw channel error'); save('color-channel');
        const material = Object.getOwnPropertyDescriptor(proto, 'customMaterial'), materialOwner = make();
        call('material-set', () => material.set.call(materialOwner, token)); check(materialOwner._customMaterial === token, 'material written');
        check(call('material-get', () => material.get.call(materialOwner)) === token, 'material identity'); save('material');
        materialOwner.updateMaterial = function () { throw raw; };
        check(attempt('material-update-error', () => material.set.call(materialOwner, null)).error === raw && materialOwner._customMaterial === null, 'material partial state');
        call('update-material', () => proto.updateMaterial.call(make())); save('update-material');
        for (const state of [null, undefined, false, 0, backend]) {
            const owner = make(); owner._native = state;
            call('restore-' + observations.length, () => proto.onRestore.call(owner)); save('restore');
            const result = attempt('flush-' + observations.length, () => proto.updateRenderer.call(owner));
            check(!!result.threw === (state === false || state === 0), 'flush optional backend'); save('flush');
        }
        const diagnostics = globalThis.__graphicsDiagnosticState;
        if (diagnostics) {
            call('warning-default', () => proto.activeSubModel.call({ node: null }, 1));
            const previous = diagnostics.ccWarn;
            try {
                diagnostics.ccWarn = function (message) { trace.push(message); };
                call('warning-override', () => proto.activeSubModel.call({ node: { name: 'Graphics node' } }, 1)); save('warning');
                diagnostics.ccWarn = function () { throw raw; };
                check(attempt('warning-error', () => proto.activeSubModel.call({ node: null })).error === raw, 'warning raw error');
            } finally { diagnostics.ccWarn = previous; }
        }
        const host = new cc.Node('real-graphics'); host.active = false; const graphics = host.addComponent(cc.Graphics);
        let realPathIndex = 0;
        for (const [name, args] of [['clear', []], ['moveTo', [0, 0]], ['lineTo', [12, 0]], ['lineTo', [12, 12]], ['close', []], ['stroke', []], ['fill', []],
            ['rect', [1, 2, 5, 6]], ['fillRect', [1, 2, 5, 6]], ['circle', [3, 4, 2]], ['ellipse', [3, 4, 2, 1]], ['roundRect', [1, 2, 5, 6, 1]],
            ['arc', [3, 4, 2]], ['bezierCurveTo', [1, 2, 3, 4, 5, 6]], ['quadraticCurveTo', [1, 2, 3, 4]]]) call('real-' + name + '-' + realPathIndex++, () => graphics[name](...args));
        const inputColor = new cc.Color(3, 4, 5, 6);
        for (const name of ['color', 'fillColor', 'strokeColor']) call('real-' + name, () => { graphics[name] = inputColor; });
        const actualMaterial = call('real-material-new', () => new cc.Material());
        call('real-material-set', () => { graphics.customMaterial = actualMaterial; }); check(graphics.customMaterial === actualMaterial, 'real material identity');
        call('real-material-clear', () => { graphics.customMaterial = null; });
        host._destroyImmediate(); actualMaterial.destroy(); driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, diagnostics: !!diagnostics, observations, results }), sampleFile);
        console.log('GRAPHICS_PUBLIC ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
