// Run with the Release cc2d_native_poc console built with CC_NATIVE_COMPONENT_API=ON.
try {
(function () {
    'use strict';
    function check(ok, message) { if (!ok) throw Error(message); }
    const names = ['__preload', 'onLoad', 'onEnable', 'onDisable', 'onDestroy', 'schedule', 'postActivate'];
    const expected = [[6, true], [0, true], [1, true], [2, true], [5, true],
        [3, false], [5, false], [6, false]];
    let count = 0;
    // Caller snapshots once; Native only receives supported scalar metadata.
    for (const protocol of [1, undefined, '1', 2, 1.5, 1]) {
        const numeric = protocol === 1;
        const calls = [];
        let protocolReads = 0;
        const node = new jsb.Node('activation-protocol-' + count);
        const script = jsb.Node._createScriptComponent('ActivationProtocolProbe', 0);
        check(node._mountComponent(script, 1 | 2 | 4 | 64), 'mount receiver');
        const dispatch = function (receiver, event, value) {
            check(receiver === (event === 6 || event === 'postActivate' ? node : script), 'receiver identity');
            check(typeof value === 'boolean', 'boolean value');
            check(typeof event === (numeric ? 'number' : 'string'), 'negotiated event type');
            const code = numeric ? event : names.indexOf(event);
            check(code >= 0 && code < names.length, 'known event');
            calls.push([code, value]);
            return true;
        };
        Object.defineProperty(dispatch, '_activationEventProtocol', {
            get() { ++protocolReads; return protocol; },
        });
        jsb.Node._installComponentActivation(dispatch, dispatch._activationEventProtocol === 1 ? 1 : 0, false);
        check(jsb.Node._componentActivation(node, true, false), 'activate node');
        check(jsb.Node._componentActivation(node, false, false), 'deactivate node');
        check(JSON.stringify(calls) === JSON.stringify(expected), 'unchanged C++ callback order');
        check(protocolReads === 1, 'negotiate once per install, not once per callback');
        check(node._unmountComponent(script), 'unmount receiver');
        ++count;
    }
    // Exercise an actual V8 exception, not only the thin shell's own catch.
    // V8 propagates it through the enclosing JS-to-native call; catch it in JS
    // and verify that the next native callback still works.
    const intentional = Error('intentional activation transport exception');
    const throwing = function () { throw intentional; };
    throwing._activationEventProtocol = 1;
    jsb.Node._installComponentActivation(throwing, 1, false);
    const failed = new jsb.Node('activation-protocol-error');
    let caught;
    try { jsb.Node._componentActivation(failed, true, false); } catch (error) { caught = error; }
    check(caught === intentional, 'V8 exception identity through the native call');
    let resumed = false;
    const success = function (_receiver, event, value) { resumed = event === 6 && value; return true; };
    success._activationEventProtocol = 1;
    jsb.Node._installComponentActivation(success, 1, false);
    check(jsb.Node._componentActivation(new jsb.Node('activation-protocol-recovery'), true, false), 'callback after exception');
    check(resumed, 'V8 exception was cleared');
    console.log('COMPONENT_ACTIVATION_PROTOCOL ' + JSON.stringify({ installs: count, callbackEntries: count * expected.length,
        negotiationGetterOnce: true, downgrade: true, receiverIdentity: true, callbackOrder: true, exceptionRecovery: true }));
    return 'OK';
})();
} catch (error) {
    console.log('COMPONENT_ACTIVATION_PROTOCOL_FAILED ' + error.stack);
    throw error;
}
