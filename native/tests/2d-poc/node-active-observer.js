// Extend the transition fixture with a real Node.setActive getter before boot.
function installNodeActiveObserver(override) {
    const state = globalThis.__nodeActiveObserver = { reads: 0, override };
    if (!override) return;
    const prototype = jsb.Node.prototype, method = prototype.setActive;
    Object.defineProperty(prototype, 'setActive', {
        configurable: true,
        get() { ++state.reads; return method; },
    });
}
function verifyNodeActiveObserver() {
    const state = globalThis.__nodeActiveObserver;
    if (state.override && state.reads === 0) throw Error('Actual setActive getter was bypassed');
    if (!state.override && state.reads !== 0) throw Error('Unexpected active getter');
}
