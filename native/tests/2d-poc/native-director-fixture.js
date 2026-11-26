function installNativeDirector(cc, expectedNative) {
    const { director, DirectorEvent: E, Component } = cc;
    const native = typeof jsb.Director?._installFrameStages === 'function';
    if (native !== expectedNative) throw Error('Unexpected Director driver');
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native Director'), unloaded, launched);
        try { run(); } catch (error) { console.error('NATIVE_DIRECTOR_FAILED ' + error.stack); }
        cc.game.end();
        return true;
    };
    function run() {
        const mutation = [];
        const key = 'native-director-event-mutation';
        const target = {};
        function last() { mutation.push('last'); }
        function removed() { throw Error('removed listener ran'); }
        function first(a, b) {
            check(this === target && a === 7 && b === 'value' && arguments.length === 5, 'event receiver and arity');
            mutation.push('first');
            director.off(key, removed);
            director.on(key, last);
        }
        director.on(key, first, target);
        director.on(key, removed);
        director.on(key, () => mutation.push('middle'));
        director.on(key, first, target);
        director.emit(key, 7, 'value');
        check(mutation.join() === 'first,middle', 'listener mutation snapshot');
        mutation.length = 0;
        director.emit(key, 7, 'value');
        check(mutation.join() === 'first,last,middle', 'listener compaction order');
        director.targetOff(target);
        check(!director.hasEventListener(key, first, target) && director.hasEventListener(key), 'targetOff');
        director.removeAll(key);
        check(!director.hasEventListener(key), 'remove event');
        const nested = [];
        director.once(key, () => { nested.push('once'); director.emit(key); });
        const regular = () => nested.push('regular');
        director.on(key, regular);
        director.emit(key);
        check(nested.join() === 'once,regular,regular', 'once before nested dispatch');
        director.off(key);
        const invalidTarget = new cc.Node('Destroyed listener');
        const invalidCallback = () => { throw Error('destroyed target callback'); };
        director.on(key, invalidCallback, invalidTarget);
        invalidTarget.destroy();
        check(!director.hasEventListener(key, invalidCallback, invalidTarget), 'invalid callback target');
        director.emit(key);
        check(!director.hasEventListener(key), 'invalid listener removal');
        const trace = [];
        const dt = 1 / 61;
        const frames = director.getTotalFrames();
        check(typeof frames === 'number', 'frame counter API type');
        const scene = director.getScene();
        scene.retainedField = 'scene receiver';
        jsb.garbageCollect();
        check(director.getScene() === scene && director.getScene().retainedField === 'scene receiver', 'current scene receiver');
        if (native) check(jsb.Director.getInstance().getScene() === scene, 'native scene authority');
        const events = [E.BEGIN_FRAME, E.BEFORE_UPDATE, E.AFTER_UPDATE, E.BEFORE_DRAW, E.AFTER_DRAW, E.END_FRAME];
        const handlers = events.map(event => () => trace.push(event));
        events.forEach((event, i) => director.on(event, handlers[i]));
        class User extends Component {
            start() { check(arguments.length === 0, 'start arity'); trace.push('start'); }
            update(value) { check(value === dt && arguments.length === 1, 'update delta'); trace.push('update'); }
            lateUpdate(value) { check(value === dt && arguments.length === 1, 'late delta'); trace.push('late'); }
        }
        cc._decorator.ccclass('NativeDirectorUser')(User);
        const host = new cc.Node('User');
        scene.addChild(host);
        const user = host.addComponent(User);
        const system = { update(value) { check(value === dt, 'system delta'); trace.push('system'); },
            postUpdate(value) { check(value === dt, 'post-update delta'); trace.push('post'); } };
        director.registerSystem('native-director-test', system, 0);
        director.tick(dt);
        const expected = [E.BEGIN_FRAME, E.BEFORE_UPDATE, 'start', 'update', 'system', 'late',
            E.AFTER_UPDATE, 'post', E.BEFORE_DRAW, E.AFTER_DRAW, E.END_FRAME];
        check(trace.join() === expected.join(), 'phase order ' + trace);
        check(director.getTotalFrames() === frames + 1, 'one frame increment');
        trace.length = 0;
        director.pause();
        director.tick(dt);
        check(trace.join() === [E.BEGIN_FRAME, E.BEFORE_DRAW, E.AFTER_DRAW, E.END_FRAME].join(), 'pause still draws');
        director.resume();
        trace.length = 0;
        const stopped = director.getTotalFrames();
        director.stopAnimation();
        director.tick(dt);
        check(trace.length === 0 && director.getTotalFrames() === stopped, 'stopped frame');
        director.startAnimation();
        trace.length = 0;
        director.tick(dt);
        check(trace.join() === expected.filter(v => v !== 'start').join(), 'start once after resume');
        const intentional = Error('Director listener exception');
        const thrower = () => { throw intentional; };
        director.on(E.BEFORE_UPDATE, thrower);
        let caught;
        try { director.tick(dt); } catch (error) { caught = error; }
        director.off(E.BEFORE_UPDATE, thrower);
        check(caught === intentional, 'listener exception identity');
        trace.length = 0;
        director.tick(dt);
        check(trace.join() === expected.filter(v => v !== 'start').join(), 'continue after listener exception');
        director.unregisterSystem(system);
        events.forEach((event, i) => director.off(event, handlers[i]));
        director.reset();
        check(director.getScene() === null, 'reset scene authority');
        director.runSceneImmediate(new cc.Scene('After native reset'));
        check(!cc.isValid(user) && director.getScene() !== scene, 'old scene teardown');
        const source = director.getScene();
        const persistent = new cc.Node('Persistent identity');
        source.addChild(persistent);
        persistent.retainedField = 'persistent receiver';
        director.addPersistRootNode(persistent);
        director.addPersistRootNode(persistent);
        check(director.isPersistRootNode(persistent), 'persistent registration');
        const sceneOrder = [];
        class SceneUser extends Component {
            onEnable() { sceneOrder.push('enable'); }
            onDisable() { sceneOrder.push('disable'); }
            onDestroy() { sceneOrder.push('destroy'); }
        }
        cc._decorator.ccclass('NativeDirectorSceneUser')(SceneUser);
        const ordinary = new cc.Node('Old scene script');
        source.addChild(ordinary);
        ordinary.addComponent(SceneUser);
        const replacement = new cc.Scene('Replace original persistent');
        replacement._id = source.uuid;
        const duplicate = new cc.Node('Serialized duplicate');
        duplicate._id = persistent.uuid;
        replacement.addChild(new cc.Node('Before persistent'));
        replacement.addChild(duplicate);
        replacement.addChild(new cc.Node('After persistent'));
        const nextUser = new cc.Node('Next scene script');
        replacement.addChild(nextUser);
        nextUser.addComponent(SceneUser);
        const before = value => { check(value === replacement, 'before launch scene argument'); sceneOrder.push('before'); };
        const after = value => { check(value === replacement, 'after launch scene argument'); sceneOrder.push('after'); };
        director.on(E.BEFORE_SCENE_LAUNCH, before);
        director.on(E.AFTER_SCENE_LAUNCH, after);
        sceneOrder.length = 0;
        director.runSceneImmediate(replacement, () => sceneOrder.push('unloaded'), (err, value) => {
            check(err === null && value === replacement, 'launched callback');
            sceneOrder.push('launched');
        });
        director.off(E.BEFORE_SCENE_LAUNCH, before);
        director.off(E.AFTER_SCENE_LAUNCH, after);
        check(sceneOrder.join() === 'disable,destroy,unloaded,before,enable,launched,after', 'scene transition order ' + sceneOrder);
        check(persistent.parent === replacement && persistent.siblingIndex === 1 && !cc.isValid(duplicate), 'persistent duplicate replacement');
        jsb.garbageCollect();
        check(replacement.children[1] === persistent && persistent.retainedField === 'persistent receiver', 'persistent wrapper retention');
        persistent.parent = nextUser;
        check(!director.isPersistRootNode(persistent), 'persistent removal after reparent');
        director.reset();
        director.runSceneImmediate(new cc.Scene('After transition tests'));
        const beforeFailure = director.getScene();
        const failed = new cc.Scene('Failed scene preparation');
        const loadFailure = Error('Scene preparation failed');
        failed._load = () => { throw loadFailure; };
        let preparationError;
        try { director.runSceneImmediate(failed); } catch (error) { preparationError = error; }
        check(preparationError === loadFailure && director.getScene() === beforeFailure, 'failed preparation preserves current scene');
        failed.destroy();
        const beforeLaunchFailure = Error('Before launch failed');
        const aborted = new cc.Scene('Aborted launch');
        let launchError;
        try { director.runSceneImmediate(aborted, () => { throw beforeLaunchFailure; }); } catch (error) { launchError = error; }
        check(launchError === beforeLaunchFailure && director.getScene() === null, 'before launch failure state');
        aborted.destroy();
        const inner = new cc.Scene('Nested launch');
        const outer = new cc.Scene('Outer launch');
        const nestedScenes = [];
        director.runSceneImmediate(outer, () => {
            director.runSceneImmediate(inner, undefined, () => nestedScenes.push('inner'));
            check(director.getScene() === inner, 'nested launch authority');
        }, () => nestedScenes.push('outer'));
        check(nestedScenes.join() === 'inner,outer' && director.getScene() === outer, 'scene launch reentrancy');
        inner.destroy();
        director.end();
        director.tick(dt);
        check(director.getScene() === null && !cc.isValid(outer, true), 'end at frame boundary');
        const endedFrames = director.getTotalFrames();
        director.tick(dt);
        check(director.getTotalFrames() === endedFrames, 'end stopped subsequent frames');
        console.log('NATIVE_DIRECTOR ' + JSON.stringify({ native, trace: expected, pausedDraw: true, startOnce: true,
            stopped: true, sceneIdentity: true, listenerException: true, eventMutation: true, reset: true,
            sceneOrder, persistentReplacement: true, persistentRetention: true,
            preparationFailure: true, beforeLaunchFailure: true, nestedScenes, endFrame: true }));
    }
}
