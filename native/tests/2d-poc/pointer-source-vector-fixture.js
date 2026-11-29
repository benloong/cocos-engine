function observePointerSourceVector() {
    const install = jsb.Director?._installPointerSources;
    const state = globalThis.__pointerSourceVector = { install, types: [] };
    if (typeof install !== 'function') return;
    const wrapped = function (...args) {
        if (args[0]?.Vec2) state.types[args[1] ? 1 : 0] = args[0];
        return Reflect.apply(install, this, args);
    };
    Object.defineProperty(wrapped, 'length', { value: install.length }); jsb.Director._installPointerSources = wrapped;
}
function installPointerSourceVectorFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Pointer source vectors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('POINTER_SOURCE_VECTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], state = globalThis.__pointerSourceVector;
        const marker = jsb.fileUtils.getWritablePath() + 'pointer-source-vector-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('vector parent failure'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const ratio = jsb.device.getDevicePixelRatio() || 1, window = jsb.ISystemWindowManager.getInstance().getWindow(1), height = window.getViewSize().height;
        const sources = [[cc.input._mouseInput, { x: 5, y: 7, windowId: 1 }], [cc.input._touchInput, { clientX: 5, clientY: 7 }]];
        const location = index => sources[index][0]._ccprivate$_getLocation(sources[index][1], { height });
        const save = (name, point) => results.push({ name, xy: point ? [point.x, point.y] : null, trace: trace.splice(0) });
        for (let index = 0; index < sources.length; ++index) {
            const point = call('default-' + index, () => location(index));
            check(point instanceof cc.Vec2 && point.x === 5 * ratio && point.y === height - 7 * ratio, 'default source vector'); save('default', point);
        }
        const parent = Object.getPrototypeOf(cc.Vec2);
        function Parent() { trace.push(['parent', arguments.length, new.target === cc.Vec2]); this.tag = 23; }
        try {
            Object.setPrototypeOf(cc.Vec2, Parent);
            for (let index = 0; index < sources.length; ++index) {
                const point = call('parent-' + index, () => location(index)); check(point.tag === 23, 'custom parent returned object'); save('parent', point);
            }
            function Frozen() { return Object.freeze({}); }
            Object.setPrototypeOf(cc.Vec2, Frozen);
            for (let index = 0; index < sources.length; ++index) {
                const failure = attempt('frozen-' + index, () => location(index));
                check(failure.error instanceof TypeError, 'strict source vector writes: ' + JSON.stringify({ threw: failure.threw, error: String(failure.error), value: failure.value })); save('frozen');
            }
            function Failed() { throw raw; }
            Object.setPrototypeOf(cc.Vec2, Failed);
            for (let index = 0; index < sources.length; ++index) check(attempt('parent-error-' + index, () => location(index)).error === raw, 'raw parent exception');
        } finally { Object.setPrototypeOf(cc.Vec2, parent); }
        const descriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'getPrototypeOf');
        try {
            Object.defineProperty(Object.prototype, 'getPrototypeOf', { configurable: true, value() { throw raw; } });
            for (let index = 0; index < sources.length; ++index) {
                const point = call('inherited-proxy-trap-' + index, () => location(index)); save('inherited-trap', point);
            }
        } finally { if (descriptor) Object.defineProperty(Object.prototype, 'getPrototypeOf', descriptor); else delete Object.prototype.getPrototypeOf; }
        if (state.types.length) {
            for (let index = 0; index < sources.length; ++index) {
                const metadata = state.types[index], original = metadata.Vec2;
                try {
                    metadata.Vec2 = new Proxy(original, { construct(_target, args, newTarget) {
                        trace.push(['proxy-construct', args, newTarget === metadata.Vec2]); return { x: 91, y: 92 };
                    } });
                    Reflect.apply(state.install, jsb.Director, [metadata, !!index]);
                    const point = call('unknown-proxy-' + index, () => location(index));
                    check(point.x === 91 && point.y === 92, 'actual unknown construct trap'); save('unknown-proxy', point);
                } finally { metadata.Vec2 = original; Reflect.apply(state.install, jsb.Director, [metadata, !!index]); }
            }
        }
        for (let index = 0; index < sources.length; ++index) save('recovered', call('recovery-' + index, () => location(index)));
        driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, metadata: !!state.types.length, observations, results }), sampleFile);
        console.log('POINTER_SOURCE_VECTOR ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
