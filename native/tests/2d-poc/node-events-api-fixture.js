function installNodeEventsAPIObserver(override) {
    const setup = jsb.Node._installNativeShell;
    const state = globalThis.__nodeEventsAPIState = { early: 0, late: 0, reads: 0, probed: false };
    if (![2, 3, 4, 5].includes(setup?.length)) return;
    const wrapped = function (...args) {
        if (args.length === 2 && args[1].prototype) ++state.early;
        if (args.length === 2 && args[1].mask) {
            ++state.late;
            if (override) {
                Object.defineProperty(jsb.Node.prototype, '_eventMask', {
                    configurable: true, enumerable: true,
                    get() { ++state.reads; return this._sharedUint32Arr[0]; },
                    set(value) { ++state.reads; this._sharedUint32Arr[0] = value; },
                });
            }
        }
        const reads = state.reads, answer = Reflect.apply(setup, this, args);
        state.probed ||= state.reads !== reads;
        return answer;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length });
    jsb.Node._installNativeShell = wrapped;
}
function installNodeEventsAPIFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native Node event APIs'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_EVENTS_API_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'node-events-api-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const state = globalThis.__nodeEventsAPIState, proto = cc.Node.prototype;
        const names = ['on', 'off', 'once', 'emit', 'dispatchEvent', 'hasEventListener', 'targetOff'];
        const functions = names.map(name => proto[name]), mask = Object.getOwnPropertyDescriptor(proto, '_eventMask');
        const signatures = [...functions, mask.get, mask.set].map(fn => Function.prototype.toString.call(fn).includes('[native code]'));
        check(signatures.every((value, i) => value === (native && !(override && i >= 7))), 'method signatures');
        check(state.early === (native ? 1 : 0) && state.late === (native ? 1 : 0) && !state.probed, 'metadata protocol');
        const lengths = [3, 3, 4, 6, 1, 3, 1];
        functions.forEach((fn, i) => check(fn.length === lengths[i] && fn.name === '', 'API shape'));
        check(mask.get.length === 0 && mask.set.length === 1 && mask.get.name === 'get' && mask.set.name === 'set', 'mask shape');
        check(!Object.hasOwn(jsb, 'NodeEventProcessor'), 'internal class export');
        const nodes = [], fresh = () => { const node = new cc.Node('Node API probe'); nodes.push(node); return node; };
        const node = fresh(), owner = {}, symbol = Symbol('value'), large = (1n << 237n) + 29n, sentinel = Symbol('error');
        // Establish the existing lazy views before the measured runtime operations.
        void node.eventProcessor; void node._eventMask;
        const trace = [], cases = {}, observations = [];
        const driver = { invoke() { try { this.result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, receiver, method, args = []) => {
            Object.assign(driver, { owner: receiver, method, args }); observations.push(name);
            check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result;
        };
        const call = (name, receiver, method, args = []) => { const result = attempt(name, receiver, method, args); if (result.threw) throw result.error; return result.value; };
        const invoke = (name, index, args = []) => call(name, node, functions[index], args);
        const callback = function (...values) { check(this === owner && values.length === 5, 'callback this/arity'); trace.push(values); };
        check(invoke('on', 0, ['data', callback, owner]) === undefined, 'on returns void');
        invoke('emit', 3, ['data', symbol, large, 3, 4, 5, 6]);
        check(trace.length === 1 && trace[0][0] === symbol && trace[0][1] === large && trace[0][4] === 5, 'raw event values');
        check(invoke('has', 5, ['data', callback, owner]) === true, 'query callback');
        invoke('off', 1, ['data', callback, owner]); check(!invoke('empty', 5, ['data']), 'empty query');
        invoke('once', 2, ['once', callback, owner]); invoke('onceEmit', 3, ['once', symbol]); invoke('onceEmpty', 3, ['once']); check(trace.length === 2, 'once');
        cases.events = true; trace.length = 0;
        const capture = event => { check(event.target === node && event.currentTarget === node, 'capture target'); trace.push('capture'); };
        const bubble = () => trace.push('bubble');
        invoke('captureOn', 0, ['phase', capture, owner, true]); invoke('bubbleOn', 0, ['phase', bubble, owner]);
        invoke('dispatch', 4, [new cc.Event('phase', true)]); cases.dispatch = trace.splice(0); check(cases.dispatch.join() === 'capture,bubble', 'phase order'); invoke('targetOff', 6, [owner]);
        const fail = () => { throw sentinel; }; invoke('errorOn', 0, ['error', fail]); check(attempt('errorEmit', node, functions[3], ['error']).error === sentinel, 'raw exception'); invoke('errorOff', 1, ['error', fail]);
        const eventTypes = ['transform-changed', 'parent-changed', 'mobility-changed', 'layer-changed', 'sibling-order-changed', 'light-probe-baking-changed'];
        for (const [i, type] of eventTypes.entries()) { invoke('signalOn:' + i, 0, [type, callback, owner]); check(node._registeredNodeEventTypeMask & (1 << i), 'registered signal'); }
        check(node._eventMask & 1, 'transform mask'); invoke('activeOnce', 2, ['active-changed', callback, owner]); check(node._eventMask & 2, 'active mask');
        invoke('maskTargetOff', 6, [owner]); check(!(node._eventMask & 3) && node._registeredNodeEventTypeMask === 63, 'mask clear and registered persistence');
        call('maskSet', node, mask.set, [0xffffffff]); check(call('maskGet', node, mask.get) === 0xffffffff, 'mask typed values'); call('maskReset', node, mask.set, [0]);
        cases.masks = true;
        const fake = { _eventMask: 3, _registeredNodeEventTypeMask: 0 };
        let selected = 0;
        Object.defineProperty(fake, '_eventProcessor', { get() { trace.push('processor:' + (++selected)); return {
            off(...args) { trace.push('off:' + args.length + ':' + args[3]); },
            hasEventListener(...args) { trace.push('has:' + args.length + ':' + args[0]); return false; },
        }; } });
        call('offOrder', fake, functions[1], ['transform-changed']); cases.offOrder = trace.splice(0);
        check(fake._eventMask === 2 && cases.offOrder.join() === 'processor:1,off:4:false,processor:2,has:1:transform-changed', 'off order');
        const forward = { _eventProcessor: {
            on(...args) { trace.push(['on', args.length, args[3]]); return symbol; }, once(...args) { trace.push(['once', args.length, args[3]]); return symbol; },
            emit(...args) { check(args.length === 6 && args[1] === symbol && args[2] === large && args[5] === 5, 'fixed emit args'); return symbol; },
            hasEventListener(...args) { check(args.length === 3, 'has args'); return symbol; },
            dispatchEvent(event) { check(event === symbol, 'dispatch raw'); return symbol; },
        } };
        check(call('forwardOn', forward, functions[0], ['custom', callback]) === undefined, 'on void');
        check(call('forwardOnce', forward, functions[2], ['custom', callback]) === undefined, 'once void');
        call('forwardEmit', forward, functions[3], ['custom', symbol, large, 3, 4, 5, 6]);
        check(call('forwardHas', forward, functions[5], ['custom']) === symbol, 'query raw result');
        check(call('forwardDispatch', forward, functions[4], [symbol]) === undefined, 'dispatch void');
        cases.forward = trace.splice(0); check(cases.forward[0][2] === false && cases.forward[1][2] === undefined, 'capture defaults');
        const throwing = { get _eventProcessor() { throw sentinel; } };
        check(attempt('processorError', throwing, functions[0], ['custom', callback]).error === sentinel, 'raw getter error');
        const numeric = { _eventMask: large, _eventProcessor: { off() {}, hasEventListener() { return false; } } };
        check(attempt('bigMask', numeric, functions[1], ['transform-changed']).error instanceof TypeError, 'BigInt numeric mask');
        const custom = { _eventMask: 0, _registeredNodeEventTypeMask: 0, _registerOnTransformChanged() { trace.push('register'); this._registeredNodeEventTypeMask = 64; }, _eventProcessor: { on() { trace.push('on'); } } };
        call('registerOverride', custom, functions[0], ['transform-changed', callback]);
        check(custom._registeredNodeEventTypeMask === 65 && custom._eventMask === 1, 'compound reread'); cases.register = trace.splice(0);
        const Base = class {
            constructor (value) { this.value = value; }
        };
        const Eventified = cc.Eventify(Base);
        const target = new Eventified(symbol);
        const eventifiedTrace = [];
        target.once('once', function (value) { check(this === owner, 'Eventify callback receiver'); eventifiedTrace.push(value); }, owner);
        target.emit('once', large);
        target.emit('once', 0);
        target.on('off', () => eventifiedTrace.push(false), owner);
        target.targetOff(owner);
        target.emit('off');
        check(target instanceof Base && target.value === symbol && eventifiedTrace.length === 1 &&
            eventifiedTrace[0] === large && !target.hasEventListener('off'), 'Eventify construction and listeners');
        class Overrides { on () { return symbol; } }
        check(new (cc.Eventify(Overrides))().on() === symbol, 'Eventify replaced an inherited method');
        cases.eventify = true;
        const asset = new cc.Asset();
        if (mode !== 'OFF') check(asset.emit === cc.EventTarget.prototype.emit, 'Asset lost its native event methods');
        asset.once('ready', value => eventifiedTrace.push(value));
        asset.emit('ready', symbol);
        asset.emit('ready', null);
        check(eventifiedTrace.length === 2 && eventifiedTrace[1] === symbol, 'Asset event mixin');
        cases.assetEvents = true;
        nodes.forEach(value => value._destroyImmediate());
        driver.owner = driver.method = driver.args = driver.result = null;
        let weakNode, weakCallback;
        (() => { const detached = new cc.Node('Node API cycle'), callback = () => detached; detached.on('cycle', callback); weakNode = new WeakRef(detached); weakCallback = new WeakRef(callback); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weakNode.deref() && !weakCallback.deref(); if (mode !== 'OFF') check(collected, 'detached cycle');
        check(!override || state.reads > 0, 'user mask accessor preserved');
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, cases, signatures, collected, observations, early: state.early, late: state.late, getterNotProbed: !state.probed }), marker + '.' + id + '.json');
        console.log('NODE_EVENTS_API ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
