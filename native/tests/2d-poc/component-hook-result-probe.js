try {
    (function () {
        const check = (value, label) => { if (!value) throw Error(label); };
        const activation = () => true;
        activation._activationEventProtocol = 1;
        jsb.Node._installComponentActivation(activation, 1, false);
        const error = Error('R1 hook query failure');
        let fail = true, empty = false, calls = [];
        function dispatch(receiver, hook) {
            if (hook === 0) {
                calls.push('query:' + receiver.name);
                if (fail) throw error;
                return empty ? 0 : 8 | 16;
            }
            calls.push('frame:' + receiver.name);
            return 0;
        }
        jsb.Node._installComponentFrames(dispatch);
        const mount = (node, name) => {
            const script = jsb.Node._createScriptComponent(name, 0);
            script.name = name;
            check(node._mountComponent(script, 8 | 16), 'mount');
            return script;
        };
        const node = new jsb.Node('immediate query');
        mount(node, 'A'); mount(node, 'B');
        let caught;
        try { jsb.Node._componentActivation(node, true, false); } catch (value) { caught = value; }
        check(caught === error && calls.join() === 'query:A', 'original error and no peer query');
        calls = [];
        jsb.Node._componentFramePhase(16, 0.1);
        check(calls.length === 0, 'failed query did not register frames');
        fail = false; empty = true;
        const emptyNode = new jsb.Node('empty mask');
        mount(emptyNode, 'Empty');
        check(jsb.Node._componentActivation(emptyNode, true, false), 'empty query is successful');
        check(calls.join() === 'query:Empty', 'empty query once');
        jsb.Node._componentFramePhase(0);
        empty = false; calls = [];
        jsb.Node._componentFramePhase(8);
        const deferred = new jsb.Node('deferred query');
        mount(deferred, 'DeferredA'); mount(deferred, 'DeferredB');
        check(jsb.Node._componentActivation(deferred, true, false) && calls.length === 0, 'registration deferred');
        fail = true; caught = undefined;
        try { jsb.Node._componentFramePhase(32, 0.1); } catch (value) { caught = value; }
        check(caught === error && calls.join() === 'query:DeferredA', 'deferred failure no peer lookup or start');
        fail = false; calls = [];
        jsb.Node._componentFramePhase(8);
        check(calls.join() === 'query:DeferredA,query:DeferredB,frame:DeferredA,frame:DeferredB', 'deferred registrations preserved on failure');
        calls = [];
        jsb.Node._componentFramePhase(16, 0.1);
        check(calls.join() === 'frame:DeferredA,frame:DeferredB', 'recovered callbacks run once');
        jsb.Node._componentFramePhase(0);
        let fastReports = 0;
        if (typeof jsb.Director?._installFrameStages === 'function') {
            const reporterError = Error('R1 lookup reporter failed');
            let reporterFails = false;
            const fastNode = new jsb.Node('reported lookup');
            const first = mount(fastNode, 'Reported');
            Object.defineProperty(first, 'update', { get() { throw error; } });
            dispatch.componentPrototype = Object.getPrototypeOf(first);
            dispatch.reportLookupError = value => {
                check(value === error, 'reporter receives original lookup error');
                ++fastReports;
                if (reporterFails) throw reporterError;
            };
            const reportDispatch = (receiver, hook) => {
                if (hook !== 0) return dispatch(receiver, hook);
                try { return typeof receiver.update === 'function' ? 16 : 0; }
                catch (value) { dispatch.reportLookupError(value); return 0; }
            };
            jsb.Node._installComponentFrames(reportDispatch, null);
            check(jsb.Node._componentActivation(fastNode, true, false), 'successful reporter completes with no hooks');
            reporterFails = true;
            const failingNode = new jsb.Node('reporter failure');
            const failingScript = mount(failingNode, 'ReporterFailure');
            Object.defineProperty(failingScript, 'update', { get() { throw error; } });
            caught = undefined;
            try { jsb.Node._componentActivation(failingNode, true, false); } catch (value) { caught = value; }
            check(caught === reporterError && fastReports === 2, 'failed reporter propagates its original error');
            jsb.Node._componentFramePhase(0);
        }
        console.log('COMPONENT_HOOK_RESULT_OK originalError=true emptySuccess=true noPeer=true deferredRecovery=true');
        console.log('COMPONENT_HOOK_REPORTER_CASES ' + fastReports);
        return 'OK';
    })();
} catch (error) {
    console.log('COMPONENT_HOOK_RESULT_FAILED ' + error.stack);
    throw error;
}
