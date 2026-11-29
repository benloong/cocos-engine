function installControlEventResolverFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Control event resolver'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CONTROL_RESOLVER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const H = cc.Component.EventHandler, legacy = cc.cclegacy, native = mode === 'ON', observations = [], results = [];
        const marker = jsb.fileUtils.getWritablePath() + 'control-resolver-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause(); const host = new cc.Node('receiver'); director.getScene().addChild(host);
        let trace = [];
        class Receiver extends cc.Component { receive(...args) { trace.push(['receive', args]); } }
        cc._decorator.ccclass('ControlResolverReceiver')(Receiver);
        const receiver = host.addComponent(Receiver), id = cc.js.getClassId(Receiver);
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result;
        };
        const call = (name, action) => { const outcome = attempt(name, action); if (outcome.threw) throw outcome.error; return outcome.value; };
        const make = () => Object.assign(new H(), { target: host, component: 'ControlResolverReceiver', handler: 'receive', customEventData: 'payload' });
        const save = (name, event) => results.push({ name, trace: trace.slice(), id: event?._componentId, component: event?.component });
        let event = make(); call('default', () => event.emit([1, 2])); save('default', event);
        equal(trace, [['receive', [1, 2, 'payload']]], 'default emit');
        trace = []; event = make();
        event._genCompIdIfNeeded = function () { trace.push(['generate', this === event]); this._componentId = id; };
        call('generate-override', () => event.emit([3])); save('generate-override', event);
        check(trace[0][0] === 'generate', 'generator override bypassed');
        trace = []; event = make();
        event._compName2Id = function (name) { trace.push(['name2id', name, this === event]); return id; };
        call('name-id-override', () => event.emit([4])); save('name-id-override', event);
        check(trace[0][0] === 'name2id', 'converter override bypassed');
        trace = []; event = make();
        Object.defineProperty(event, '_componentName', { configurable: true, set(value) { trace.push(['name-set', value]); this._componentId = id; } });
        call('name-setter', () => event.emit([5])); save('name-setter', event);
        check(trace[0][0] === 'name-set', 'name setter bypassed');
        const originalRegistry = Object.getOwnPropertyDescriptor(legacy, 'js'), originalValid = Object.getOwnPropertyDescriptor(legacy, 'isValid');
        const registry = legacy.js;
        try {
            trace = []; event = make();
            Object.defineProperty(legacy, 'isValid', { configurable: true, get() { trace.push(['valid-get']); return function (value) { trace.push(['valid', value === host ? 'target' : 'component', this === legacy]); return originalValid.value(value); }; } });
            call('validity-override', () => event.emit([6])); save('validity-override', event);
            trace = []; event = make();
            Object.defineProperty(legacy, 'isValid', { configurable: true, value() { trace.push(['invalid']); return false; } });
            call('validity-short-circuit', () => event.emit([7])); save('validity-short-circuit', event); equal(trace, [['invalid']], 'validity short circuit');
        } finally { Object.defineProperty(legacy, 'isValid', originalValid); }
        try {
            trace = []; event = make();
            const replacement = Object.create(registry);
            for (const name of ['getClassByName', 'getClassId', 'getClassById', 'getClassName'])
                Object.defineProperty(replacement, name, { configurable: true, get() { trace.push(['registry-method', name]); return function (value) { trace.push(['registry-call', name, this === replacement]); return registry[name](value); }; } });
            Object.defineProperty(legacy, 'js', { configurable: true, get() { trace.push(['registry-get']); return replacement; } });
            call('registry-override', () => event.emit([8])); save('registry-override', event);
            trace = []; event = make(); event._componentId = id;
            Object.defineProperty(event, '_componentId', { configurable: true, get() { trace.push(['id-get']); return id; } });
            call('registry-before-id', () => event.emit([9])); save('registry-before-id', event);
            trace = []; event = make(); event._componentId = id;
            check(call('name-getter', () => event._componentName) === 'ControlResolverReceiver', 'resolved name'); save('name-getter', event);
        } finally { Object.defineProperty(legacy, 'js', originalRegistry); }
        trace = []; event = make(); let dataReads = 0;
        Object.defineProperty(event, 'customEventData', { configurable: true, get() { trace.push(['custom', ++dataReads]); return dataReads < 3 ? 'test' : 'third'; } });
        const params = [10]; params.slice = function () { trace.push(['slice', this === params]); const copy = [10]; copy.push = function (value) { trace.push(['push', value]); Array.prototype.push.call(this, value); }; return copy; };
        call('custom-data-getters', () => event.emit(params)); save('custom-data-getters', event); check(dataReads === 3, 'custom data getter count');
        trace = []; event = make();
        const originalReceive = Object.getOwnPropertyDescriptor(receiver, 'receive');
        const callback = function (...args) { trace.push(['original-handler', args]); };
        Object.defineProperty(callback, 'apply', { configurable: true, get() { trace.push(['apply-get']); return function (owner, args) { trace.push(['apply', this === callback, owner === receiver]); Reflect.apply(callback, owner, args); }; } });
        Object.defineProperty(receiver, 'receive', { configurable: true, get() { trace.push(['handler-get']); return callback; } });
        try { call('handler-apply', () => event.emit([11])); save('handler-apply', event); }
        finally { if (originalReceive) Object.defineProperty(receiver, 'receive', originalReceive); else delete receiver.receive; }
        const failure = Symbol('resolver failure');
        trace = []; event = make(); event._compName2Id = function () { trace.push(['throw-converter']); throw failure; };
        check(attempt('converter-throw', () => event.emit([12])).error === failure, 'converter raw exception'); save('converter-throw', event);
        try {
            trace = []; event = make();
            Object.defineProperty(legacy, 'js', { configurable: true, get() { trace.push(['throw-registry']); throw failure; } });
            check(attempt('registry-throw', () => event.emit([13])).error === failure, 'registry raw exception'); save('registry-throw', event);
        } finally { Object.defineProperty(legacy, 'js', originalRegistry); }
        trace = []; event = make(); event.target = null;
        event._genCompIdIfNeeded = () => { throw Error('invalid target generated id'); };
        call('invalid-target', () => event.emit([14])); save('invalid-target', event);
        trace = []; event = make();
        const second = make(), events = [event, second];
        event.emit = function (args) { trace.push(['first-list', args]); events.push(make()); events[1] = null; };
        call('static-live-list', () => H.emitEvents(events, 15)); save('static-live-list', event); equal(trace, [['first-list', [15]]], 'captured list length');
        trace = []; event = make(); event._compId2Name = function (value) { trace.push(['id2name', value, this === event]); return 'custom-name'; }; event._componentId = id;
        check(call('id-name-override', () => event._componentName) === 'custom-name', 'id to name override'); save('id-name-override', event);
        trace = []; event = make();
        call('direct-name-set', () => { event._componentName = 'ControlResolverReceiver'; }); save('direct-name-set', event); check(event._componentId === id, 'direct setter');
        trace = []; event = make();
        check(call('default-name-get', () => event._componentName) === 'ControlResolverReceiver', 'default name getter'); save('default-name-get', event);
        try {
            trace = []; event = make(); event._componentId = id;
            const replacement = Object.create(registry);
            replacement.getClassById = function () { trace.push(['instance-class']); return receiver; };
            Object.defineProperty(legacy, 'js', { configurable: true, value: replacement });
            check(call('name-from-instance', () => event._componentName) === 'ControlResolverReceiver', 'instance class name'); save('name-from-instance', event);
        } finally { Object.defineProperty(legacy, 'js', originalRegistry); }
        // Actual Native control dispatch must use the same overridden generator.
        try {
            trace = []; event = make(); event._componentId = id;
            let reads = 0;
            const chain = { get constructor() { trace.push(['constructor', ++reads]); return reads < 3 ? chain : Receiver; } };
            const replacement = Object.create(registry); replacement.getClassById = () => chain;
            Object.defineProperty(legacy, 'js', { configurable: true, value: replacement });
            check(call('name-constructor-chain', () => event._componentName) === 'ControlResolverReceiver', 'constructor getter chain');
            check(reads === 4, 'constructor getter reads'); save('name-constructor-chain', event);
            trace = []; event = make();
            function LookupType() {}
            Object.defineProperty(LookupType.prototype, '__cid__', { configurable: true, get() { trace.push(['class-id']); return 'test-id'; } });
            const callable = new Proxy(LookupType, { get(owner, key, receiver) { if (key === 'prototype') trace.push(['prototype']); return Reflect.get(owner, key, receiver); } });
            replacement.getClassByName = () => callable;
            check(call('id-callable-proxy', () => event._compName2Id('test')) === 'test-id', 'callable proxy class id'); save('id-callable-proxy', event);
        } finally { Object.defineProperty(legacy, 'js', originalRegistry); }
        // Exercise the same resolver through the actual Button callback path.
        trace = []; const button = host.addComponent(cc.Button); button.transition = cc.Button.Transition.NONE;
        event = make(); event.customEventData = 'control'; event._genCompIdIfNeeded = function () { trace.push(['control-generate']); this._componentId = id; };
        button.clickEvents.push(event);
        call('button-press', () => host.dispatchEvent(new cc.Event('touch-start', true)));
        call('button-release', () => host.dispatchEvent(new cc.Event('touch-end', true)));
        check(trace[0]?.[0] === 'control-generate', 'actual Button resolver override');
        check(trace[1]?.[0] === 'receive' && trace[1][1][1] === 'control', 'actual Button handler');
        results.push({ name: 'actual-control', trace: trace.map(item => item[0]) });
        host._destroyImmediate(); director.resume();
        console.log('CONTROL_RESOLVER ' + JSON.stringify({ native, restarted, observations, results }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
