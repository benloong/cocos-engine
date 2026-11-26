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
    console.log('COMPONENT_FRAMES ' + JSON.stringify(checks));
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
