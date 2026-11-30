function installCanvasShellCleanupFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Canvas and renderer cleanup'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CANVAS_SHELL_CLEANUP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'canvas-cleanup-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('view error'), replacement = Symbol('cleanup error'), legacy = cc.cclegacy;
        const check = (value, message) => { if (!value) throw Error(message); }; director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const save = name => results.push({ name, trace: trace.splice(0) });
        const descriptors = Object.fromEntries(['view', 'screen', 'visibleRect'].map(name => [name, Object.getOwnPropertyDescriptor(legacy, name)]));
        let scale = 2, failOn, failOff;
        const view = {
            getScaleY() { trace.push('scale'); return scale; },
            on(name, _callback, target) { trace.push('on:' + name); check(target === canvas, 'view listener target'); if (name === failOn) throw raw; },
            off(name, _callback, target) { trace.push('off:' + name); check(target === canvas, 'view listener target'); if (name === failOff) throw raw; },
        };
        const backend = { get setViewMetrics() { trace.push('metrics-method'); return (height, visible) => { trace.push('metrics:' + height + ':' + visible); }; } };
        const canvas = {
            get _native() { trace.push('native'); return backend; },
            node: { getComponent(name) { trace.push('widget:' + name); return { updateAlignment() { trace.push('alignment'); } }; } },
            _onResizeCamera: cc.Canvas.prototype._onResizeCamera,
        };
        Object.defineProperties(legacy, {
            view: { configurable: true, get() { trace.push('view'); return view; } },
            screen: { configurable: true, get() { trace.push('screen'); return { get windowSize() { trace.push('window-size'); return { get height() { trace.push('height'); return 120; } }; } }; } },
            visibleRect: { configurable: true, get() { trace.push('visible-rect'); return { get height() { trace.push('visible-height'); return 80; } }; } },
        });
        try {
            call('resize', () => canvas._onResizeCamera());
            check(trace.join() === 'view,scale,native,metrics-method,screen,window-size,height,visible-rect,visible-height,metrics:60:80', 'resize getter order'); save('resize');
            scale = 0; call('zero-scale', () => canvas._onResizeCamera());
            check(!trace.includes('screen') && trace[trace.length - 1] === 'metrics:0:80', 'nonpositive scale short-circuit'); save('zero-scale');
            scale = { [Symbol.toPrimitive](hint) { trace.push('scale:' + hint); return 3; } };
            call('scale-coercion', () => canvas._onResizeCamera());
            check(trace.filter(value => value === 'scale:number').length === 2 && trace[trace.length - 1] === 'metrics:40:80', 'scale comparison and division coercion'); save('scale-coercion'); scale = 2;
            const sync = cc.Canvas.prototype._syncCanvasView;
            call('preload', () => sync.call(canvas, 1));
            check(trace.indexOf('alignment') < trace.indexOf('scale'), 'alignment precedes view metrics'); save('preload');
            call('enable', () => sync.call(canvas, 4)); check(canvas._viewListening, 'listening after enable'); save('enable');
            call('enable-again', () => sync.call(canvas, 4)); check(trace.join() === 'view', 'no duplicate listeners'); save('enable-again');
            call('disable', () => sync.call(canvas, 64)); check(!canvas._viewListening, 'unsubscribed before return'); save('disable');
            failOn = 'design-resolution-changed';
            check(attempt('subscribe-error', () => sync.call(canvas, 4)).error === raw && canvas._viewListening, 'original subscribe exception and partial state'); save('subscribe-error'); failOn = undefined;
            failOff = 'canvas-resize';
            check(attempt('unsubscribe-error', () => sync.call(canvas, 64)).error === raw && !canvas._viewListening, 'original unsubscribe exception and partial state'); save('unsubscribe-error'); failOff = undefined;
            call('strict-phase', () => sync.call(canvas, '4')); check(trace.join() === 'view', 'strict phase matching'); save('strict-phase');
        } finally {
            for (const [name, descriptor] of Object.entries(descriptors)) {
                if (descriptor) Object.defineProperty(legacy, name, descriptor); else delete legacy[name];
            }
        }
        const graphics = cc.Graphics.prototype, mask = cc.Mask.prototype;
        const from = { setGraphics(value) { trace.push(value === null ? 'disconnect' : 'unexpected'); } };
        const to = { get setGraphics() { trace.push('graphics-method'); return value => { trace.push('connect:' + (value === renderer ? 'receiver' : value)); }; } };
        const renderer = { _mask: from, get _native() { trace.push('graphics-native'); return 'backend'; } };
        call('mask-link', () => graphics._setMask.call(renderer, to));
        check(trace.join() === 'disconnect,graphics-method,connect:receiver', 'direct graphics identity without projection lookup'); save('mask-link');
        call('same-mask', () => graphics._setMask.call(renderer, to)); check(!trace.length, 'same mask is a no-op'); save('same-mask');
        const fake = { _materials: [], _materialInstances: [], _native: null, _mask: null, _setMask: graphics._setMask, _nativeDestroyed: false, _pathOverride: undefined };
        call('graphics-release', () => graphics._destroyNative.call(fake)); check(fake._nativeDestroyed && fake._pathOverride === null && fake._native === null, 'graphics projection retired'); save('graphics-release');
        call('graphics-release-again', () => graphics._destroyNative.call(fake)); save('graphics-release-again');
        const broken = { _nativeDestroyed: false, _setMask() { trace.push('mask-error'); throw raw; } };
        check(attempt('graphics-release-error', () => graphics._destroyNative.call(broken)).error === raw && broken._nativeDestroyed && broken._pathOverride === null, 'partial graphics state and original exception'); save('graphics-release-error');
        const fakeMask = { _nativeDestroyed: false, set _spriteFrame(_value) { trace.push('frame'); }, set _native(_value) { trace.push('native'); } };
        call('mask-release', () => mask._destroyNative.call(fakeMask)); check(trace.join() === 'frame,native' && fakeMask._nativeDestroyed, 'mask chained assignment order'); save('mask-release');
        for (const [name, prototype] of [['graphics', graphics], ['mask', mask]]) {
            const parent = Object.getPrototypeOf(prototype), descriptor = Object.getOwnPropertyDescriptor(parent, '_onPreDestroy');
            let parentError, cleanupError;
            Object.defineProperty(parent, '_onPreDestroy', { configurable: true, value() { trace.push('parent'); if (parentError) throw parentError; return 42; } });
            const override = { _destroyNative() { trace.push('cleanup'); if (cleanupError) throw cleanupError; } };
            try {
                call(name + '-pre-destroy', () => prototype._onPreDestroy.call(override));
                check(trace.join() === 'parent,cleanup', 'parent before finally cleanup'); save(name + '-pre-destroy');
                parentError = raw;
                check(attempt(name + '-parent-error', () => prototype._onPreDestroy.call(override)).error === raw, 'original parent exception');
                check(trace.join() === 'parent,cleanup', 'cleanup after parent error'); save(name + '-parent-error');
                cleanupError = replacement;
                check(attempt(name + '-cleanup-error', () => prototype._onPreDestroy.call(override)).error === replacement, 'finally cleanup exception replaces parent error');
                check(trace.join() === 'parent,cleanup', 'cleanup error order'); save(name + '-cleanup-error');
            } finally {
                if (descriptor) Object.defineProperty(parent, '_onPreDestroy', descriptor); else delete parent._onPreDestroy;
            }
        }
        const node = new cc.Node('native listeners'); node.active = false;
        const actual = node.addComponent(cc.Canvas); node.active = true;
        call('native-activate', () => director.getScene().addChild(node)); check(Boolean(actual._viewListening), 'actual Canvas listener state');
        const clone = call('native-clone', () => cc.instantiate(node));
        check(!clone.activeInHierarchy && !clone.getComponent(cc.Canvas)._viewListening, 'clone starts with fresh listener state');
        call('native-disable', () => { node.active = false; }); check(!actual._viewListening, 'actual Canvas unsubscription');
        call('native-destroy', () => { node._destroyImmediate(); clone._destroyImmediate(); }); save('native-lifecycle');
        driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('CANVAS_SHELL_CLEANUP ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
