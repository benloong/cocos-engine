function installDirectorInitializationObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__directorInitialization = { observations: [], reads: 0, probed: false };
    // A second real Root would replace Root::instance. Borrowed API probes use
    // a test constructor allocation; actual application startup stays unchanged.
    jsb.Root = new Proxy(jsb.Root, { construct(target, values, newTarget) {
        if (!state.borrowedRoot) return Reflect.construct(target, values, newTarget);
        if (values.length !== 1 || !values[0]) throw Error('Root construction arguments');
        ++state.borrowedConstructions;
        return Object.create(newTarget.prototype);
    } });
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.directorScheduler, initialization = setup?.initialization;
        let previous;
        if (initialization) {
            state.setup = initialization;
            if (override) {
                previous = Object.getOwnPropertyDescriptor(initialization.root.prototype, 'initialize');
                Object.defineProperty(initialization.root.prototype, 'initialize', { configurable: true, get() {
                    ++state.reads; if (this === initialization.root.prototype) throw Error('Eager Root initialization getter'); return previous.value;
                } });
            }
        }
        const reads = state.reads, result = Reflect.apply(original, this, args); state.probed ||= state.reads !== reads;
        if (setup) {
            const proto = setup.prototype, method = proto.init;
            state.native = Function.prototype.toString.call(method).includes('[native code]');
            state.pipelineNative = Function.prototype.toString.call(proto.setupRenderPipelineBuilder).includes('[native code]');
            proto.init = new Proxy(method, { apply(target, receiver, values) {
                const driver = { invoke() { this.value = Reflect.apply(target, receiver, values); } };
                try {
                    state.observations.push('actualDirectorInit');
                    if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Director initialization observation failed');
                    state.root = new WeakRef(receiver._root); state.result = driver.value;
                    return driver.value;
                } finally {
                    proto.init = method;
                    if (previous) Object.defineProperty(initialization.root.prototype, 'initialize', previous);
                }
            } });
        }
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installDirectorInitializationFixture(cc, mode, override) {
    const { director, Director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Director initialization'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('DIRECTOR_INITIALIZATION_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const state = globalThis.__directorInitialization, check = (value, message) => { if (!value) throw Error(message); };
        const equal = (value, expected, message) => check(JSON.stringify(value) === JSON.stringify(expected), message);
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), proto = Director.prototype;
        const cases = { native: source(proto.init), pipelineNative: source(proto.setupRenderPipelineBuilder), behavior: true };
        check(cases.native === (mode === 'ON') && cases.pipelineNative === (mode === 'ON'), 'selected implementations');
        if (state.observations.length) {
            equal(state.observations, ['actualDirectorInit'], 'actual startup once');
            check(state.root.deref() === director.root && state.result === undefined, 'actual Root identity and ignored initialization result');
        }
        check(!state.probed, 'no eager Root getter'); if (override && state.setup) check(state.reads === 1, 'actual Root getter once');
        const observations = state.observations.slice(), driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const sentinel = Symbol('initialization failure'), order = [], scheduler = {}, second = {}, systems = [];
        // Observe Root initialization through its actual property lookup while
        // the test-only constructor above keeps the live renderer intact.
        const init = Object.getOwnPropertyDescriptor(cc.Root.prototype, 'initialize'), captured = [];
        let root;
        Object.defineProperty(cc.Root.prototype, 'initialize', { configurable: true, get() {
            order.push('initialize-get'); root = this;
            return function (info) { check(this === root && arguments.length === 1 && Object.getPrototypeOf(info) === Object.prototype && !Object.keys(info).length, 'Root receiver/fresh info'); captured.push(info); order.push('initialize'); return false; };
        } });
        const receiver = {
            set _totalFrames(value) { check(value === 0, 'reset frame number'); order.push('frames'); },
            set _paused(value) { check(value === false, 'reset paused'); order.push('paused'); },
            get registerSystem() { order.push('register-get'); return function (name, value, priority) { check(this === receiver && arguments.length === 3 && name === cc.Scheduler.ID && value === scheduler && priority === 200, 'scheduler registration'); order.push('register'); }; },
            get _scheduler() { order.push('scheduler'); return scheduler; },
            set _root(value) { root = value; order.push('root-set'); }, get _root() { order.push('root-get'); return root; },
            get setupRenderPipelineBuilder() { order.push('setup-get'); return function () { check(this === receiver && arguments.length === 0, 'setup receiver/arity'); order.push('setup'); }; },
            get _systems() { order.push('systems'); return systems; },
            get emit() { order.push('emit-get'); return function (event) { check(this === receiver && arguments.length === 1 && event === E.INIT, 'INIT event receiver/arity'); order.push('emit'); return sentinel; }; },
        };
        systems.push({ get init() { order.push('first-get'); return function () { check(this === systems[0] && arguments.length === 0, 'system init receiver/arity'); order.push('first'); systems.push(second); }; } });
        Object.defineProperty(second, 'init', { get() { order.push('second-get'); return function () { check(this === second, 'appended system receiver'); order.push('second'); }; } });
        state.borrowedRoot = true; state.borrowedConstructions = 0;
        try {
            check(call('borrowedInit', () => proto.init.call(receiver)) === undefined, 'init ignores method results');
            equal(order.splice(0), ['frames', 'paused', 'register-get', 'scheduler', 'register', 'root-set', 'root-get', 'initialize-get', 'initialize', 'setup-get', 'setup', 'systems', 'systems', 'first-get', 'first', 'systems', 'systems', 'second-get', 'second', 'systems', 'emit-get', 'emit'], 'init evaluation order/live append');
            systems.length = 0; call('emptyInit', () => proto.init.call(receiver)); check(captured.length === 2 && captured[0] !== captured[1], 'fresh rootInfo per invocation'); order.length = 0;
            const partial = { _totalFrames: 99, _paused: true, get registerSystem() { throw sentinel; } };
            const failed = attempt('initPartialFailure', () => proto.init.call(partial));
            check(failed.threw && failed.error === sentinel && partial._totalFrames === 0 && partial._paused === false, 'raw exception and preceding mutations');
            systems.push({ init() { order.push('failed-system'); throw sentinel; } }, { init() { throw Error('unreachable system'); } });
            const broken = attempt('initSystemFailure', () => proto.init.call(receiver)); check(broken.threw && broken.error === sentinel && root, 'system error identity/root retained');
            check(!order.includes('emit'), 'no INIT after system failure'); order.length = 0;
            check(state.borrowedConstructions === 3, 'Root allocated once per completed registration');
        } finally { state.borrowedRoot = false; Object.defineProperty(cc.Root.prototype, 'initialize', init); }
        const originalName = cc.macro.CUSTOM_PIPELINE_NAME, rendering = Object.getOwnPropertyDescriptor(globalThis.cc, 'rendering');
        const callback = function () {}, firstRendering = { forceResizeAllWindows: callback }, lastRendering = {}, names = [], rootView = { get usesCustomPipeline() { names.push('uses'); return true; } };
        let renderingReads = 0;
        const pipelineReceiver = { get _root() { names.push('root'); return rootView; }, get on() { names.push('on'); return function (event, fn, target) { check(this === pipelineReceiver && arguments.length === 3 && event === E.BEFORE_SCENE_LAUNCH && fn === callback && target === lastRendering, 'pipeline listener contract'); names.push('registered'); return sentinel; }; } };
        try {
            cc.macro.CUSTOM_PIPELINE_NAME = '';
            check(call('pipelineEmpty', () => proto.setupRenderPipelineBuilder.call(pipelineReceiver)) === undefined, 'empty pipeline result'); equal(names, [], 'empty pipeline short circuit');
            cc.macro.CUSTOM_PIPELINE_NAME = 'fixture';
            Object.defineProperty(globalThis.cc, 'rendering', { configurable: true, get() { names.push('rendering'); return ++renderingReads === 3 ? lastRendering : firstRendering; } });
            check(call('pipelineListener', () => proto.setupRenderPipelineBuilder.call(pipelineReceiver)) === undefined, 'listener return ignored');
            equal(names.splice(0), ['rendering', 'root', 'root', 'uses', 'on', 'rendering', 'rendering', 'registered'], 'pipeline evaluation order');
            Object.defineProperty(globalThis.cc, 'rendering', { configurable: true, value: null }); call('pipelineUnavailable', () => proto.setupRenderPipelineBuilder.call(pipelineReceiver)); equal(names, [], 'no rendering short circuit');
            Object.defineProperty(globalThis.cc, 'rendering', { configurable: true, value: firstRendering }); call('pipelineNoRoot', () => proto.setupRenderPipelineBuilder.call({ _root: null }));
            const failed = attempt('pipelineGetterFailure', () => proto.setupRenderPipelineBuilder.call({ get _root() { throw sentinel; } })); check(failed.threw && failed.error === sentinel, 'raw pipeline exception');
        } finally { cc.macro.CUSTOM_PIPELINE_NAME = originalName; if (rendering) Object.defineProperty(globalThis.cc, 'rendering', rendering); else delete globalThis.cc.rendering; }
        driver.action = driver.result = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const marker = jsb.fileUtils.getWritablePath() + 'director-initialization-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        const result = { mode, override, cases, observations, getterCalls: state.reads, actualStartupObserved: state.observations.length === 1 };
        jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('DIRECTOR_INITIALIZATION ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
