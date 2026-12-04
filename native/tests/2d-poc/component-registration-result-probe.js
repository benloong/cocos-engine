try {
    (function () {
        const check = (v, label) => { if (!v) throw Error(label); };
        const activationSurface = ['_installComponentActivation', '_componentActivation', '_installComponentFrames',
            '_componentFramePhase', '_trackComponentTimers'].map(name => {
            const descriptor = Object.getOwnPropertyDescriptor(jsb.Node, name);
            const fn = descriptor.value;
            return { name, functionName: fn.name, length: fn.length, ownKeys: Object.getOwnPropertyNames(fn).sort(),
                prototypeConstructor: fn.prototype?.constructor === fn,
                flags: [descriptor.enumerable, descriptor.writable, descriptor.configurable] };
        });
        console.log('COMPONENT_ACTIVATION_SURFACE ' + JSON.stringify(activationSurface));
        const sentinel = Symbol('registration snapshot failure');
        let propertyReads = 0, activationCalls = 0, numeric = true, cases = 0;
        const activation = (receiver, event) => {
            ++activationCalls;
            check(typeof event === (numeric ? 'number' : 'string'), 'explicit or legacy event encoding');
            return true;
        };
        for (const name of ['_activationEventProtocol', '_tracksComponentTimers']) {
            Object.defineProperty(activation, name, { get() { ++propertyReads; throw sentinel; } });
        }
        const activate = () => {
            const owner = new jsb.Node('registration');
            const script = jsb.Node._createScriptComponent('Registration', 0);
            check(owner._mountComponent(script, 4), 'mount activation target');
            const before = activationCalls;
            check(jsb.Node._componentActivation(owner, true, false) && activationCalls > before, 'installed callback remains usable');
            check(owner._unmountComponent(script), 'retire activation target');
        };
        check(jsb.Node._installComponentActivation(activation, 1, false), 'explicit activation registration success'); activate(); ++cases;
        const rejected = () => { throw Error('rejected callback entered'); };
        for (const args of [[], [rejected, 2, false], [rejected, NaN, false], [rejected, 1, 'false'],
            [rejected, 1], [rejected, 1, false, 0], [rejected, 1, false, 0, 0]]) {
            check(jsb.Node._installComponentActivation(...args) === false, 'invalid activation metadata rejected'); activate(); ++cases;
        }
        let later = 0, caught;
        const snapshot = { get protocol() { throw sentinel; }, get tracking() { ++later; return false; } };
        try { jsb.Node._installComponentActivation(rejected, snapshot.protocol, snapshot.tracking); } catch (e) { caught = e; }
        check(caught === sentinel && later === 0, 'snapshot error prevents Native entry and later getter'); activate(); ++cases;
        numeric = false; jsb.Node._installComponentActivation(activation); activate(); ++cases;
        numeric = true; jsb.Node._installComponentActivation(activation, 1, false);

        let queries = 0, items = 0, batches = 0, polls = 0, replaceInBatch = false;
        const frame = (receiver, hook) => { if (!hook) { ++queries; return 16 | 32; } ++items; return 0; };
        const batch = (hook, dt, receivers) => {
            if (!receivers) { ++polls; return 0; }
            ++batches;
            if (replaceInBatch) jsb.Node._installComponentFrames(rejected, 7);
            return 0;
        };
        for (const name of ['invokeBatch', 'componentPrototype', 'reportLookupError']) {
            Object.defineProperty(frame, name, { get() { ++propertyReads; throw sentinel; } });
        }
        check(jsb.Node._installComponentFrames(frame, batch), 'explicit frame registration success');
        const owner = new jsb.Node('frame registration');
        for (let i = 0; i < 2; ++i) check(owner._mountComponent(jsb.Node._createScriptComponent('FrameRegistration' + i, 0), 16 | 32), 'mount frame target');
        check(jsb.Node._componentActivation(owner, true, false), 'activate frame targets');
        jsb.Node._componentFramePhase(8, 'ignored', null, null);
        const run = () => { const before = batches; jsb.Node._componentFramePhase(16, 0.1); check(batches === before + 1 && items === 0, 'old batch preserved after rejection'); };
        run(); ++cases;
        const beforeInvalidPhase = batches;
        jsb.Node._componentFramePhase(16, 0.1, null, null);
        check(batches === beforeInvalidPhase, 'update rejects trailing values'); ++cases;
        for (const args of [[rejected, 7], [rejected, undefined], [rejected, true], [rejected, {}], [rejected, null, 0], [rejected, null, null, null]]) {
            check(jsb.Node._installComponentFrames(...args) === false, 'invalid frame metadata rejected'); run(); ++cases;
        }
        caught = undefined;
        const frameSnapshot = { get batch() { throw sentinel; }, get prototype() { ++later; return {}; } };
        try { jsb.Node._installComponentFrames(rejected, frameSnapshot.batch, frameSnapshot.prototype); } catch (e) { caught = e; }
        check(caught === sentinel && later === 0, 'frame snapshot fails before Native entry'); run(); ++cases;
        replaceInBatch = true; run(); replaceInBatch = false;
        check(polls === 0 && queries === 2, 'invalid metadata never interrupts a batch or re-queries receivers'); ++cases;
        jsb.Node._installComponentFrames(frame);
        jsb.Node._componentFramePhase(16, 0.1);
        check(items === 2, 'legacy registration selects individual dispatch'); ++cases;
        check(propertyReads === 0, 'Native never queries optional callback properties');
        // Reset and start ignore trailing values; update requires exactly dt.
        jsb.Node._componentFramePhase(0, 'ignored', null, null);
        console.log('COMPONENT_REGISTRATION_RESULT_OK cases=' + cases + ' optionalReads=0 originalSymbol=true preservedCallbacks=true legacy=true');
        return 'OK';
    })();
} catch (error) {
    console.log('COMPONENT_REGISTRATION_RESULT_FAILED ' + String(error.stack || error));
    throw error;
}
