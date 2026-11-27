function installNativeNodeEvents(cc, expectedNative) {
    const { director, DirectorEvent: E, Node, Event } = cc;
    const native = typeof jsb.Node._onEvent === 'function';
    if (native !== expectedNative) throw Error('Wrong node event configuration');
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    const nextFrame = () => new Promise(resolve => director.once(E.END_FRAME, resolve));
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeNodeEvents'), unloaded, launched);
        run().catch(error => { console.error('NATIVE_NODE_EVENTS_FAILED ' + error.stack); cc.game.end(); });
        return true;
    };
    async function run() {
        const signals = new Node('native signals');
        const previousParent = new Node('parent signal payload');
        const signalTypes = [Node.EventType.PARENT_CHANGED, Node.EventType.MOBILITY_CHANGED,
            Node.EventType.CHILDREN_ORDER_CHANGED, Node.EventType.LIGHT_PROBE_BAKING_CHANGED];
        const signalTrace = [];
        const signalSample = () => {
            beginComponentPerf(true);
            dispatchNativeNodeSignals(signals, previousParent);
            return endComponentPerf().split(',').map(Number)[5];
        };
        const signalEmpty = signalSample();
        const recordSignal = type => function (value) {
            check(arguments.length === 5, 'native signal arity');
            if (type !== signalTypes[0]) check(value === undefined, 'zero-argument native signal payload');
            else check(value === previousParent || value === null, 'native parent identity/null payload');
            signalTrace.push(type === signalTypes[0] ? (value ? 'parent-object' : 'parent-null') : type);
        };
        const signalOwner = {};
        for (const type of signalTypes) signals.on(type, recordSignal(type), signalOwner);
        const signalSubscribed = signalSample();
        const signalOrder = ['parent-object', 'parent-null', ...signalTypes.slice(1)];
        check(signalTrace.join() === signalOrder.join(), 'native signal delivery order ' + signalTrace);
        signals.targetOff(signalOwner);
        const signalRemoved = signalSample();
        signalTrace.length = 0;
        for (const type of signalTypes) signals.once(type, recordSignal(type));
        const signalOnce = signalSample();
        check(signalTrace.join() === ['parent-object', ...signalTypes.slice(1)].join(), 'native signal once order');
        const signalComplete = signalSample();
        // Native invocation/identity functions remain visible as API entries;
        // the exact signalTrace assertions above verify callback delivery.
        // Native CallbacksInvoker.emit adds four counted native calls from
        // the existing JSB once-removal wrapper; it does not add callbacks.
        // Native pointer-service arrows now remove the .call and command bridge
        // entries for once cleanup; the four user deliveries remain unchanged.
        if (native) check(['0,5,0,4,0', '0,10,0,8,0', '0,10,0,12,0', '0,10,0,16,0'].includes([signalEmpty, signalSubscribed, signalRemoved, signalOnce, signalComplete].join()),
            'extra native signal bridge entry ' + [signalEmpty, signalSubscribed, signalRemoved, signalOnce, signalComplete]);
        const signalEntries = { empty: signalEmpty, subscribed: signalSubscribed, removed: signalRemoved, once: signalOnce, complete: signalComplete };
        signals._destroyImmediate(); previousParent._destroyImmediate();
        const scene = director.getScene();
        const root = new Node('root'), parent = new Node('parent'), child = new Node('target'), other = new Node('other');
        scene.addChild(root); root.addChild(parent); parent.addChild(child); scene.addChild(other);
        const trace = [];
        let emptyEntries = null;
        let invalidReceiverEntries = null;
        const owner = {};
        const type = 'native-node-event';
        const add = (node, capture, text, phase) => {
            function listener(event, targets) {
                check(this === owner && arguments.length === 5, 'listener receiver/arity');
                check(event instanceof Event && event.getType() === type, 'event thin shell');
                check(event.target === child && event.currentTarget === node && event.eventPhase === phase, 'target/currentTarget/phase');
                if (phase === 1) check(targets.length === 2 && targets[0] === parent && targets[1] === root, 'capturing path');
                trace.push(text);
            }
            node.on(type, listener, owner, capture);
            node.on(type, listener, owner, capture);
        };
        add(root, true, 'root-capture', 1); add(parent, true, 'parent-capture', 1);
        add(child, true, 'target-capture', 2); add(child, false, 'target-bubble', 2);
        add(parent, false, 'parent-bubble', 3); add(root, false, 'root-bubble', 3);
        jsb.garbageCollect();
        if (native) check(jsb.Node._hasEvent(child, type, 0, 0, false), 'native listener authority');
        const event = new Event(type, true);
        child.dispatchEvent(event);
        const propagation = ['root-capture', 'parent-capture', 'target-capture', 'target-bubble', 'parent-bubble', 'root-bubble'];
        check(trace.join() === propagation.join(), 'propagation order ' + trace);
        if (native) {
            trace.length = 0;
            check(dispatchNativeNodeEvent(child, type, true), 'native event origin');
            check(trace.join() === propagation.join(), 'native event propagation order ' + trace);
        }
        for (const node of [root, parent, child]) node.targetOff(owner);
        check(!root.hasEventListener(type) && !parent.hasEventListener(type) && !child.hasEventListener(type), 'targetOff both phases');
        if (native) {
            beginComponentPerf(true);
            check(dispatchNativeNodeEvent(child, type, true), 'native event without listeners');
            emptyEntries = endComponentPerf().split(',').map(Number)[5];
            check(emptyEntries === 0, 'unsubscribed native dispatch entered JS: ' + emptyEntries);
        }

        child.on(type, () => trace.push('emit'));
        root.on(type, () => { throw Error('emit propagated'); });
        trace.length = 0; child.emit(type, 7);
        check(trace.join() === 'emit', 'emit only targets bubbling listeners');
        child.off(type); root.off(type);
        root.on(type, e => { trace.push('stop'); e.propagationStopped = true; }, undefined, true);
        root.on(type, () => trace.push('same-node'), undefined, true);
        child.on(type, () => { throw Error('capture stop ignored'); });
        trace.length = 0; child.dispatchEvent(new Event(type, true));
        check(trace.join() === 'stop,same-node', 'stop between propagation targets');
        root.off(type, undefined, undefined, true); child.off(type);
        child.on(type, e => { trace.push('immediate'); e.propagationStopped = e.propagationImmediateStopped = true; }, undefined, true);
        child.on(type, () => trace.push('same-capture-list'), undefined, true);
        child.on(type, () => { throw Error('target bubbling after immediate stop'); });
        trace.length = 0; child.dispatchEvent(new Event(type, true));
        check(trace.join() === 'immediate,same-capture-list', 'existing immediate-stop boundary');
        child.off(type, undefined, undefined, true); child.off(type);

        root.on(type, () => { trace.push('move'); child.parent = other; }, undefined, true);
        parent.on(type, () => trace.push('capture-snapshot'), undefined, true);
        other.on(type, () => trace.push('new-parent'));
        trace.length = 0; child.dispatchEvent(new Event(type, true));
        check(trace.join() === 'move,capture-snapshot,new-parent', 'reparented bubbling path ' + trace);
        root.off(type, undefined, undefined, true); parent.off(type, undefined, undefined, true); other.off(type);
        child.once(type, () => { trace.push('once'); child.emit(type); });
        child.on(type, () => trace.push('regular'));
        trace.length = 0; child.emit(type);
        check(trace.join() === 'once,regular,regular', 'once before reentrant emit');
        child.off(type);
        const failure = Error('Node listener exception');
        const throwing = e => { e.type = 'after-error'; e.bubbles = false; throw failure; };
        child.on(type, throwing);
        let caught;
        const failedEvent = new Event(type, true);
        try { child.dispatchEvent(failedEvent); } catch (error) { caught = error; }
        child.off(type);
        check(caught === failure && failedEvent.type === 'after-error' && !failedEvent.bubbles, 'node listener exception identity and state');
        const mutable = [];
        child.on('change-bubbles', e => { mutable.push('target'); e.bubbles = false; });
        other.on('change-bubbles', () => { throw Error('bubbles mutation ignored'); });
        child.dispatchEvent(new Event('change-bubbles', true));
        check(mutable.join() === 'target', 'mutable bubbles flag');
        child.off('change-bubbles'); other.off('change-bubbles');
        other.on('change-type', e => { e.type = 'changed-type'; }, undefined, true);
        child.on('changed-type', () => mutable.push('changed-target'));
        other.on('changed-type', () => mutable.push('changed-bubble'));
        child.dispatchEvent(new Event('change-type', true));
        check(mutable.join() === 'target,changed-target,changed-bubble', 'mutable event type');
        other.off('change-type', undefined, undefined, true); child.off('changed-type'); other.off('changed-type');

        const doomed = new Node('destroyed during capture');
        parent.addChild(doomed);
        const deletion = [];
        root.on('capture-destroy', () => { deletion.push('capture'); doomed._destroyImmediate(); }, undefined, true);
        parent.on('capture-destroy', () => deletion.push('snapshot'), undefined, true);
        parent.on('capture-destroy', () => deletion.push('old-parent-bubble'));
        doomed.on('capture-destroy', () => { throw Error('destroyed target listener'); });
        doomed.dispatchEvent(new Event('capture-destroy', true));
        check(deletion.join() === 'capture,snapshot,old-parent-bubble' && !cc.isValid(doomed), 'destroy during propagation ' + deletion);
        root.off('capture-destroy', undefined, undefined, true);
        parent.off('capture-destroy', undefined, undefined, true);
        parent.off('capture-destroy');

        const invalid = new Node('invalid receiver');
        child.on(type, () => { throw Error('destroyed callback receiver'); }, invalid);
        invalid.destroy();
        if (native) {
            beginComponentPerf(true);
            check(dispatchNativeNodeEvent(child, type, true), 'native dispatch with invalid receiver');
            invalidReceiverEntries = endComponentPerf().split(',').map(Number)[5];
            check(invalidReceiverEntries === 0, 'invalid receiver entered JS: ' + invalidReceiverEntries);
        } else child.emit(type);
        check(!child.hasEventListener(type), 'invalid receiver removed');
        const weak = (() => {
            const detached = new Node('collectible event cycle');
            const fn = () => detached.name;
            detached.on(type, fn, detached);
            return [new WeakRef(detached), new WeakRef(fn), new WeakRef({})];
        })();
        for (let i = 0; i < 5; ++i) { await nextFrame(); jsb.garbageCollect(); }
        const collected = weak.map(value => !value.deref());
        check(collected[2], 'weak-reference control retained');
        if (native) check(collected.every(Boolean), 'detached native node event cycle retained ' + JSON.stringify(collected));
        const gcCycle = collected[0] && collected[1];
        if (!gcCycle) {
            // Legacy CallbackList/CallbackInfo pools retain allocated slots until
            // the next batch replaces them. Prove that pool reuse releases this cycle.
            const pressure = new Node('legacy callback pool reuse');
            for (let i = 0; i < 128; ++i) pressure.on('pool-reuse-' + i, () => {});
            pressure.destroy();
            for (let i = 0; i < 5; ++i) { await nextFrame(); jsb.garbageCollect(); }
            check(weak.every(value => !value.deref()), 'legacy callback cycle survived pool reuse');
        }
        root.destroy(); other.destroy();
        await nextFrame();
        console.log('NATIVE_NODE_EVENTS ' + JSON.stringify({ native, propagation, targetOff: true, emit: true,
            stop: true, immediateStop: true, reparent: true, onceReentry: true, exception: true, gcCycle, gcAfterPoolReuse: true,
            nativeOrigin: native, emptyEntries, invalidReceiverEntries, deletion, mutable, signalEntries, signalOrder }));
        cc.game.end();
    }
}
