// Steady-frame sampling never installs a per-frame script observer.
function installNativeFrameSample(cc, expectedNative, coverage = false) {
    const { director, DirectorEvent: E } = cc;
    const native = typeof jsb.Director?._installFrameStages === 'function';
    if (native !== expectedNative) throw Error('Wrong native frame configuration');
    const original = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = original;
        director.runSceneImmediate(new cc.Scene('NativeFrameSample'), unloaded, launched);
        setTimeout(sample, 250);
        return true;
    };
    function sample() {
        const started = director.getTotalFrames();
        const callbacks = [];
        const probes = [];
        console.log('FRAME_SAMPLE_ARMED');
        setTimeout(() => {
            console.log('FRAME_SAMPLE_STEADY_END');
            const completedFrames = director.getTotalFrames() - started;
            director.once(E.BEFORE_UPDATE, function coverageListener() {
                const frame = director.getTotalFrames();
                console.log('FRAME_SAMPLE_CALIBRATION');
                callbacks.push(['listener', 0]);
                if (coverage) {
                    const object = { get probe() { return coverageNativeGetter(); } };
                    function coverageNativeGetter() { probes.push('getter'); return 1; }
                    const proxy = new Proxy({}, { get: function coverageProxyGet() { probes.push('proxy'); return 2; } });
                    probes.push(['getter-api-entries', probeNativeProperty(object)]);
                    probes.push(['proxy-api-entries', probeNativeProperty(proxy)]);
                }
                Promise.resolve().then(function coveragePromise() { callbacks.push(['promise', director.getTotalFrames() - frame]); });
            });
            setTimeout(() => {
                console.log('FRAME_SAMPLE_RESULT ' + JSON.stringify({ native, completedFrames, callbacks,
                    components: director.getScene().getComponentsInChildren(cc.Component).length,
                    systems: director._systems.map(system => system.id), probes }));
                cc.game.end();
            }, coverage ? 1200 : 350);
        }, coverage ? 5000 : 2500);
    }
}
