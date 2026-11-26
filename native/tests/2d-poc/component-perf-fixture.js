// Installed in the exported player's main.js. All frames are driven by the real Director.
function installComponentPerf(cc, config) {
    const { director, DirectorEvent: E } = cc;
    const nextFrame = () => new Promise(resolve => director.once(E.END_FRAME, resolve));
    const counts = { start: 0, update: 0, late: 0, enable: 0, disable: 0 };
    class PerfScript extends cc.Component {
        start() { ++counts.start; }
        update() { ++counts.update; }
        lateUpdate() { ++counts.late; }
        onEnable() { ++counts.enable; }
        onDisable() { ++counts.disable; }
    }
    cc._decorator.ccclass('ComponentPerfScript')(PerfScript);
    const native = typeof jsb.Node._componentFramePhase === 'function';
    const trace = typeof jsb.clearInvocationRecords === 'function';
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    director.once(E.BEFORE_SCENE_LAUNCH, scene => {
        scene.getComponentInChildren(cc.js.getClassByName('M6GraphicsGpuProbe')).enabled = false;
        director.once(E.AFTER_SCENE_LAUNCH, () => run().catch(error => {
            console.error('COMPONENT_PERF_FAILED ' + error.stack);
            cc.game.end();
        }));
    });
    async function run() {
        check(globalThis.CC_DEBUG === false && (cc.UITransform === n2d.UITransform) === native &&
            (cc.UIOpacity === n2d.UIOpacity) === native, 'Release/component binding mismatch');
        await nextFrame();
        for (const scenario of config.order) {
            const scene = new cc.Scene('ComponentPerf-' + scenario);
            director.runSceneImmediate(scene);
            const root = new cc.Node('Measured components');
            scene.addChild(root);
            root.active = false;
            let scripts = 0;
            for (let i = 0; i < config.nodes; ++i) {
                const child = new cc.Node();
                root.addChild(child);
                if (scenario === 'scripts' || (scenario === 'mixed' && i % 2 === 1)) {
                    child.addComponent(PerfScript);
                    ++scripts;
                } else {
                    child.addComponent(i % 4 < 2 ? cc.UITransform : cc.UIOpacity);
                }
            }
            const inventory = scene.getComponentsInChildren(cc.Component);
            const types = [PerfScript, cc.UITransform, cc.UIOpacity].map(type => inventory.filter(c => c instanceof type).length);
            check(types[0] === scripts && types[1] === (config.nodes - scripts) / 2 &&
                types[2] === types[1] && inventory.length === config.nodes, 'scene inventory ' + types);
            root.active = true;
            for (const churn of [false, true]) {
                await measure(root, scenario, types, churn);
            }
        }
        console.log('COMPONENT_PERF_DONE');
        cc.game.end();
    }
    async function measure(root, scenario, types, churn) {
        const frames = config.frames;
        const duration = new Float64Array(frames);
        let index = -config.warmup;
        let begin, cpuStart, initial;
        jsb.garbageCollect();
        // The last warm-up frame drains pending starts. Keep both frame events allocation-free in steady state.
        const onBegin = () => {
            if (index === 0) {
                initial = { ...counts };
                cpuStart = beginComponentPerf(trace).split(',').map(Number);
                if (trace) jsb.clearInvocationRecords();
            }
            begin = performance.now();
            if (churn && index % config.toggleEvery === 0) {
                root.active = false;
                root.active = true;
            }
        };
        await new Promise((resolve, reject) => {
            const onEnd = () => {
                const elapsed = performance.now() - begin;
                if (index >= 0) duration[index] = elapsed;
                if (++index !== frames) return;
                director.off(E.BEGIN_FRAME, onBegin);
                director.off(E.END_FRAME, onEnd);
                try {
                    const end = endComponentPerf().split(',').map(Number);
                    if (trace) jsb.printInvocationRecords();
                    const actual = Object.fromEntries(Object.keys(initial).map(k => [k, counts[k] - initial[k]]));
                    const toggles = churn ? frames / config.toggleEvery : 0;
                    check(actual.start === 0 && actual.update === types[0] * frames && actual.late === actual.update &&
                        actual.enable === types[0] * toggles && actual.disable === actual.enable, 'lost callbacks ' + JSON.stringify(actual));
                    check(root.activeInHierarchy && duration.every(t => t > 0), 'inactive or missing frame');
                    const allocated = end[2] - cpuStart[2] + end[3];
                    check(end[0] >= cpuStart[0] && end[1] > 0 && allocated >= 0, 'invalid accounting');
                    console.log('COMPONENT_PERF ' + JSON.stringify({
                        native, trace, scenario, phase: churn ? 'toggle' : 'steady', types, callbacks: actual,
                        elapsedMs: Array.from(duration), cpuMs: (end[0] - cpuStart[0]) / 10000,
                        privateBytes: end[1], usedV8Bytes: end[2], estimatedV8AllocatedBytes: allocated,
                        gc: end[4], v8Entries: end[5], threadCycles: end[6] - cpuStart[6],
                    }));
                    resolve();
                } catch (error) { reject(error); }
            };
            director.on(E.BEGIN_FRAME, onBegin);
            director.on(E.END_FRAME, onEnd);
        });
        // Resume after this END_FRAME dispatch before installing the next case's listeners.
        await nextFrame();
    }
}
