function installNativeDriver(cc, expectedNative, _coverage, _frames, builtinsOnly) {
    const { director, game, DirectorEvent: E } = cc;
    const native = typeof jsb.Director?._installFrameStages === 'function';
    if (native !== expectedNative) throw Error('Wrong native frame configuration');
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    const nextFrame = () => new Promise(resolve => director.once(E.END_FRAME, resolve));
    const loadScene = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new cc.Scene('Native engine driver'), unloaded, launched);
        run().catch(error => { console.error('NATIVE_DRIVER_FAILED ' + error.stack); cc.game.end(); });
        return true;
    };
    async function run() {
        let updates = 0;
        const update = (dt) => {
            check(Number.isFinite(dt) && dt >= 0 && Math.abs(game.deltaTime - dt) < 1e-12, 'game/Director clock');
            ++updates;
        };
        const host = new cc.Node('Driven node');
        director.getScene().addChild(host);
        if (builtinsOnly) {
            check(host.addComponent(cc.UIOpacity).enabledInHierarchy, 'built-in component must be active');
            const state = jsb.Director.getInstance();
            director.on(E.AFTER_UPDATE, () => update(state.isFixedDeltaTime() ? game.frameTime / 1000 : state.getDeltaTime()));
        } else {
            class User extends cc.Component {
                update(dt) { update(dt); }
            }
            cc._decorator.ccclass('NativeDriverUser')(User);
            host.addComponent(User);
        }
        await nextFrame();
        if (native) check(jsb.Director.getInstance().isEngineDriven(), 'engine handover');
        let scriptTicks = 0;
        const tick = director.tick;
        director.tick = function (dt) { ++scriptTicks; return tick.call(this, dt); };
        const start = director.getTotalFrames(), startedUpdates = updates;
        const callbacks = [];
        requestAnimationFrame(() => {
            callbacks.push(['raf', director.getTotalFrames() - start]);
            Promise.resolve().then(() => callbacks.push(['promise', director.getTotalFrames() - start]));
        });
        for (let i = 0; i < 3; ++i) await nextFrame();
        check(director.getTotalFrames() === start + 3 && updates === startedUpdates + 3, 'one engine frame');
        check(scriptTicks === (native ? 0 : 3), 'JS Director.tick still driving the engine');
        check(JSON.stringify(callbacks) === JSON.stringify([['raf', 1], ['promise', 1]]), 'RAF/Promise phase ' + JSON.stringify(callbacks));
        const owner = {};
        const timers = [];
        let interval;
        interval = setInterval(() => { timers.push('interval'); clearInterval(interval); }, 0);
        setTimeout.call(owner, function (value) {
            check(this === globalThis && value === 17, 'timer receiver and arguments');
            timers.push('timeout');
        }, 0, 17);
        const canceled = setTimeout(() => { throw Error('canceled timeout'); }, 0);
        clearTimeout(canceled);
        const canceledFrame = requestAnimationFrame(() => { throw Error('canceled RAF'); });
        cancelAnimationFrame(canceledFrame);
        globalThis.__nativeTimerString = 0;
        setTimeout('globalThis.__nativeTimerString += 1', 0);
        await nextFrame();
        await nextFrame();
        check(timers.join() === 'interval,timeout' && globalThis.__nativeTimerString === 1, 'timer delivery and cancellation');
        game.pause();
        const paused = director.getTotalFrames(), pausedUpdates = updates;
        await new Promise(resolve => setTimeout(resolve, 80));
        check(director.getTotalFrames() === paused && updates === pausedUpdates, 'game pause advanced a frame');
        game.resume();
        await nextFrame();
        check(director.getTotalFrames() === paused + 1, 'resume advances one frame');
        const automaticTicks = scriptTicks;
        const beforeStep = director.getTotalFrames();
        game.step();
        check(director.getTotalFrames() === beforeStep + 1 && game.deltaTime === game.frameTime / 1000, 'fixed-step clock');
        check(scriptTicks === automaticTicks + 1, 'manual step uses the public Director API');
        director.tick = tick;
        console.log('NATIVE_DRIVER ' + JSON.stringify({ native, automaticFrames: 3,
            javascriptTicks: native ? 0 : 3, callbacks, timers, paused: true, resumed: true, step: true, clock: true }));
        cc.game.end();
    }
}
