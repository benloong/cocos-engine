function installRuntimeCleanupObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__runtimeCleanupState = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        if (args[1]?.schedulerRuntime) {
            state.scheduler = args[1].schedulerRuntime;
            if (override) {
                const method = state.scheduler.controllers.get;
                Object.defineProperty(state.scheduler.controllers, 'get', { configurable: true, get() { ++state.reads; return method; } });
            }
        }
        if (args[1]?.spriteCleanup) state.sprite = args[1].spriteCleanup;
        if (args[1]?.colorOwner?.cleanup) state.renderer = args[1].colorOwner;
        const reads = state.reads, result = Reflect.apply(original, this, args);
        state.probed ||= state.reads !== reads;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installRuntimeCleanupFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Runtime cleanup'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RUNTIME_CLEANUP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const state = globalThis.__runtimeCleanupState, check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const source = value => Function.prototype.toString.call(value).includes('[native code]');
        const observations = [], cases = {}, weak = [], views = [], sentinel = Symbol('body failure'), cleanupError = Symbol('cleanup failure');
        const descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        cases.native = source(cc.Scheduler.prototype.unscheduleAll); check(cases.native === (mode === 'ON'), 'scheduler method signature');
        const a = new cc.Scheduler(), originalScheduler = director.getScheduler();
        let b = new cc.Scheduler();
        const target = { uuid: 'cleanup-target', update() {} }, callback = function () {};
        a.schedule(callback, target, 0, 0, 0, false); a.scheduleUpdate(target, 3, false);
        call('schedulerClear', () => a.unscheduleAll()); check(!a.isScheduled(callback, target), 'timers cleared');
        const borrowed = { unscheduleAllWithMinPriority(value) { this.priority = value; } };
        call('schedulerBorrowed', () => cc.Scheduler.prototype.unscheduleAll.call(borrowed)); check(borrowed.priority === 2147483648, 'actual priority method lookup');
        const priority = cc.Scheduler.prototype.unscheduleAllWithMinPriority;
        call('schedulerCold', () => priority.call(b));
        check(call('schedulerGetterBorrowed', () => cc.Director.prototype.getScheduler.call({ _scheduler: sentinel })) === sentinel, 'borrowed Director getter');
        call('schedulerPublishA', () => { director._scheduler = a; }); check(director.getScheduler() === a, 'current public scheduler');
        call('schedulerPublicGet', () => check(director.getScheduler() === a, 'public query identity'));
        call('schedulerPublishB', () => { director._scheduler = b; }); check(director.getScheduler() === b, 'replacement identity');
        if (state.scheduler) {
            const controllers = state.scheduler.controllers, saved = descriptor(controllers, 'get');
            define(controllers, 'get', { configurable: true, get() { throw sentinel; } });
            try {
                const failed = attempt('schedulerLookupError', () => priority.call(a)); check(failed.threw && failed.error === sentinel, 'raw controller lookup error');
            } finally { if (saved) define(controllers, 'get', saved); else delete controllers.get; }
            const type = jsb._Scheduler; let created = 0;
            jsb._Scheduler = function () { ++created; return new type(); };
            try { call('schedulerActualConstructor', () => priority.call(new cc.Scheduler())); }
            finally { jsb._Scheduler = type; }
            check(created === 1, 'actual controller constructor');
            const controller = controllers.get(a), dispatch = controller._dispatch;
            controller._dispatch = function (operation, value) { check(this === controller && operation === 5 && value === sentinel, 'actual native dispatch receiver/raw argument'); throw cleanupError; };
            try { const failed = attempt('schedulerDispatchError', () => priority.call(a, sentinel)); check(failed.threw && failed.error === cleanupError, 'raw native dispatch error'); }
            finally { controller._dispatch = dispatch; }
        }
        const active = new WeakRef(b); weak.push(new WeakRef(a), active); b = null;
        driver.action = driver.result = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        call('schedulerActiveOwner', () => check(active.deref() !== undefined && active.deref() === director.getScheduler(), 'current scheduler owned without an external reference'));
        call('schedulerRestore', () => { director._scheduler = originalScheduler; }); cases.scheduler = true;
        if (state.renderer && state.sprite) {
            const renderer = state.renderer, sprite = state.sprite, parent = renderer.cleanup.parent.prototype;
            const saved = descriptor(parent, '_onPreDestroy'), order = [];
            define(parent, '_onPreDestroy', { configurable: true, value() { order.push('parent'); } });
            const fake = { _colorValue: null, constructor: renderer.cleanup.type, _materials: [], _materialInstances: [], _native: { resizeMaterials(value) { check(value === 0, 'material resize'); order.push('material'); } } };
            try {
                call('rendererPreDestroy', () => renderer.prototype._onPreDestroy.call(fake));
                equal(order.splice(0), ['parent', 'material'], 'base renderer cleanup order'); check(fake._native === null, 'base renderer backend detached');
                const foreign = { _colorValue: null, constructor: Object };
                call('rendererDerived', () => renderer.prototype._onPreDestroy.call(foreign)); equal(order.splice(0), ['parent'], 'derived renderer skips base-only material clear');
                const borrowedSprite = { _colorValue: null, constructor: Object, _materials: [], _materialInstances: [], _native: null, _releaseFillCenterView() { order.push('center'); } };
                call('spritePreDestroy', () => sprite.prototype._onPreDestroy.call(borrowedSprite)); equal(order.splice(0), ['parent', 'center'], 'sprite cleanup finally order');
                define(parent, '_onPreDestroy', { configurable: true, value() { order.push('parent'); throw sentinel; } });
                let failed = attempt('spriteBodyError', () => sprite.prototype._onPreDestroy.call(borrowedSprite)); check(failed.threw && failed.error === sentinel, 'raw parent failure'); equal(order.splice(0), ['parent', 'center'], 'finally after failure');
                borrowedSprite._releaseFillCenterView = function () { order.push('center'); throw cleanupError; };
                failed = attempt('spriteFinallyError', () => sprite.prototype._onPreDestroy.call(borrowedSprite)); check(failed.threw && failed.error === cleanupError, 'finally failure replaces body failure'); equal(order.splice(0), ['parent', 'center'], 'both failure stages execute');
            } finally { define(parent, '_onPreDestroy', saved); }
            const node = new cc.Node('Cleanup sprite'); node.active = false; director.getScene().addChild(node);
            const value = node.addComponent(cc.Sprite), center = call('spriteCenterBind', () => sprite.prototype._bindFillCenter.call(value));
            const color = value.color;
            call('spriteRealPreDestroy', () => value._onPreDestroy());
            check(value._fillCenterView === null && typeof descriptor(center, 'x').value === 'number' && descriptor(center, 'x').writable, 'fill-center detached to writable data');
            views.push(center, color); weak.push(new WeakRef(node), new WeakRef(value));
            call('spriteRealDestroy', () => node.destroy());
            call('spriteCommit', () => jsb.Node._requestDestruction());
            cases.cleanup = true;
        }
        const native = jsb.Director?.getInstance?.();
        if (native && typeof jsb.Director._installFrameStages === 'function') {
            const map = cc.assetManager.assets._map, count = cc.assetManager.assets._count;
            cc.assetManager.assets._map = Object.create(null); cc.assetManager.assets._count = 0;
            try { check(call('purgeNative', () => native.purgeDirector()) === true, 'native purge'); }
            finally { cc.assetManager.assets._map = map; cc.assetManager.assets._count = count; native.startAnimation(); }
            call('purgeCommit', () => jsb.Node._requestDestruction()); cases.purge = true;
        }
        check(!state.probed, 'metadata getters not probed'); if (override && state.scheduler) check(state.reads > 0, 'actual controller getter');
        driver.action = driver.result = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'runtime-cleanup-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations, getterNotProbed: !state.probed }, weak, views, marker, restarted);
    }
    function finish(result, weak, views, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.filter(value => value.deref()); if (retained.length) throw Error('collection: ' + retained.map(value => value.deref().constructor.name).join(','));
                for (const [index, view] of views.entries()) { const axis = index === 0 ? 'x' : 'r'; view[axis] = 7; if (view[axis] !== 7) throw Error('detached view remains writable: ' + axis + '=' + view[axis]); }
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('RUNTIME_CLEANUP ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('RUNTIME_CLEANUP_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
