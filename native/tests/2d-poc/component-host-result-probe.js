try {
    (function () {
        const check = (value, label) => { if (!value) throw Error(label); };
        const error = Error('R1 failed native frame cleanup');
        const calls = [];
        let failing = true;
        jsb.window ||= globalThis;
        pumpNativeFrameTasks(0); // Install the existing host queue, initially empty.
        jsb.Director._installFrameStages(() => true);
        jsb.Node._installDestruction(() => {
            calls.push('cleanup');
            if (failing) throw error;
        });
        jsb.Node._requestDestruction({}, false);
        const director = jsb.Director.getInstance();
        director.resume(); director.startAnimation();
        const frames = director.getTotalFrames();
        director.setEngineDriven(true);
        requestAnimationFrame(() => calls.push('later'));
        let caught;
        try { pumpNativeFrameTasks(1); } catch (value) { caught = value; }
        check(caught === error && calls.join() === 'cleanup', 'failed native frame stops before following RAF callback');
        check(director.getTotalFrames() === frames, 'failed frame is not completed');
        failing = false;
        jsb.Node._requestDestruction();
        director.setEngineDriven(false);
        pumpNativeFrameTasks(2);
        check(calls.join() === 'cleanup,cleanup,later', 'pending RAF survives and failed cleanup retries once');
        director.stopAnimation();
        check(director.tick(0) === undefined, 'generated Director tick keeps void script API');
        console.log('COMPONENT_HOST_RESULT_OK originalError=true noLaterRAF=true incompleteFrame=true retry=true voidAPI=true');
        return 'OK';
    })();
} catch (error) {
    console.log('COMPONENT_HOST_RESULT_FAILED ' + error.stack);
    throw error;
}
