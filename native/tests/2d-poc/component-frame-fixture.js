function installComponentFrameDispatchProbe(cc) {
    const { director } = cc;
    const loadScene = director.loadScene;
    director.loadScene = function (_name, onLaunched, onUnloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new cc.Scene('Frame dispatch probe'), onUnloaded, onLaunched);
        verifyComponentFrames(cc, true);
        const marker = jsb.fileUtils.getWritablePath() + 'script-frame-dispatch-restart';
        if (!jsb.fileUtils.isFileExist(marker)) {
            jsb.fileUtils.writeStringToFile('1', marker);
            director.once(cc.DirectorEvent.END_FRAME, () => __restartVM());
        } else {
            setTimeout(() => cc.game.end(), 10);
        }
        return true;
    };
}

// Runs on an isolated scene before the disk Prefab lifecycle comparison.
function verifyComponentFrames(cc, requireNative) {
    const { director, Node, Component, _decorator } = cc;
    const scheduler = director._compScheduler;
    if (requireNative) {
        if (typeof jsb.Node._componentFramePhase !== 'function') throw Error('Missing native frame scheduler');
        for (const invoker of [scheduler.startInvoker, scheduler.updateInvoker, scheduler.lateUpdateInvoker]) {
            invoker.invoke = () => { throw Error('TS frame invoker executed'); };
        }
    }
    const calls = [];
    const dt = 1 / 61;
    let argumentsMatch = true;
    class Ordered extends Component {
        // This hook queues enable after the subtree's load batch.
        onEnable() {}
        onLoad() {
            // The hook did not exist when the ScriptComponent was mounted.
            this.update = function (elapsed) {
                argumentsMatch &&= arguments.length === 1 && elapsed === dt;
                calls.push('update.' + this.tag);
            };
        }
        start() {
            argumentsMatch &&= arguments.length === 0;
            calls.push('start.' + this.tag);
        }
        lateUpdate(elapsed) {
            argumentsMatch &&= arguments.length === 1 && elapsed === dt;
            calls.push('late.' + this.tag);
        }
    }
    _decorator.ccclass('FrameOrdered')(Ordered);
    class Early extends Ordered {}
    class Last extends Ordered {}
    _decorator.executionOrder(-20)(Early);
    _decorator.executionOrder(20)(Last);
    _decorator.ccclass('FrameEarly')(Early);
    _decorator.ccclass('FrameLast')(Last);
    const host = new Node('Frame scheduling');
    host.active = false;
    director.getScene().addChild(host);
    function add(ctor, tag) {
        const component = host.addComponent(ctor);
        component.tag = tag;
        return component;
    }
    const first = add(Last, 'first');
    const second = add(Last, 'second');
    const zero = add(Ordered, 'zero');
    add(Early, 'early');
    host.active = true;
    first.enabled = false;
    first.enabled = true;
    const system = { update() { calls.push('system'); }, postUpdate() {} };
    director.registerSystem('component-frame-probe', system, 0);
    const checks = {};
    director.pause();
    director.tick(dt);
    checks.paused = calls.length === 0;
    director.resume();
    director.tick(dt);
    const ties = first._id < second._id ? ['first', 'second'] : ['second', 'first'];
    const order = ['early', 'zero', ...ties];
    const expected = ['start.early', 'start.zero', 'start.second', 'start.first',
        ...order.map(id => 'update.' + id), 'system', ...order.map(id => 'late.' + id)];
    checks.orderedPhases = calls.join() === expected.join();
    if (!checks.orderedPhases) console.log('Unexpected phase order', JSON.stringify(calls), JSON.stringify(expected),
        Early._executionOrder, Last._executionOrder);
    checks.deltaAndReceiver = argumentsMatch;
    calls.length = 0;
    zero.update = function () { calls.push('replaced.' + this.tag); throw Error('intentional P4 update exception'); };
    director.tick(dt);
    checks.replacedAndContinued = calls.join() === expected.slice(4).map(e => e === 'update.zero' ? 'replaced.zero' : e).join();
    scheduler.unscheduleAll();
    calls.length = 0;
    director.tick(dt);
    checks.reset = calls.join() === 'system';
    first.enabled = false;
    first.enabled = true;
    calls.length = 0;
    director.tick(dt);
    checks.startOnce = calls.join() === 'update.first,system,late.first';
    director.unregisterSystem(system);
    host.destroy();
    calls.length = 0;
    class Child extends Component {
        start() { calls.push('s' + this.tag); }
        update() { calls.push('u' + this.tag); }
        lateUpdate() { calls.push('l' + this.tag); }
    }
    class Spawner extends Component {
        start() { this.node.addComponent(Child).tag = 1; }
        lateUpdate() {
            this.node.addComponent(Child).tag = 2;
            this.enabled = false;
        }
    }
    _decorator.ccclass('FrameSpawned')(Child);
    _decorator.ccclass('FrameSpawner')(Spawner);
    const mutations = new Node('Frame mutations');
    director.getScene().addChild(mutations);
    mutations.addComponent(Spawner);
    director.tick(dt);
    checks.deferredStart = calls.join() === 's1,u1,l1,s2';
    calls.length = 0;
    director.tick(dt);
    checks.nextUpdate = calls.join() === 'u1,u2,l1,l2';
    calls.length = 0;
    director.reset();
    const purged = !director.getScene();
    director.runSceneImmediate(new cc.Scene('After frame reset'));
    const fresh = new Node('After reset');
    director.getScene().addChild(fresh);
    fresh.addComponent(Child).tag = 3;
    director.tick(dt);
    checks.directorReset = purged && calls.join() === 's3,u3,l3';
    fresh.destroy();
    if (requireNative) checks.scriptRunMutations = verifyScriptRunMutations(cc, scheduler, dt);
    if (requireNative) checks.timerRegistration = verifyTimerRegistration(cc);
    if (requireNative) checks.frameHookDispatch = verifyFrameHookDispatch(cc, scheduler, dt);
    if (requireNative) checks.frameHookQuery = verifyFrameHookQuery(cc, scheduler, dt);
    if (requireNative) checks.lifecycleGetters = verifyLifecycleGetters(cc);
    console.log('COMPONENT_FRAMES ' + JSON.stringify(checks));
}

