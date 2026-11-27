function installInputInvokeFixture(cc, mode) {
    const { director, input } = cc, check = (value, why) => { if (!value) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native input invocation'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('INPUT_INVOKE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause(); const measured = typeof jsb.Director?._installInputDispatch === 'function', native = ['ON', 'OLD'].includes(mode);
        const marker = jsb.fileUtils.getWritablePath() + 'input-invoke-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        check(!!globalThis.__nativeInputCalls === native, 'native invocation capability');
        check(!Object.prototype.hasOwnProperty.call(cc, 'nativeEventCalls'), 'internal capability leaked into public exports');
        const cameraNode = new cc.Node('invoke camera'); director.getScene().addChild(cameraNode); cameraNode.setPosition(0, 0, 1000);
        const camera = cameraNode.addComponent(cc.Camera); camera.projection = cc.Camera.ProjectionType.ORTHO; camera.orthoHeight = 40; camera.near = .1; camera.far = 10000;
        const node = new cc.Node('invoke node'); director.getScene().addChild(node); node.addComponent(cc.UITransform).setContentSize(20, 20);
        await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve));
        const originalList = input._eventDispatcherList, clearDescriptor = Object.getOwnPropertyDescriptor(input, '_clearEvents');
        const frameDescriptor = Object.getOwnPropertyDescriptor(input, '_frameDispatchEvents'), originalFrame = input._frameDispatchEvents;
        const type = 'input-invoke-probe', event = { type }, symbol = Symbol('invoke'), large = 1n << 64n;
        const observations = [], counts = {}, fidelity = {}, cases = {}, nativeCases = {};
        const observe = (name, kind = 'script', expected = true) => {
            if (kind === 'native' && measured) {
                observations.push({ name, kind }); const value = runNativeInputDispatch(node, type, 0, 0).split(',').map(Number); counts[name] = value[1];
                check(!!value[0] === expected, 'native invocation status ' + name); return;
            }
            observations.push({ name, kind: kind === 'frame' && measured ? 'frame' : 'script' });
            const ok = kind === 'frame' && measured ? runNativeInputFrame() : runNativePointerCallback(input,
                kind === 'frame' ? '_frameDispatchEvents' : '_emitEvent', kind === 'frame' ? [] : [event], input);
            check(ok === expected, 'script/frame invocation status ' + name);
        };
        const returns = [symbol, large, 0, false, true, {}, undefined, NaN, -0, 0n];
        for (const [index, value] of returns.entries()) {
            let firstCalls = 0, laterCalls = 0;
            const first = { dispatchEvent: function selectedInvokeFirst(value) { check(this === first && arguments.length === 1 && value.type === type, 'dispatcher receiver/args'); ++firstCalls; return returns[index]; }, onThrowException() {} };
            input._eventDispatcherList = [first, { dispatchEvent: function selectedInvokeLater() { ++laterCalls; return true; } }];
            observe('return' + index, measured ? 'native' : 'script');
            check(firstCalls === 1, 'first dispatch count'); fidelity['return' + index] = laterCalls === Number(!!value);
            if (mode !== 'BEFORE' || index > 1) check(fidelity['return' + index], 'raw truthiness ' + index);
        }
        cases.returnCount = returns.length;
        let scriptCalls = 0;
        input._eventDispatcherList = [{ dispatchEvent: function selectedScriptInvoke(value) { check(value === event, 'script event identity'); ++scriptCalls; return false; } }];
        observe('scriptInvoke'); check(scriptCalls === 1, 'script entry');
        const global = input._inputEventDispatcher, previousTarget = global._inputEventTarget, symbolEvent = { type: symbol }; let received;
        global._inputEventTarget = { emit: function selectedRawGlobalType(value, actual) { check(arguments.length === 2 && actual === symbolEvent, 'global receiver arguments'); received = value; } };
        input._eventDispatcherList = [global]; input._emitEvent(symbolEvent);
        fidelity.globalSymbol = received === symbol; if (mode !== 'BEFORE') check(fidelity.globalSymbol, 'raw global type'); global._inputEventTarget = previousTarget;
        const errors = [], report = globalThis.cc._throw;
        const errorValues = [undefined, null, false, 0, NaN, -0, symbol, large, {}];
        for (const [index, value] of errorValues.entries()) {
            const first = { dispatchEvent() { throw value; }, onThrowException() {} }; input._eventDispatcherList = [first];
            let caught = false, actual; try { input._emitEvent(event); } catch (error) { caught = true; actual = error; }
            check(caught && Object.is(actual, value), 'script error ' + index);
        }
        cases.errors = errorValues.length;
        if (measured) {
            const reflect = globalThis.Reflect, descriptor = Object.getOwnPropertyDescriptor(reflect, 'apply'), apply = reflect.apply;
            globalThis.cc._throw = function selectedInvokeReporter(error) { check(this === globalThis.cc, 'reporter receiver'); errors.push(error); };
            try {
                let reads = 0, calls = 0, invoked = 0;
                input._eventDispatcherList = [{ dispatchEvent: function selectedReflectDispatch() { ++invoked; return false; }, onThrowException() {} }];
                Object.defineProperty(reflect, 'apply', { configurable: true, get: function selectedReflectGetter() { ++reads; return function selectedReflectApply(method, receiver, args) {
                    check(this === reflect && Array.isArray(args) && args.length === 1, 'Reflect.apply receiver/arguments'); ++calls; return apply(method, receiver, args);
                }; } });
                observe('reflectGetter', 'native'); check(reads === 1 && calls === 1 && invoked === 1, 'Reflect.apply getter/call count');
                Object.defineProperty(reflect, 'apply', descriptor);
                const globalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'Reflect'); let globalReads = 0;
                Object.defineProperty(globalThis, 'Reflect', { configurable: true, get: function selectedReflectObjectGetter() { check(this === globalThis, 'Reflect object getter this'); ++globalReads; return reflect; } });
                try { observe('reflectObject', 'native'); } finally { Object.defineProperty(globalThis, 'Reflect', globalDescriptor); }
                check(globalReads === 1, 'actual global Reflect lookup');
                let globalFailures = 0;
                Object.defineProperty(globalThis, 'Reflect', { configurable: true, get: function selectedFailingReflectObject() { ++globalFailures; throw large; } });
                errors.length = 0;
                try { observe('reflectObjectError', 'native', false); } finally { Object.defineProperty(globalThis, 'Reflect', globalDescriptor); }
                check(errors.length === 1 && errors[0] === large && globalFailures === 2, 'Reflect object getter error/recovery');
                let getterFailures = 0;
                Object.defineProperty(reflect, 'apply', { configurable: true, get: function selectedFailingReflectGetter() { ++getterFailures; throw symbol; } });
                errors.length = 0; observe('reflectGetterError', 'native', false);
                check(errors.length === 1 && errors[0] === symbol && getterFailures === 2, 'Reflect getter error/recovery lookup order');
                Object.defineProperty(reflect, 'apply', descriptor);
                let applyCalls = 0, recoveries = 0;
                const first = { dispatchEvent() { throw Error('replaced apply must run first'); }, onThrowException: function selectedReflectRecovery() { check(this === first && arguments.length === 0, 'recovery receiver/arity'); ++recoveries; } };
                input._eventDispatcherList = [first];
                reflect.apply = function selectedThrowingReflectApply(method, receiver, args) { if (++applyCalls === 1) throw large; return apply(method, receiver, args); };
                errors.length = 0; observe('reflectApplyError', 'native', false);
                check(errors.length === 1 && errors[0] === large && recoveries === 1 && applyCalls === 2, 'apply error before recovery');
                Object.defineProperty(reflect, 'apply', descriptor);
                for (const [index, value] of [symbol, large].entries()) {
                    let later = 0; const first = { dispatchEvent() { throw Error('custom apply result bypassed'); }, onThrowException() {} };
                    input._eventDispatcherList = [first, { dispatchEvent: function selectedReflectLater() { ++later; return true; } }];
                    reflect.apply = function selectedReflectResult(method, receiver, args) { return method === first.dispatchEvent ? value : apply(method, receiver, args); };
                    observe('reflectResult' + index, 'native'); fidelity['reflectResult' + index] = later === 1;
                    if (native) check(fidelity['reflectResult' + index], 'raw Reflect result ' + index);
                    Object.defineProperty(reflect, 'apply', descriptor);
                }
                nativeCases.reflect = { getter: true, objectGetter: true, rawError: true, recovery: true };
            } finally { Object.defineProperty(reflect, 'apply', descriptor); globalThis.cc._throw = report; }
        }
        input._eventDispatcherList = originalList;
        let frameCalls = 0;
        input._frameDispatchEvents = function selectedFrameInvoke() { check(this === input && arguments.length === 0, 'frame receiver/arity'); ++frameCalls; return symbol; };
        observe('frameOverride', 'frame'); check(frameCalls === 1, 'frame override count');
        if (frameDescriptor) Object.defineProperty(input, '_frameDispatchEvents', frameDescriptor); else delete input._frameDispatchEvents;
        check(input._frameDispatchEvents === originalFrame, 'frame restore');
        let clearCalls = 0;
        input._clearEvents = function selectedClearInvoke() { check(this === input && arguments.length === 0, 'clear receiver/arity'); ++clearCalls; };
        observe('clearOverride', 'frame'); check(clearCalls === 1, 'clear override count');
        if (clearDescriptor) Object.defineProperty(input, '_clearEvents', clearDescriptor); else delete input._clearEvents;
        cases.frame = true;
        check(!cc.sys.hasFeature(cc.sys.Feature.INPUT_TOUCH), 'requires default Windows mouse-simulation profile');
        const mouse = input._mouseInput, sourceList = mouse._ccprivate$_eventTarget._callbackTable['mouse-down'];
        const originalMouse = input._dispatchEventMouse, purgeDescriptor = Object.getOwnPropertyDescriptor(sourceList, 'purgeCanceled'); let mouseCalls = 0, purges = 0;
        input.once('touch-start', function selectedSourceSwitch() {
            input._dispatchEventMouse = function selectedSourceInvoke(value) {
                check(this === input && arguments.length === 1 && value.type === 'mouse-down' && value.windowId === 1, 'source receiver/args'); ++mouseCalls;
                sourceList.containCanceled = true;
                sourceList.purgeCanceled = function selectedSourcePurge() { check(this === sourceList && !this.isInvoking && arguments.length === 0, 'purge receiver/phase'); ++purges; this.containCanceled = false; return large; };
                return symbol;
            };
        });
        jsb.onMouseDown({ x: 11, y: 13, windowId: 1, button: 0 }); observe('sourceOverride', 'frame');
        check(mouseCalls === 1 && purges === 1 && !sourceList.isInvoking, 'source/purge invocation order'); input._dispatchEventMouse = originalMouse;
        if (purgeDescriptor) Object.defineProperty(sourceList, 'purgeCanceled', purgeDescriptor); else delete sourceList.purgeCanceled;
        jsb.onMouseUp({ x: 11, y: 13, windowId: 1, button: 0 }); observe('sourceAfter', 'frame'); cases.source = [mouseCalls, purges];
        node._destroyImmediate(); cameraNode._destroyImmediate();
        console.log('INPUT_INVOKE ' + JSON.stringify({ mode, native, observations, counts, fidelity, cases, nativeCases }));
        if (['ON', 'OLD'].includes(mode) && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
