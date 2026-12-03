function installNodeShellErrorsFixture(cc, mode, legacyHost, retryCleanup = false) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Node shell errors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_SHELL_ERRORS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], reports = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'node-shell-errors-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const checkFailedCleanup = node => {
            check(cc.isValid(node) === retryCleanup, 'object validity after failed field cleanup');
            if (retryCleanup) {
                delete node.destruct;
                node._destroyImmediate();
                check(!cc.isValid(node), 'successful retry commits destruction');
            }
        };
        const runtime = globalThis.cc, reporter = Object.getOwnPropertyDescriptor(runtime, '_throw');
        const restore = () => Object.defineProperty(runtime, '_throw', reporter);
        Object.defineProperty(runtime, '_throw', { configurable: true, writable: true, value(error) { reports.push(error); } });
        const readonly = (array, kind) => {
            if (kind === 'frozen') Object.freeze(array);
            else if (kind === 'nonextensible') Object.preventExtensions(array);
            else Object.defineProperty(array, 'length', { writable: false });
        };
        try {
            for (const kind of ['frozen', 'nonextensible', 'length']) {
                const parent = new cc.Node(kind), child = new cc.Node('child'), array = parent.children;
                readonly(array, kind);
                const failed = attempt('public-add-' + kind, () => parent.addChild(child));
                check(failed.threw && failed.error instanceof TypeError && reports.length === 0, 'public hierarchy error boundary: ' + kind);
                check(child.parent === parent && parent.getChildByName('child') === child && array.length === 0, 'public mutation precedes view publication');
                const retained = [], next = new cc.Node('repair'); parent._children = retained;
                call('public-repair-' + kind, () => parent.addChild(next));
                check(parent.children === retained && retained[0] === child && retained[1] === next && array.length === 0, 'replacement view repairs current hierarchy');
                results.push({ kind, error:failed.error.name, message:failed.error.message, children:retained.length, originalLength:array.length });
                parent._destroyImmediate();
            }
            const parentReference = new cc.Node('readonly-parent-reference'), referenced = new cc.Node('referenced-child');
            Object.defineProperty(referenced, '_parentRef', { value:null, configurable:false, writable:false });
            const referenceFailure = attempt('public-parent-reference-error', () => parentReference.addChild(referenced));
            check(referenceFailure.threw && referenceFailure.error instanceof TypeError && reports.length === 0 && referenced.getParent() === parentReference, 'parent reference publication error');
            parentReference._destroyImmediate(); reports.length = 0;
            if (!legacyHost) {
                for (const kind of ['frozen', 'nonextensible', 'length']) {
                    const parent = new cc.Node('native-' + kind), child = new cc.Node('child'), array = parent.children;
                    readonly(array, kind);
                    const size = call('native-add-' + kind, () => nativeNodeShellProbe('add', parent, child));
                    check(size === 1 && reports.length === 1 && reports[0] instanceof TypeError && child.parent === parent && array.length === 0, 'native origin reports one error');
                    results.push({ nativeKind:kind, report:reports.pop().message, children:size }); parent._destroyImmediate();
                }
                const parentReference = new cc.Node('native-parent-reference'), referenced = new cc.Node('referenced-child');
                Object.defineProperty(referenced, '_parentRef', { value:null, configurable:false, writable:false });
                check(call('native-parent-reference-error', () => nativeNodeShellProbe('add', parentReference, referenced)) === 1 && reports.length === 1 && reports[0] instanceof TypeError && referenced.getParent() === parentReference, 'native reference publication reports once');
                reports.length = 0; parentReference._destroyImmediate(); reports.length = 0;
                const parent = new cc.Node('reporter-reentry'), child = new cc.Node('child'), nested = new cc.Node('nested'), nestedChild = new cc.Node('nested-child');
                Object.freeze(parent.children); Object.freeze(nested.children);
                Object.defineProperty(runtime, '_throw', { configurable:true, value(error) {
                    trace.push('report'); reports.push(error);
                    try { nested.addChild(nestedChild); } catch (nestedError) { check(nestedError instanceof TypeError, 'nested public TypeError'); trace.push('caught'); }
                    trace.push('returned');
                } });
                call('native-report-reentry', () => nativeNodeShellProbe('add', parent, child));
                check(reports.length === 1 && trace.join() === 'report,caught,returned', 'nested scope does not report twice'); reports.length = 0;
                results.push(trace.splice(0)); parent._destroyImmediate(); nested._destroyImmediate();
                for (const value of [Symbol('reporter'), 2n ** 130n, null, undefined, false, 0]) {
                    const p = new cc.Node('throwing-reporter'), c = new cc.Node('child'); Object.freeze(p.children);
                    Object.defineProperty(runtime, '_throw', { configurable:true, value() { throw value; } });
                    const failed = attempt('native-reporter-throws-' + typeof value + '-' + String(value), () => nativeNodeShellProbe('add', p, c));
                    check(failed.threw && Object.is(failed.error, value), 'native reporter raw exception');
                    results.push({ reporterError:typeof value, equal:Object.is(failed.error,value) });
                    Object.defineProperty(runtime, '_throw', { configurable:true, value(error) { reports.push(error); } }); p._destroyImmediate();
                }
                const p = new cc.Node('reporter-getter'), c = new cc.Node('child'); Object.freeze(p.children);
                const raw = Symbol('reporter getter'); Object.defineProperty(runtime, '_throw', { configurable:true, get() { throw raw; } });
                check(attempt('native-reporter-getter-error', () => nativeNodeShellProbe('add', p, c)).error === raw, 'reporter getter raw exception');
                Object.defineProperty(runtime, '_throw', { configurable:true, value:17 });
                const p2 = new cc.Node('invalid-reporter'), c2 = new cc.Node('child'); Object.freeze(p2.children);
                const invalid = attempt('native-reporter-not-callable', () => nativeNodeShellProbe('add', p2, c2));
                check(invalid.error instanceof TypeError, 'invalid native reporter'); results.push({ invalidReporter:invalid.error.message });
                Object.defineProperty(runtime, '_throw', { configurable:true, value(error) { reports.push(error); } }); p._destroyImmediate(); p2._destroyImmediate();
                const cleanup = new cc.Node('cleanup-reporter-error'), cleanupError = Symbol('cleanup original'), reporterError = Symbol('cleanup reporter');
                Object.defineProperty(cleanup, 'destruct', { configurable:true, get() { throw cleanupError; } });
                Object.defineProperty(runtime, '_throw', { configurable:true, value(error) { check(error === cleanupError, 'reporter sees cleanup raw error'); throw reporterError; } });
                const cleanupFailure = attempt('cleanup-reporter-error', () => cleanup._destroyImmediate());
                check(cleanupFailure.threw && cleanupFailure.error === reporterError, 'cleanup reporter error rethrown');
                Object.defineProperty(runtime, '_throw', { configurable:true, value(error) { reports.push(error); } });
                checkFailedCleanup(cleanup);
            }
            const primitiveResults = [];
            for (const value of [Symbol('cleanup'), 2n ** 130n, null, undefined, false, 0, {}]) {
                const node = new cc.Node('getter-cleanup');
                Object.defineProperty(node, 'destruct', { configurable:true, get() { trace.push('destruct'); throw value; } });
                call('cleanup-getter-' + typeof value + '-' + String(value), () => node._destroyImmediate());
                check(reports.length === 1, 'cleanup failure reported once');
                const same = Object.is(reports.pop(), value);
                if (!legacyHost) check(same, 'cleanup raw error identity: ' + typeof value);
                primitiveResults.push({ type:typeof value, equal:same });
                check(trace.splice(0).join() === 'destruct', 'cleanup getter read once');
                checkFailedCleanup(node);
            }
            if (native && retryCleanup) {
                const textKey = '\uD800', objectKey = '\uFFFD', token = Symbol('field-key');
                class FieldRules {}
                FieldRules.__ctors__ = true;
                FieldRules.__props__ = ['fromParent', 'missing', 'ignoredSymbol', '_id'];
                FieldRules.__attrs__ = Object.assign(Object.create({ fromParent: null }), { missing: undefined, ignoredSymbol: token, _id: '' });
                const make = () => {
                    const node = new cc.Node('field rules');
                    Object.defineProperty(node, 'constructor', { configurable: true, value: FieldRules });
                    node[textKey] = 'reset'; node[objectKey] = {}; node[token] = {};
                    node.missing = 1; node.ignoredSymbol = 2;
                    Object.defineProperty(node, 'readonly', { enumerable: true, value: 'keep' });
                    return node;
                };
                const first = make(), id = first.uuid;
                call('node-fields-compile', () => first._destroyImmediate());
                check(first[textKey] === '' && first[objectKey] === null && first[token] !== null && first.uuid === id &&
                    first.fromParent === null && first.missing === undefined && first.ignoredSymbol === 2 &&
                    first.readonly === 'keep' && first._components === null && !cc.isValid(first), 'default field rules and descriptors');
                const cached = make();
                cached.addedAfterCompile = {};
                call('node-fields-cached', () => cached._destroyImmediate());
                check(cached[textKey] === '' && cached[objectKey] === null && cached.addedAfterCompile !== null, 'cached plan belongs to the constructor');

                const raw = Symbol('field-read'), failing = make();
                class RetryFieldRules {}
                Object.defineProperty(failing, 'constructor', { configurable: true, value: RetryFieldRules });
                Object.defineProperty(failing, 'retryField', { configurable: true, enumerable: true, get() { throw raw; } });
                call('node-fields-compile-error', () => failing._destroyImmediate());
                check(reports.length === 1 && reports.pop() === raw && cc.isValid(failing), 'failed compile preserves value and validity');
                Object.defineProperty(failing, 'retryField', { configurable: true, enumerable: true, writable: true, value: 'retry' });
                call('node-fields-compile-retry', () => failing._destroyImmediate());
                check(failing.retryField === '' && !cc.isValid(failing), 'failed compile leaves no cached plan');

                class CustomFields {}
                const custom = make();
                Object.defineProperty(custom, 'constructor', { configurable: true, value: CustomFields });
                Object.defineProperty(CustomFields, '__destruct__', { get() {
                    trace.push('get');
                    return function (receiver) {
                        'use strict';
                        check(this === undefined && receiver === custom, 'custom cleanup receiver and argument');
                        trace.push('call');
                    };
                } });
                call('node-fields-custom', () => custom._destroyImmediate());
                check(trace.splice(0).join() === 'get,call' && custom[textKey] === 'reset', 'custom cleanup bypasses default plan');

                const proxy = make();
                class ProxyAttrs {}
                ProxyAttrs.__ctors__ = true; ProxyAttrs.__props__ = ['proxyField'];
                const original = Object.create({ proxyField: null });
                ProxyAttrs.__attrs__ = new Proxy(original, {
                    getPrototypeOf(target) { trace.push('prototype'); return Reflect.getPrototypeOf(target); },
                    getOwnPropertyDescriptor(target, key) { trace.push('descriptor:' + key); return Reflect.getOwnPropertyDescriptor(target, key); },
                    get(target, key, receiver) { trace.push('get:' + key); return Reflect.get(target, key, receiver); },
                });
                Object.defineProperty(proxy, 'constructor', { configurable: true, value: ProxyAttrs });
                proxy.proxyField = 9;
                call('node-fields-proxy-attrs', () => proxy._destroyImmediate());
                results.push({ proxyField: proxy.proxyField, proxyTrace: trace.splice(0) });

                const dispatch = new cc.Node('destruction dispatch');
                const destruct = dispatch.destruct, fields = dispatch._destruct;
                const input = dispatch._eventProcessor, destroyInput = input.destroy;
                const selected = { call(receiver) {
                    check(this === selected && receiver === dispatch, 'destruct override call receiver and argument');
                    trace.push('destruct-call');
                    destruct.call(receiver);
                } };
                Object.defineProperty(input, 'destroy', { configurable: true, get() {
                    trace.push('input-get');
                    return function () {
                        check(this === input, 'processor destroy receiver');
                        trace.push('input-call');
                        destroyInput.call(this);
                    };
                } });
                Object.defineProperty(dispatch, 'destruct', { configurable: true, get() {
                    trace.push('destruct-get'); return selected;
                } });
                Object.defineProperty(dispatch, '_destruct', { configurable: true, get() {
                    trace.push('fields-get');
                    return function () {
                        check(this === dispatch, 'field cleanup receiver');
                        trace.push('fields-call'); fields.call(this);
                    };
                } });
                call('node-cleanup-method-selection', () => dispatch._destroyImmediate());
                check(trace.join() === 'input-get,input-call,destruct-get,destruct-call,fields-get,fields-call' &&
                    !cc.isValid(dispatch) && reports.length === 0, 'selected cleanup methods run in phase order');
                trace.length = 0;

                const absent = new cc.Node('absent destruct');
                Object.defineProperty(absent, 'destruct', { configurable: true, value: undefined });
                call('node-cleanup-undefined-method', () => absent._destroyImmediate());
                check(!cc.isValid(absent) && reports.length === 0, 'undefined skips optional destruct');

                const invalidMethod = new cc.Node('invalid destruct');
                Object.defineProperty(invalidMethod, 'destruct', { configurable: true, value: token });
                call('node-cleanup-symbol-method', () => invalidMethod._destroyImmediate());
                check(cc.isValid(invalidMethod) && reports.length === 1 && reports.pop() instanceof TypeError,
                    'Symbol selects the invalid hook path and leaves the Node retryable');
                delete invalidMethod.destruct;
                call('node-cleanup-symbol-method-retry', () => invalidMethod._destroyImmediate());
                check(!cc.isValid(invalidMethod) && reports.length === 0, 'retry after invalid destructor');

                const inputFailure = new cc.Node('input cleanup failure');
                const failingInput = inputFailure._eventProcessor;
                Object.defineProperty(failingInput, 'destroy', { configurable: true, get() { throw raw; } });
                call('node-cleanup-input-lookup-error', () => inputFailure._destroyImmediate());
                check(cc.isValid(inputFailure) && reports.length === 1 && reports.pop() === raw, 'input lookup reports original value');
                delete failingInput.destroy;
                call('node-cleanup-input-lookup-retry', () => inputFailure._destroyImmediate());
                check(!cc.isValid(inputFailure) && reports.length === 0, 'retry after input lookup throws');

                const siblings = new cc.Node('siblings'), moved = new cc.Node('moved'), other = new cc.Node('other');
                siblings.addChild(moved); siblings.addChild(other);
                const orderInput = moved._eventProcessor;
                Object.defineProperty(orderInput, 'onUpdatingSiblingIndex', { configurable: true, get() {
                    trace.push('order-get');
                    return function () {
                        check(this === orderInput && siblings.children[1] === moved, 'published view and input receiver');
                        trace.push('order-call');
                    };
                } });
                call('node-sibling-method-selection', () => moved.setSiblingIndex(1));
                check(trace.join() === 'order-get,order-get,order-call' && reports.length === 0, 'input order reads the selected hook twice');
                trace.length = 0;
                delete orderInput.onUpdatingSiblingIndex;
                siblings._destroyImmediate();
            }
            const healthy = new cc.Node('healthy-after-failure'), healthyChild = new cc.Node('healthy-child');
            call('healthy-after-errors', () => healthy.addChild(healthyChild));
            check(healthy.children[0] === healthyChild && reports.length === 0, 'error context restored'); healthy._destroyImmediate();
            results.push({ primitiveResults });
        } finally { restore(); }
        driver.action = driver.result = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        console.log('NODE_SHELL_ERRORS ' + JSON.stringify({ native, restarted, legacyHost, observations, results }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