function verifyLifecycleGetters(cc) {
    const token = Symbol('lifecycle getter');
    const wide = (1n << 197n) + 9n;
    const checks = [];
    for (const [name, field] of [
        ['internalPreload', '__preload'], ['internalOnLoad', 'onLoad'], ['internalOnEnable', 'onEnable'],
        ['internalStart', 'start'], ['internalUpdate', 'update'], ['internalLateUpdate', 'lateUpdate'],
        ['internalOnDisable', 'onDisable'], ['internalOnDestroy', 'onDestroy'],
    ]) {
        const descriptor = Object.getOwnPropertyDescriptor(cc.Component.prototype, name);
        const getter = descriptor.get;
        checks.push(getter.name === 'get ' + name && getter.length === 0 && !('prototype' in getter));
        checks.push(descriptor.configurable && !descriptor.enumerable && descriptor.set === undefined);
        const reads = [];
        let value = wide, fail = false;
        const receiver = new Proxy({
            get [field]() {
                if (this !== receiver) throw Error('lifecycle getter receiver');
                if (fail) throw token;
                return value;
            },
        }, {
            get(target, key, self) {
                reads.push(key);
                return Reflect.get(target, key, self);
            },
            has() { throw Error('unexpected lifecycle has'); },
        });
        checks.push(getter.call(receiver) === wide);
        value = token;
        checks.push(getter.call(receiver) === token);
        fail = true;
        try { getter.call(receiver); checks.push(false); }
        catch (error) { checks.push(error === token); }
        checks.push(reads.length === 3 && reads.every(key => key === field));
    }
    const update = Object.getOwnPropertyDescriptor(cc.Component.prototype, 'internalUpdate').get;
    for (const [prototype, primitive] of [[Symbol.prototype, token], [BigInt.prototype, wide], [Number.prototype, -0]]) {
        const previous = Object.getOwnPropertyDescriptor(prototype, 'update');
        try {
            Object.defineProperty(prototype, 'update', { configurable: true, get() {
                'use strict';
                checks.push(Object.is(this, primitive));
                return wide;
            } });
            checks.push(update.call(primitive) === wide);
        } finally {
            if (previous) Object.defineProperty(prototype, 'update', previous);
            else delete prototype.update;
        }
    }
    for (const receiver of [null, undefined]) {
        try { update.call(receiver); checks.push(false); }
        catch (error) { checks.push(error instanceof TypeError && error.message === 'Cannot convert undefined or null to object'); }
    }
    return checks.every(Boolean);
}

