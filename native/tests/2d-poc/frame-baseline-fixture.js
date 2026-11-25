// Injected before application.init in an isolated copy of the Windows player.
function installFrameBaseline(cc) {
    const { director, DirectorEvent } = cc;
    // Keep normal initialization and pacing; select an empty launch scene
    // before the acceptance project's own test components can start.
    const loadScene = director.loadScene;
    director.loadScene = function (_name, onLaunched, onUnloaded) {
        director.loadScene = loadScene;
        director.runSceneImmediate(new cc.Scene('FrameBaseline'), onUnloaded, onLaunched);
        sample();
        return true;
    };

    function sample() {
        const scene = director.getScene();
        const systems = director._systems.map(system => system.id);
        const components = scene.getComponentsInChildren(cc.Component).map(c => cc.js.getClassName(c));
        function listeners(target) {
            if (!target || !target._callbackTable) return null;
            return Object.fromEntries(Object.entries(target._callbackTable).map(([event, list]) =>
                [event, list.callbackInfos.filter(Boolean).length]).filter(([, count]) => count > 0));
        }
        console.log('FRAME_BASELINE_INVENTORY ' + JSON.stringify({
            scene: scene.name, components, systems, timerTargets: director.getScheduler()._arrayForTimers.length,
            listeners: {
                director: listeners(director), input: listeners(cc.input._eventTarget),
                pipeline: listeners(director.root.pipelineEvent),
            },
        }));
        let tick = 0;
        let stageOrder;
        const orders = new Map();
        const callbacks = [];
        const originalTick = director.tick;

        function observe(target, key, stage) {
            const original = target[key];
            target[key] = function (...args) {
                if (stageOrder) stageOrder.push(stage || args[0]);
                return original.apply(this, args);
            };
        }
        observe(director, 'emit');
        for (const name of ['startPhase', 'updatePhase', 'lateUpdatePhase']) {
            observe(director._compScheduler, name, name);
        }
        for (const system of director._systems) {
            observe(system, 'update', system.id + '.update');
            observe(system, 'postUpdate', system.id + '.postUpdate');
        }
        observe(director.root, 'frameMove', 'Root.frameMove');
        director.tick = function (dt) {
            ++tick;
            if (tick === 4) console.log('FRAME_BASELINE_ARMED');
            if (tick === 65) {
                director.once(DirectorEvent.BEFORE_UPDATE, () => {
                    callbacks.push(['director.once', tick]);
                    Promise.resolve().then(() => callbacks.push(['promise.then', tick]));
                });
            }
            if (tick >= 5 && tick <= 75) {
                stageOrder = [];
            }
            const result = originalTick.call(this, dt);
            if (stageOrder) {
                const key = JSON.stringify(stageOrder);
                orders.set(key, (orders.get(key) || 0) + 1);
                stageOrder = undefined;
            }
            if (tick === 76) {
                const variants = [...orders].map(([key, count]) => ({ order: JSON.parse(key), count }));
                console.log('FRAME_BASELINE_RESULT ' + JSON.stringify({ variants, callbacks }));
            }
            if (tick === 77) cc.game.end();
            return result;
        };
    }
}
