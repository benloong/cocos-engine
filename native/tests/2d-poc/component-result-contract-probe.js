// Actual se/V8 transport, using the same callback registration as the thin shell.
try {
    (function () {
        const check = (value, label) => { if (!value) throw Error(label); };
        const activation = () => true;
        activation._activationEventProtocol = 1;
        jsb.Node._installComponentActivation(activation, 1, false);
        const error = Error('R1 pending exception identity');
        let polls = 0, calls = [], failing = true, batches = 0;
        function dispatch(receiver, hook) {
            if (hook === 0) return 16 | 32;
            calls.push('item');
            if (failing) throw error;
            return 0;
        }
        dispatch.invokeBatch = function (hook, dt, receivers) {
            if (!receivers) { ++polls; return 0; }
            ++batches;
            if (failing) throw error;
            calls.push('batch:' + receivers.length);
            return 0;
        };
        jsb.Node._installComponentFrames(dispatch, dispatch.invokeBatch);
        const node = new jsb.Node('callback result batch');
        for (let i = 0; i < 2; ++i) {
            const script = jsb.Node._createScriptComponent('Result' + i, 0);
            check(node._mountComponent(script, 16 | 32), 'mount receiver');
        }
        check(jsb.Node._componentActivation(node, true, false), 'activate receivers');
        jsb.Node._componentFramePhase(8);
        let caught;
        try { jsb.Node._componentFramePhase(16, 0.25); } catch (value) { caught = value; }
        check(caught === error, 'original batch exception reaches caller');
        check(batches === 1 && polls === 0 && calls.length === 0, 'no script poll or replay after failure');
        failing = false;
        jsb.Node._componentFramePhase(16, 0.25);
        check(calls.join() === 'batch:2', 'next successful phase runs once');
        jsb.Node._componentFramePhase(0);
        const single = new jsb.Node('callback result individual');
        const script = jsb.Node._createScriptComponent('SingleResult', 0);
        check(single._mountComponent(script, 16), 'single receiver');
        check(jsb.Node._componentActivation(single, true, false), 'activate single');
        jsb.Node._componentFramePhase(8);
        calls = []; failing = true; caught = undefined;
        try { jsb.Node._componentFramePhase(16, 0.25); } catch (value) { caught = value; }
        check(caught === error && calls.join() === 'item', 'individual exception reaches caller without replay');
        failing = false; calls = [];
        jsb.Node._componentFramePhase(16, 0.25);
        check(calls.join() === 'item', 'individual phase recovers');
        jsb.Node._componentFramePhase(0);
        console.log('COMPONENT_RESULT_CONTRACT_OK originalException=true noReplay=true noPoll=true recovery=true');
        return 'OK';
    })();
} catch (error) {
    console.log('COMPONENT_RESULT_CONTRACT_FAILED ' + error.stack);
    throw error;
}
