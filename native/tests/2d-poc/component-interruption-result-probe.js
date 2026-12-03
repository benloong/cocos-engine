// Exercise the original se call result at the running batch's interrupt boundary.
(function () {
    const check = (value, label) => { if (!value) throw Error(label); };
    const activation = () => true;
    activation._activationEventProtocol = 1;
    jsb.Node._installComponentActivation(activation, 1, false);
    jsb.Node._installDestruction(() => {});
    const sentinel = Symbol('original batch interruption');
    let cases = 0;
    for (const hook of [16, 32]) for (const operation of ['reset', 'phase', 'unmount', 'replace', 'destroy']) {
        let failing = true, action = true, entered = 0, polls = 0, batches = 0, items = 0, replacements = 0;
        const candidate = (receiver, event) => { ++replacements; return event ? 0 : 16 | 32; };
        function dispatch(receiver, event) { if (!event) return 16 | 32; ++items; return 0; }
        dispatch.invokeBatch = (event, dt, receivers) => {
            if (!receivers) {
                ++polls;
                if (failing) throw sentinel;
                const count = entered; entered = 0; return count;
            }
            ++batches; entered = 1;
            if (action) {
                if (operation === 'reset') jsb.Node._componentFramePhase(0);
                else if (operation === 'phase') jsb.Node._componentFramePhase(8);
                else if (operation === 'unmount') owner._unmountComponent(second);
                else if (operation === 'replace') jsb.Node._installComponentFrames(candidate);
                else jsb.Node._requestDestruction(second, false);
            }
            entered = 0; return 0;
        };
        jsb.Node._installComponentFrames(dispatch, dispatch.invokeBatch);
        const owner = new jsb.Node('interruption ' + hook + operation);
        const empty = owner._readComponents();
        check(empty.length === 0 && owner._readComponents(empty.version) === undefined, 'empty snapshot cache hit');
        const first = jsb.Node._createScriptComponent('InterruptA', 0);
        const second = jsb.Node._createScriptComponent('InterruptB', 0);
        check(owner._mountComponent(first, 16 | 32) && owner._mountComponent(second, 16 | 32), 'mount interruption targets');
        const mounted = owner._readComponents(empty.version);
        const other = new jsb.Node('foreign owner');
        check(!other._mountComponent(first, 0) && !other._mountComponent({}, 0)
            && !other._mountComponent(other, 0) && !owner._mountComponent(first, 0), 'mount preserves exclusive ownership and rejects non-components');
        check(!owner._unmountComponent(null) && !owner._unmountComponent({}) && !owner._unmountComponent(other)
            && !other._unmountComponent(first), 'unmount rejects foreign and unbound receivers');
        const transient = jsb.Node._createScriptComponent('Transient', 0);
        check(other._mountComponent(transient, 0) && other._unmountComponent(transient)
            && !other._unmountComponent(transient) && other._readComponents().length === 0, 'unmount removes exactly once');
        check(mounted.length === 2 && mounted[0] === first && mounted[1] === second, 'version miss returns the mounted receivers');
        mounted.reverse();
        check(owner._readComponents(undefined)[0] === first && owner._readComponents(mounted.version) === undefined, 'snapshot edits leave Node order and version intact');
        check(jsb.Node._componentActivation(owner, true, false), 'activate interruption targets');
        jsb.Node._componentFramePhase(8);
        let caught;
        const inherited = Object.getOwnPropertyDescriptor(Array.prototype, '1');
        Object.defineProperty(Array.prototype, '1', {
            configurable: true,
            set(value) {
                if (value === first || value === second) throw Error('batch construction invoked an inherited index setter');
                Object.defineProperty(this, '1', { configurable: true, writable: true, enumerable: true, value });
            },
        });
        try { jsb.Node._componentFramePhase(hook, 0.1); } catch (error) { caught = error; }
        finally {
            if (inherited) Object.defineProperty(Array.prototype, '1', inherited);
            else delete Array.prototype[1];
        }
        check(caught === sentinel && polls === 1 && batches === 1 && items === 0 && replacements === 0, 'original interrupt error with no query, replacement or replay');
        check(owner._readComponents().length === 2, 'failed unmount retains the component array');
        failing = action = false;
        // Reinstall without an active batch, then explicitly retry pending work.
        jsb.Node._installComponentFrames(dispatch, dispatch.invokeBatch);
        jsb.Node._requestDestruction();
        jsb.Node._componentFramePhase(hook, 0.1);
        check(replacements === 0 && (operation === 'destroy' ? items === 1 : batches === 2), 'original adapter can recover without committing failed replacement/reset');
        jsb.Node._componentFramePhase(0);
        jsb.Node._requestDestruction(first, true);
        jsb.Node._requestDestruction(second, true);
        ++cases;
    }
    console.log('COMPONENT_INTERRUPTION_RESULT_OK cases=' + cases + ' originalSymbol=true noPollAfterFailure=true noReplay=true recovery=true');
    return 'OK';
})();
