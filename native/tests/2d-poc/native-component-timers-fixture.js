function installNativeComponentTimers(cc, expectedNative) {
    const { director, Component, Node, Scheduler, System, _decorator } = cc;
    const native = typeof jsb._installScheduler === 'function';
    if (native !== expectedNative) throw Error('Wrong component timers configuration');
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeComponentTimers'), unloaded, launched);
        run().catch(error => console.error('NATIVE_COMPONENT_TIMERS_FAILED ' + error.stack)).finally(() => cc.game.end());
        return true;
    };
    async function run() {
        const clock = director.getScheduler();
        const host = new Node('Component timers'); director.getScene().addChild(host);
        const trace = [], counters = {};
        const sample = (name, action) => {
            beginComponentPerf(true); action();
            return counters[name] = endComponentPerf().split(',').map(Number)[5];
        };
        class Quiet extends Component {}
        _decorator.ccclass('NativeComponentTimersQuiet')(Quiet);
        const quiet = host.addComponent(Quiet);
        quiet._id = 'restored-component-timer-key';
        const waiting = () => { throw Error('waiting timer fired'); };
        quiet.schedule(waiting, 1000);
        clock.update(0);
        sample('disable', () => { quiet.enabled = false; });
        check(clock.isTargetPaused(quiet), 'restored key was not paused');
        sample('enable', () => { quiet.enabled = true; });
        check(!clock.isTargetPaused(quiet), 'restored key was not resumed');
        quiet.unscheduleAllCallbacks();
        quiet._id = 'restored-component-timer-key-2';
        quiet.schedule(waiting, 1000);
        sample('changedKey', () => { quiet.enabled = false; quiet.enabled = true; });
        check(!clock.isTargetPaused(quiet) && clock.isScheduled(waiting, quiet), 'updated target key');

        class Hooks extends Component {
            onEnable() { trace.push(['enable', clock.isTargetPaused(this)]); }
            onDisable() {
                trace.push(['disable', clock.isTargetPaused(this)]);
                if (this.addDuringDisable) this.scheduleOnce(() => trace.push(['once']), 0);
            }
            onDestroy() { trace.push(['destroy', clock.isScheduled(waiting, this)]); }
        }
        _decorator.ccclass('NativeComponentTimersHooks')(Hooks);
        const hooks = host.addComponent(Hooks);
        hooks.schedule(waiting, 1000); trace.length = 0;
        sample('userHooks', () => { hooks.enabled = false; hooks.enabled = true; });
        check(JSON.stringify(trace) === '[["disable",false],["enable",true]]', 'pause/resume lifecycle timing ' + JSON.stringify(trace));
        hooks.addDuringDisable = true; hooks.enabled = false; hooks.enabled = true;
        clock.update(0); clock.update(0.1);
        check(trace.at(-1)[0] === 'once', 'task scheduled from onDisable did not resume');
        hooks.addDuringDisable = false;
        hooks.destroy();
        // The public frame commits the same deferred queue on both paths.
        director.tick(0.1);
        check(!cc.isValid(hooks) && trace.at(-1).join() === 'destroy,false', 'timer cancellation precedes onDestroy');

        const replacement = new Scheduler();
        replacement.schedule(waiting, quiet, 1000);
        let watchSwitch = false, reentrantSwitch = false;
        const probe = new System();
        Object.defineProperty(probe, '_priority', {
            get() {
                if (watchSwitch && director.getScheduler() === replacement) {
                    watchSwitch = false;
                    quiet.enabled = false;
                    check(replacement.isTargetPaused(quiet) && !clock.isTargetPaused(quiet), 'scheduler ownership was published after register callbacks');
                    quiet.enabled = true;
                    reentrantSwitch = true;
                }
                return 0;
            },
            set() {},
        });
        director.registerSystem('clock-switch-probe', probe, 0); watchSwitch = true;
        director.setScheduler(replacement);
        check(reentrantSwitch, 'replacement registration did not exercise reentrant lookup');
        check(director.getScheduler() === replacement && director.getSystem(Scheduler.ID) === replacement, 'replacement scheduler identity');
        sample('replacementDisable', () => { quiet.enabled = false; });
        check(replacement.isTargetPaused(quiet) && !clock.isTargetPaused(quiet), 'enable state updated the wrong scheduler');
        sample('replacementEnable', () => { quiet.enabled = true; });
        director.setScheduler(clock); replacement.unscheduleAllForTarget(quiet); director.unregisterSystem(probe);
        check(director.getScheduler() === clock, 'original scheduler restored');

        const assignedCalls = [];
        quiet.update = function () { assignedCalls.push('assigned'); };
        sample('assignedHook', () => { quiet.enabled = false; quiet.enabled = true; });
        director.tick(0.1);
        check(assignedCalls.join() === 'assigned', 'assigned frame hook missed');
        quiet.enabled = false;
        delete quiet.update;
        quiet.enabled = true;
        const getterCalls = [];
        class Getter extends Component {
            get update() { getterCalls.push('get'); return () => getterCalls.push('call'); }
        }
        _decorator.ccclass('NativeComponentTimersGetter')(Getter);
        const getter = host.addComponent(Getter); getterCalls.length = 0;
        sample('getterHook', () => { getter.enabled = false; getter.enabled = true; });
        const metadataGetters = getterCalls.length;
        check(getterCalls.every(value => value === 'get') && metadataGetters === (native ? 1 : 2), 'metadata getter timing');
        director.tick(0.1);
        check(getterCalls.join() === Array(metadataGetters + 1).fill('get').concat('call').join(), 'frame getter resolution/callback order ' + getterCalls);
        const getterOrder = getterCalls.slice();
        getter.destroy(); director.tick(0.1);

        if (native) {
            let reentrantCalls = 0;
            class Reentrant extends Component {
                get update() {
                    if (this.stop) { this.stop = false; this.enabled = false; }
                    return () => ++reentrantCalls;
                }
            }
            _decorator.ccclass('NativeComponentTimersReentrant')(Reentrant);
            const reentrant = host.addComponent(Reentrant);
            reentrant.stop = true; reentrant.enabled = false; reentrant.enabled = true;
            director.tick(0.1);
            check(!reentrant.enabled && reentrantCalls === 0, 'frame lookup reentry kept a cancelled registration');
            reentrant.destroy(); director.tick(0.1);

            const internalCalls = [];
            class Internal extends Component {
                get internalUpdate() { internalCalls.push('get'); return () => internalCalls.push('call'); }
            }
            _decorator.ccclass('NativeComponentTimersInternal')(Internal);
            const internal = host.addComponent(Internal); internalCalls.length = 0;
            internal.enabled = false; internal.enabled = true; director.tick(0.1);
            check(internalCalls.join() === 'get,get,call', 'user internal accessor override');
            internal.destroy(); director.tick(0.1);

            const proxyCalls = [];
            let watchingProxy = false;
            class Proxied extends Component {}
            const parent = Object.create(Component.prototype);
            Object.setPrototypeOf(Proxied.prototype, new Proxy(parent, {
                get(target, name, receiver) {
                    if (name === 'internalUpdate') { proxyCalls.push('get'); return () => proxyCalls.push('call'); }
                    return Reflect.get(target, name, receiver);
                },
                getOwnPropertyDescriptor(target, name) {
                    check(!watchingProxy, 'frame metadata introduced a Proxy own-property trap');
                    return Reflect.getOwnPropertyDescriptor(target, name);
                },
                getPrototypeOf(target) {
                    check(!watchingProxy, 'frame metadata introduced a Proxy prototype trap');
                    return Reflect.getPrototypeOf(target);
                },
            }));
            _decorator.ccclass('NativeComponentTimersProxied')(Proxied);
            const proxied = host.addComponent(Proxied); proxyCalls.length = 0;
            watchingProxy = true; proxied.enabled = false; proxied.enabled = true; watchingProxy = false;
            director.tick(0.1);
            check(proxyCalls.join() === 'get,get,call', 'Proxy accessor lookup/callback timing');
            proxied.destroy(); director.tick(0.1);
        }

        quiet.destroy(); director.tick(0.1);
        check(!clock.isScheduled(waiting, { id: 'restored-component-timer-key-2' }), 'destroy left timer scheduled');
        if (native) {
            for (const name of ['disable', 'enable', 'changedKey', 'replacementDisable', 'replacementEnable', 'assignedHook']) {
                check(counters[name] === 0, name + ' entered engine JS ' + counters[name]);
            }
            // The native invocation helper contributes one API entry per user
            // hook; native public query/ensure/controller functions called by
            // the hooks also contribute API entries, without executing TS.
            // Pure native lifecycle operations above still require zero.
            check([2, 4, 10].includes(counters.userHooks), 'extra lifecycle bridge entries ' + JSON.stringify(counters));
        }
        console.log('NATIVE_COMPONENT_TIMERS ' + JSON.stringify({ native, counters, trace, assignedCalls, getterCalls: getterOrder, metadataGetters,
            restoredKey: true, replacement: true, reentrantSwitch, reentrantLookup: native, internalAccessor: native, proxyAccessor: native, destroyed: true, callbackTiming: true,
            counterScope: 'V8 BeforeCall API entries; raw property getter execution is checked by getterCalls' }));
    }
}
