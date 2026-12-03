ccObjectLifecycleCaseNames = () => ['script-pre-before-super', 'script-pre-after-super', 'script-pre-no-super', 'script-pre-getter-retry'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc.Object;
    const trace = [], states = {};
    const host = new cc.Node('pre-destroy');
    cc.director.pause();
    CCObject._deferredDestroy();
    cc.director.getScene().addChild(host);
    const sentinel = new Error('pre-destroy');
    const timer = () => {};
    let fail = true;
    function observe(value) {
        return {
            attached: host.getComponents(cc.Component).includes(value),
            owner: value.node === host,
            valid: cc.isValid(value),
            scheduled: cc.director.getScheduler().isScheduled(timer, value),
        };
    }
    class Probe extends cc.Component {
        onDestroy() { trace.push(['destroy', observe(this)]); }
        _onPreDestroy() {
            trace.push(['enter', observe(this)]);
            if (caseName === 'script-pre-before-super' && fail) throw sentinel;
            if (caseName !== 'script-pre-no-super') super._onPreDestroy();
            trace.push(['leave', observe(this)]);
            if (caseName === 'script-pre-after-super' && fail) throw sentinel;
        }
    }
    cc._decorator.ccclass('R2PreDestroy')(Probe);
    const value = host.addComponent(Probe);
    if (caseName === 'script-pre-getter-retry') {
        const original = Symbol('hook lookup');
        const proto = Object.getPrototypeOf(value);
        Object.setPrototypeOf(value, new Proxy(proto, {
            has(target, key) {
                if (key === '_onPreDestroy') trace.push(['has']);
                return Reflect.has(target, key);
            },
            get(target, key, receiver) {
                if (key === '_onPreDestroy') {
                    trace.push(['get', receiver === value]);
                    if (fail) throw original;
                }
                return Reflect.get(target, key, receiver);
            },
        }));
        value.destroy();
        try { CCObject._deferredDestroy(); } catch (error) { trace.push(['caught', error === original]); }
        states.first = observe(value);
        fail = false;
        CCObject._deferredDestroy();
        states.retry = observe(value);
        return { case: caseName, status: 'observed', trace, states };
    }
    host.on(cc.Node.EventType.COMPONENT_REMOVED, () => trace.push(['removed', observe(value)]));
    value.schedule(timer, 60);
    value.destroy();
    for (const pass of ['first', 'retry']) {
        try { CCObject._deferredDestroy(); trace.push([pass, 'returned']); }
        catch (error) { trace.push([pass, error === sentinel ? 'sentinel' : String(error.message || error)]); }
        states[pass] = observe(value);
        fail = false;
    }
    return { case: caseName, status: 'observed', trace, states };
};
