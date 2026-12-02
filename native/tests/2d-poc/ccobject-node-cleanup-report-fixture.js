ccObjectLifecycleCaseNames = () => ['node-returning-cleanup-reporter', 'node-throwing-cleanup-reporter'];
runCCObjectLifecycleCase = function (cc, name) {
    const node = new cc.Node('cleanup reporter');
    const runtime = globalThis.cc;
    const originalReporter = Object.getOwnPropertyDescriptor(runtime, '_throw');
    const original = Symbol('field cleanup'), replacement = Symbol('reporter');
    const trace = [], states = {};
    const identify = value => value === original ? 'original' : value === replacement ? 'reporter' : String(value);
    cc.director.pause();
    Object.defineProperty(node, 'destruct', { configurable: true, get() { trace.push('lookup'); throw original; } });
    Object.defineProperty(runtime, '_throw', { configurable: true, value(error) {
        trace.push(['report', identify(error)]);
        if (name === 'node-throwing-cleanup-reporter') throw replacement;
    } });
    try {
        const driver = { invoke() {
            try { node._destroyImmediate(); trace.push('returned'); }
            catch (error) { trace.push(['threw', identify(error)]); }
        } };
        for (const phase of ['first', 'retry']) {
            if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('Native callback unavailable');
            states[phase] = { valid: cc.isValid(node), flags: node._objFlags };
            delete node.destruct;
        }
    } finally {
        Object.defineProperty(runtime, '_throw', originalReporter);
    }
    return { case: name, status: 'observed', trace, states };
};
