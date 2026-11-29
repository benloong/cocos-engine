function installEventHandlerConstructorFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('EventHandler constructor'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('EVENT_HANDLER_CTOR_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const H = cc.EventHandler, native = mode === 'ON', observations = [], results = [], trace = [];
        const fields = ['target', 'component', '_componentId', 'handler', 'customEventData'];
        const marker = jsb.fileUtils.getWritablePath() + 'event-handler-ctor-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        check(H === cc.Component.EventHandler && H === cc.cclegacy.Component.EventHandler, 'public EventHandler identity');
        check(cc.js.getClassById('cc.ClickEvent') === H && cc.js.getClassByName('cc.ClickEvent') === H, 'EventHandler registry identity');
        check(H.name === 'EventHandler' && H.length === 0 && H.prototype.constructor === H, 'constructor metadata');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const snapshot = value => ({ keys: Object.keys(value), values: fields.map(field => value[field]),
            descriptors: fields.map(field => { const entry = Object.getOwnPropertyDescriptor(value, field); return entry && [entry.writable, entry.enumerable, entry.configurable]; }) });
        const first = call('default', () => new H()); results.push(snapshot(first));
        equal(results[0].keys, fields, 'field order'); equal(results[0].values, [null, '', '', '', ''], 'field defaults');
        const unused = { [Symbol.toPrimitive]() { throw Error('constructor converted an unused argument'); } };
        results.push(snapshot(call('extra-arguments', () => new H(unused, 1, 2))));
        check(attempt('without-new', () => H()).error instanceof TypeError, 'class invocation');
        class Derived extends H { constructor() { super(); this.extra = 17; } }
        const derived = call('derived', () => new Derived());
        check(derived instanceof H && derived instanceof Derived && derived.constructor === Derived && derived.extra === 17, 'derived newTarget'); results.push(snapshot(derived));
        class Setters extends H {}
        for (const field of fields) Object.defineProperty(Setters.prototype, field, { configurable: true, set(value) {
            trace.push([field, value]); Object.defineProperty(this, field, { configurable: true, writable: true, enumerable: true, value });
        } });
        results.push(snapshot(call('inherited-setters', () => new Setters()))); equal(trace.map(item => item[0]), fields, 'setter order');
        const parent = Object.getPrototypeOf(H); let parentCalls = 0;
        function Temporary() { parentCalls++; }
        Object.setPrototypeOf(H, Temporary);
        try { results.push(snapshot(call('temporary-parent', () => new H()))); }
        finally { Object.setPrototypeOf(H, parent); }
        check(parentCalls === 0, 'base class unexpectedly called a super constructor');
        function Target() {}
        Target.prototype = Object.create(H.prototype);
        const newTarget = new Proxy(Target, { get(owner, key, receiver) { if (key === 'prototype') trace.push(['newTarget.prototype']); return Reflect.get(owner, key, receiver); } });
        const reflected = call('reflect-new-target', () => Reflect.construct(H, [], newTarget));
        check(Object.getPrototypeOf(reflected) === Target.prototype && reflected instanceof H, 'reflect prototype'); results.push(snapshot(reflected));
        function PrimitiveTarget() {} PrimitiveTarget.prototype = null;
        const plain = call('primitive-prototype', () => Reflect.construct(H, [], PrimitiveTarget));
        check(Object.getPrototypeOf(plain) === Object.prototype, 'prototype fallback'); results.push(snapshot(plain));
        const failure = Symbol('constructor field failure');
        class Throwing extends H {}
        Object.defineProperty(Throwing.prototype, '_componentId', { configurable: true, set() { throw failure; } });
        check(attempt('setter-throw', () => new Throwing()).error === failure, 'raw setter exception');
        let partial;
        function ReadonlyTarget() {}
        ReadonlyTarget.prototype = Object.create(H.prototype, {
            target: { configurable: true, set(value) { partial = this; Object.defineProperty(this, 'target', { value, writable: true, enumerable: true, configurable: true }); } },
            handler: { configurable: true, value: 'locked', writable: false },
        });
        check(attempt('readonly-field', () => Reflect.construct(H, [], ReadonlyTarget)).error instanceof TypeError, 'strict field assignment');
        results.push({ partial: Object.keys(partial), values: fields.slice(0, 4).map(field => partial[field]) });
        const hasInstance = Object.getOwnPropertyDescriptor(H, Symbol.hasInstance);
        Object.defineProperty(H, Symbol.hasInstance, { configurable: true, value(value) { trace.push(['hasInstance', this === H]); return Function.prototype[Symbol.hasInstance].call(this, value); } });
        try {
            const value = new H(); value.emit = args => trace.push(['emit', args]);
            call('static-instanceof', () => H.emitEvents([value], 'payload'));
        } finally { if (hasInstance) Object.defineProperty(H, Symbol.hasInstance, hasInstance); else delete H[Symbol.hasInstance]; }
        check(trace.some(item => item[0] === 'hasInstance' && item[1] === true), 'static lexical handler identity');
        // Serialization remains a thin-shell responsibility and is checked
        // outside the constructor execution intervals.
        const restored = cc.deserialize({ __type__: 'cc.ClickEvent', component: 'Receiver', handler: 'receive', customEventData: 'data' });
        check(restored instanceof H && restored.constructor === H && restored.component === 'Receiver' && restored.handler === 'receive' && restored.customEventData === 'data', 'deserialized type and fields');
        const cloned = call('instantiate', () => cc.instantiate(restored));
        check(cloned instanceof H && cloned !== restored && cloned.constructor === H && cloned.customEventData === 'data', 'cloned type');
        results.push({ trace, restored: snapshot(restored), cloned: snapshot(cloned), props: H.__props__, classId: cc.js.getClassId(H) });
        driver.action = null; driver.result = null;
        const weak = (() => { const value = new H(); return new WeakRef(value); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => requestAnimationFrame(resolve)); jsb.garbageCollect(); }
        check(!weak.deref(), 'constructor metadata rooted an instance');
        director.resume();
        console.log('EVENT_HANDLER_CTOR ' + JSON.stringify({ native, restarted, observations, results, collected: true }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
