// Exercise the outer loop's remaining index after an inner flush drains two entries.
ccObjectLifecycleCaseNames = () => ['object-nested-drain-peer'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc.Object;
    cc.director.pause();
    CCObject._deferredDestroy();
    const first = new CCObject();
    const peer = new CCObject();
    const trace = [];
    let entered = false;
    first._onPreDestroy = () => {
        trace.push(['first', entered]);
        if (!entered) {
            entered = true;
            CCObject._deferredDestroy();
        }
    };
    peer._onPreDestroy = () => trace.push(['peer']);
    first.destroy();
    peer.destroy();
    try {
        CCObject._deferredDestroy();
        trace.push(['flush', 'return']);
    } catch (error) {
        trace.push(['flush', 'throw', error.name, error.message]);
    }
    CCObject._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states: { first: first.isValid, peer: peer.isValid } };
};
