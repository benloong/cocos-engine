try {
    (function () {
        const check = (value, label) => { if (!value) throw Error(label); };
        // Raw ScriptComponent receivers have no TS CCObject prototype yet.
        const validScript = receiver => !(jsb.Node._componentFlags(receiver) & 1);
        const error = Error('R1 cleanup failure');
        let failing = false, failedEvent = '', calls = [], activationFailure = -1;
        const activation = (receiver, event) => {
            if (event === 3 || event === 4) calls.push('hook:' + event);
            if (event === activationFailure) throw error;
            return true;
        };
        activation._activationEventProtocol = 1;
        jsb.Node._installComponentActivation(activation, 1, false);
        jsb.Node._installDestruction((receiver, event) => {
            calls.push(event + ':' + receiver.name);
            if (event === 'immediate' && receiver.action) receiver.action();
            if (failing && event === failedEvent) throw error;
        });
        const attempt = action => { try { action(); } catch (value) { return value; } };
        for (const stage of ['timers', 'preDestroy', 'release']) {
            const node = new jsb.Node('component owner');
            const script = jsb.Node._createScriptComponent('Cleanup' + stage, 0);
            script.name = stage;
            check(node._mountComponent(script, 0), 'mount cleanup receiver');
            failedEvent = stage; failing = true; calls = [];
            check(attempt(() => jsb.Node._requestDestruction(script, true)) === error, 'original cleanup exception: ' + stage);
            check(validScript(script) && calls.at(-1) === stage + ':' + stage, 'failure stops and does not commit: ' + stage);
            failing = false;
            check(jsb.Node._requestDestruction(script, true) === undefined && !validScript(script), 'cleanup recovery and void API');
        }
        for (const hook of [3, 4]) {
            const node = new jsb.Node('hook owner');
            const script = jsb.Node._createScriptComponent('CleanupHook' + hook, 0);
            check(node._mountComponent(script, 64 | 128), 'mount cleanup hook');
            check(jsb.Node._componentActivation(node, true, false), 'activate cleanup hook');
            calls = []; activationFailure = hook;
            check(attempt(() => jsb.Node._requestDestruction(script, true)) === error && validScript(script), 'cleanup lifecycle hook propagates');
            check(calls.at(-1) === 'hook:' + hook, 'cleanup stops at failing lifecycle hook');
            activationFailure = -1;
            jsb.Node._requestDestruction(script, true);
            check(!validScript(script), 'cleanup lifecycle hook recovers');
        }
        for (const stage of ['node', 'releaseNode']) {
            const node = new jsb.Node(stage);
            calls = []; failedEvent = stage; failing = true;
            check(attempt(() => node._destroyNode(true)) === error && node.isValid, 'original node cleanup exception');
            check(calls.at(-1) === stage + ':' + stage, 'no further node cleanup after failure');
            failing = false;
            check(node._destroyImmediate() === undefined && !node.isValid, 'generated binding keeps void API and retries node');
        }
        const third = { name: 'C' }, second = { name: 'B' };
        let appended = false;
        const first = { name: 'A', action() { if (!appended) { appended = true; jsb.Node._requestDestruction(third, false); } } };
        jsb.Node._requestDestruction(first, false); jsb.Node._requestDestruction(second, false);
        calls = []; failing = true; failedEvent = 'immediate';
        check(attempt(() => jsb.Node._requestDestruction()) === error && calls.join() === 'immediate:A', 'failed FIFO propagates and stops');
        calls = []; failing = false;
        jsb.Node._requestDestruction();
        check(calls.join() === 'immediate:A,immediate:B,immediate:C', 'failed FIFO preserved before newly queued work');
        console.log('COMPONENT_CLEANUP_RESULT_OK originalError=true completion=false stops=true retries=true fifo=true voidAPI=true');
        return 'OK';
    })();
} catch (error) {
    console.log('COMPONENT_CLEANUP_RESULT_FAILED ' + error.stack);
    throw error;
}