function verifyFrameHookQuery(cc, scheduler, dt) {
    const calls = [];
    const failure = Symbol('frame hook lookup');
    const reporter = cc.cclegacy._throw;
    const host = new cc.Node('Frame hook lookup');
    class Member extends cc.Component {}
    cc._decorator.ccclass('FrameHookQueryMember')(Member);
    try {
        scheduler.unscheduleAll();
        host.active = false;
        cc.director.getScene().addChild(host);
        const receiver = host.addComponent(Member);
        let fail = true;
        for (const hook of ['Start', 'Update', 'LateUpdate']) {
            Object.defineProperty(receiver, 'internal' + hook, {
                get() {
                    if (this !== receiver) throw Error('frame query getter receiver');
                    calls.push('get.' + hook);
                    if (fail && hook === 'Update') throw failure;
                    return function () {
                        if (this !== receiver) throw Error('frame query callback receiver');
                        calls.push('call.' + hook);
                    };
                },
            });
        }
        cc.cclegacy._throw = function (error) {
            if (this !== cc.cclegacy || error !== failure) throw error;
            calls.push('reported');
        };
        const run = () => {
            for (const hook of [8, 16, 32]) jsb.Node._componentFramePhase(hook, dt);
        };
        const activation = { invoke() { host.active = true; } };
        const enable = (scenario) => {
            console.log('COMPONENT_FRAME_QUERY_SCOPE ' + scenario);
            if (typeof runNativePointerCallback === 'function') {
                if (!runNativePointerCallback(activation, 'invoke', [], activation)) throw Error('frame query ' + scenario);
            } else {
                activation.invoke();
            }
        };
        enable('reported-error');
        run();
        const skipsIncompleteResult = calls.join() === 'get.Start,get.Update,reported';
        calls.length = 0;
        host.active = false;
        fail = false;
        enable('retry');
        run();
        return skipsIncompleteResult && calls.join() === 'get.Start,get.Update,get.LateUpdate,get.Start,call.Start,get.Update,call.Update,get.LateUpdate,call.LateUpdate';
    } finally {
        cc.cclegacy._throw = reporter;
        host.destroy();
        scheduler.unscheduleAll();
    }
}

function verifyFrameHookDispatch(cc, scheduler, dt) {
    const calls = [];
    const failure = Symbol('script frame failure');
    const getLength = Object.getOwnPropertyDescriptor(Reflect.get, 'length');
    let second;
    class Member extends cc.Component {
        start() {
            if (arguments.length !== 0) throw Error('start arity');
            calls.push('start.' + this.tag);
        }
        update(elapsed) {
            if (arguments.length !== 1 || elapsed !== dt) throw Error('update delta');
            calls.push('update.' + this.tag);
            if (this.tag === 'A') {
                Object.defineProperty(second, 'internalUpdate', {
                    configurable: true,
                    get() {
                        if (this !== second) throw Error('live frame getter receiver');
                        calls.push('lookup.B');
                        return Member.prototype.update;
                    },
                });
                throw failure;
            }
        }
        lateUpdate(elapsed) {
            if (arguments.length !== 1 || elapsed !== dt) throw Error('late update delta');
            calls.push('late.' + this.tag);
        }
    }
    cc._decorator.ccclass('FrameHookDispatchMember')(Member);
    const reporter = cc.cclegacy._throw;
    const host = new cc.Node('Frame dispatch');
    try {
        scheduler.unscheduleAll();
        cc.director.getScene().addChild(host);
        host.addComponent(Member).tag = 'A';
        second = host.addComponent(Member);
        second.tag = 'B';
        cc.cclegacy._throw = function (error) {
            if (this !== cc.cclegacy || error !== failure) throw error;
            calls.push('reported');
        };
        Object.defineProperty(Reflect.get, 'length', { configurable: true, get() {
            calls.push('reflect-length');
            return getLength.value;
        } });
        for (const [hook, name] of [[8, 'start'], [16, 'update'], [32, 'lateUpdate']]) {
            const driver = { invoke() { jsb.Node._componentFramePhase(hook, dt); } };
            console.log('COMPONENT_FRAME_DISPATCH_SCOPE ' + name);
            if (typeof runNativePointerCallback === 'function') {
                if (!runNativePointerCallback(driver, 'invoke', [], driver)) throw Error('frame dispatch ' + name);
            } else {
                driver.invoke();
            }
        }
        return calls.join() === 'start.A,start.B,update.A,reported,lookup.B,update.B,late.A,late.B';
    } finally {
        Object.defineProperty(Reflect.get, 'length', getLength);
        cc.cclegacy._throw = reporter;
        host.destroy();
        scheduler.unscheduleAll();
    }
}

function verifyTimerRegistration(cc) {
    const scheduler = cc.director.getScheduler();
    const host = new cc.Node('Timer registration during activation');
    host.active = false;
    cc.director.getScene().addChild(host);
    class TimerTarget extends cc.Component {
        onEnable() { this.enableAction?.(); }
        onDisable() { this.disableAction?.(); }
        update() {}
    }
    cc._decorator.ccclass('TimerInterestTarget')(TimerTarget);
    const make = () => {
        const node = new cc.Node();
        host.addChild(node);
        return node.addComponent(TimerTarget);
    };
    const targets = Array.from({ length: 4 }, make);
    const callback = () => {};
    const check = (value, why) => { if (!value) throw Error('timer registration: ' + why); };
    host.active = true;
    host.active = false;
    host.active = true;
    targets[0].schedule(callback, 60);
    targets[1].enableAction = function () {
        // The first timer is explicitly paused. Completion of onEnable resumes it.
        scheduler.schedule(callback, this, 60, 0, 0, true);
        this.enableAction = null;
    };
    targets[2].disableAction = function () {
        // Exercise the supported target-first argument order on first registration.
        scheduler.schedule(this, callback, 60, 0, 0, false);
        this.disableAction = null;
    };
    scheduler.scheduleUpdate(targets[3], 0, false);
    host.active = false;
    check(targets.filter((_, i) => i !== 1).every(t => scheduler.isTargetPaused(t)), 'pause tasks registered before or inside onDisable');
    host.active = true;
    check(targets.every(t => !scheduler.isTargetPaused(t)), 'resume tasks first registered inside onEnable');
    for (const t of targets) scheduler.unscheduleAllForTarget(t);
    scheduler.schedule(callback, targets[0], 60);
    host.active = false;
    check(scheduler.isTargetPaused(targets[0]), 'cancel then register again');
    host.active = true;
    for (const t of targets) scheduler.unscheduleAllForTarget(t);
    const replacement = new cc.Scheduler();
    const standby = make();
    replacement.schedule(callback, standby, 60);
    cc.director.setScheduler(replacement);
    try {
        host.active = false;
        check(replacement.isTargetPaused(standby), 'prepopulated replacement Scheduler paused');
        host.active = true;
        check(!replacement.isTargetPaused(standby), 'replacement Scheduler resumed');
    } finally {
        replacement.unscheduleAll();
        cc.director.setScheduler(scheduler);
    }
    host.destroy();
    return true;
}

// Replay against both the scalar native scheduler and its batched transport.
function verifyScriptRunMutations(cc, scheduler, dt) {
    const calls = [];
    class Member extends cc.Component {
        update(elapsed) {
            if (arguments.length !== 1 || elapsed !== dt) throw Error('update arguments');
            calls.push('u' + this.tag);
            this.duringUpdate?.();
        }
        lateUpdate(elapsed) {
            if (arguments.length !== 1 || elapsed !== dt) throw Error('lateUpdate arguments');
            calls.push('l' + this.tag);
            this.duringLate?.();
        }
    }
    cc._decorator.ccclass('ScriptRunMember')(Member);
    scheduler.unscheduleAll();
    const host = new cc.Node('Script run mutations');
    cc.director.getScene().addChild(host);
    const add = tag => {
        const item = host.addComponent(Member);
        item.tag = tag;
        return item;
    };
    const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map(add);
    a.duringUpdate = () => {
        b.destroy();       // Swap E into B's slot.
        a.enabled = false; // Swap D into the running slot and rewind the cursor.
    };
    d.duringUpdate = () => {
        e.update = function () { calls.push('replaced' + this.tag); };
        throw Error('intentional script batch exception');
    };
    d.duringLate = () => { e.enabled = false; };
    const expect = order => {
        if (calls.join() !== order) throw Error('script run: ' + calls + ' expected ' + order);
        calls.length = 0;
    };
    cc.director.tick(dt);
    expect('uA,uD,replacedE,uC,lD,lC');
    d.duringUpdate = () => { scheduler.lateUpdatePhase(dt); };
    cc.director.tick(dt);
    expect('uD,lD,lC,uC,lD,lC');
    d.duringUpdate = () => {};
    d.duringLate = () => { scheduler.unscheduleAll(); };
    cc.director.tick(dt);
    expect('uD,uC,lD');
    cc.director.tick(dt);
    expect('');
    const tail = Array.from({ length: 260 }, (_, i) => add(i));
    tail[254].duringUpdate = () => { tail[256].enabled = false; };
    cc.director.tick(dt);
    const survivors = tail.slice(0, -1);
    survivors[256] = tail[259];
    expect([...survivors.map(item => 'u' + item.tag), ...survivors.map(item => 'l' + item.tag)].join());
    host.destroy();
    return true;
}
