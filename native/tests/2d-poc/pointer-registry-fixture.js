function installPointerRegistryFixture(cc, native) {
    const { director, input, Node, UITransform, EventMouse, EventTouch, Touch } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(native === (typeof jsb.Director._pointerDispatcher === 'function'), 'pointer registry configuration');
    for (const name of ['_installPointerDispatcher', '_installInputPointerRoute', '_installNodePointerMethods',
        '_installPointerTransformMethods', '_installPointerTouchMethods']) {
        check(!(name in jsb.Director), 'pointer installation is retired: ' + name);
    }
    const source = input._eventDispatcherList.find(value => 'addPointerEventProcessor' in value);
    check(source, 'pointer dispatcher missing');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Pointer registry'), unloaded, launched);
        setTimeout(run, 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'pointer-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker), cases = {}, trace = [];
        const nodes = [];
        const node = name => {
            const value = new Node(name); director.getScene().addChild(value); value.addComponent(UITransform);
            value._getUITransformComp = () => ({ cameraPriority: 0, hitTest: () => true }); nodes.push(value); return value;
        };
        const mouse = type => { const event = new EventMouse(type); event.setLocation(1, 2); input._dispatchEventMouse(event); return event; };
        const touch = (type, point) => { const event = new EventTouch([point], true, type); input._dispatchEventTouch(event); return event; };
        const order = () => source._pointerEventProcessorList.filter(value => nodes.includes(value.node)).map(value => value.node.name);
        try {
            const a = node('a'), b = node('b');
            const ownerA = {}, ownerB = {};
            a.on('mouse-down', event => { trace.push('a:' + event.preventSwallow); }, ownerA);
            b.on('mouse-down', () => { trace.push('b'); }, ownerB);
            mouse('mouse-down'); check(trace.join() === 'b', 'default topmost swallowing');
            trace.length = 0; b.targetOff(ownerB);
            b.on('mouse-down', event => { trace.push('b'); event.preventSwallow = true; }, ownerB);
            mouse('mouse-down'); check(trace.join() === 'b,a:false', 'preventSwallow reset/order'); cases.mouse = trace.slice();
            a.setSiblingIndex(1); trace.length = 0; mouse('mouse-down'); check(trace.join() === 'a:false', 'sibling revision ordering');
            cases.reorder = order();
            a._getUITransformComp = () => ({ cameraPriority: -2, hitTest: () => true }); source._markListDirty();
            trace.length = 0; mouse('mouse-down'); check(trace.join() === 'b,a:false', 'camera priority ordering');
            cases.cameraOrder = order();

            const c = node('c'); const cOwner = {};
            let mutate = true;
            c.on('mouse-down', event => {
                trace.push('c'); event.preventSwallow = true;
                if (mutate) { mutate = false; b.targetOff(ownerB); a.on('mouse-up', () => {}, ownerA); }
            }, cOwner);
            a._getUITransformComp = () => ({ cameraPriority: 0, hitTest: () => true });
            source._markListDirty(); trace.length = 0; mouse('mouse-down');
            // Removing the last listener immediately clears the per-processor
            // eligibility flag, while registry removal waits until this batch.
            check(trace.join() === 'c,a:false' && source._inDispatchCount === 0, 'deferred removal eligibility');
            cases.mutation = { trace: trace.slice(), order: order(), pendingAdd: source._processorListToAdd.length, pendingRemove: source._processorListToRemove.length };
            c.targetOff(cOwner); a.targetOff(ownerA);

            const lower = node('lower'), upper = node('upper'), claims = [];
            lower.on('touch-start', event => { claims.push('lower-start'); event.preventSwallow = true; });
            upper.on('touch-start', event => { claims.push('upper-start'); event.preventSwallow = true; });
            lower.on('touch-move', () => claims.push('lower-move'));
            upper.on('touch-move', () => claims.push('upper-move'));
            lower.on('touch-end', () => claims.push('lower-end'));
            upper.on('touch-end', () => claims.push('upper-end'));
            const point = new Touch(1, 2, 41); touch('touch-start', point);
            check(lower.eventProcessor.claimedTouchIdList.join() === '41' && upper.eventProcessor.claimedTouchIdList.join() === '41', 'multi-processor touch claim');
            touch('touch-move', point); touch('touch-end', point);
            check(claims.join() === 'upper-start,lower-start,upper-move,upper-end'
                && !lower.eventProcessor.claimedTouchIdList.length && !upper.eventProcessor.claimedTouchIdList.length, 'end removes lower claims');
            cases.claims = claims.slice();
            const disabled = node('disabled'), disabledEvents = [];
            disabled.on('touch-start', () => { disabledEvents.push('start'); disabled.pauseSystemEvents(); });
            disabled.on('touch-cancel', () => disabledEvents.push('cancel'));
            touch('touch-start', new Touch(1, 2, 42));
            check(disabledEvents.join() === 'start,cancel' && !disabled.eventProcessor.claimedTouchIdList.length, 'disable during start cancellation');
            cases.disabled = disabledEvents;
            disabled._destroyImmediate();

            const identity = node('identity');
            identity.on('touch-start', event => event.touch.setTouchInfo(54, 1, 2));
            const mutable = new Touch(1, 2, 53); touch('touch-start', mutable);
            check(identity.eventProcessor.claimedTouchIdList.join() === '54', 'touch ID was captured before the handler');
            touch('touch-end', mutable); cases.mutableID = true;
            identity._destroyImmediate();

            const failure = node('failure'), sentinel = {};
            failure.on('mouse-down', () => { throw sentinel; });
            let caught;
            try { mouse('mouse-down'); } catch (error) { caught = error; }
            check(caught === sentinel && source._inDispatchCount === 0, 'pointer exception identity/recovery');
            failure._destroyImmediate(); cases.exception = true;

            const getter = node('getter'); getter.on('mouse-down', () => {});
            const fields = Object.getOwnPropertyDescriptor(getter.eventProcessor, 'shouldHandleEventMouse');
            Object.defineProperty(getter.eventProcessor, 'shouldHandleEventMouse', { configurable: true, get() { throw sentinel; } });
            caught = undefined;
            try { mouse('mouse-down'); } catch (error) { caught = error; }
            Object.defineProperty(getter.eventProcessor, 'shouldHandleEventMouse', fields);
            check(caught === sentinel && source._inDispatchCount === 0, 'eligibility getter identity/recovery');
            getter._destroyImmediate(); cases.getter = true;

            const malformed = node('malformed'); malformed.on('touch-move', () => {});
            const claimed = malformed.eventProcessor.claimedTouchIdList; malformed.eventProcessor.claimedTouchIdList = null;
            caught = undefined;
            try { touch('touch-move', new Touch(1, 2, 61)); } catch (error) { caught = error; }
            malformed.eventProcessor.claimedTouchIdList = claimed;
            check(caught instanceof TypeError && source._inDispatchCount === 0, 'malformed input state was silently swallowed');
            malformed._destroyImmediate(); cases.malformed = true;

            let nested = false; const reentry = node('reentry'), nestedTrace = [];
            reentry.on('mouse-down', () => {
                nestedTrace.push(source._inDispatchCount);
                if (!nested) { nested = true; mouse('mouse-down'); nestedTrace.push(source._inDispatchCount); }
            });
            mouse('mouse-down'); check(nestedTrace.join() === '1,2,1' && source._inDispatchCount === 0, 'nested pointer dispatch');
            cases.reentry = nestedTrace;
            for (const value of nodes) if (cc.isValid(value)) value._destroyImmediate();
            check(!source._pointerEventProcessorList.some(value => nodes.includes(value.node)), 'destruction retained a registry entry');
            cases.released = true;
            const inactive = [], inactiveTrace = [];
            for (let index = 0; index < 3; ++index) {
                const value = node('inactive' + index); value.active = false; value.resumeSystemEvents();
                value.on('mouse-down', event => { inactiveTrace.push(value.name); event.preventSwallow = true; }); inactive.push(value);
            }
            mouse('mouse-down');
            check(inactiveTrace.join() === 'inactive2,inactive1,inactive0', 'inactive nodes explicitly resumed lost legacy order');
            source._markListDirty(); inactiveTrace.length = 0; mouse('mouse-down');
            check(inactiveTrace.join() === 'inactive0,inactive1,inactive2', 'dirty sort did not preserve invalid-group reversal');
            cases.inactive = inactiveTrace.slice();
            for (const value of inactive) value._destroyImmediate();
            let orphan = node('orphan'); orphan.on('mouse-down', function orphanCallback() {}, orphan);
            orphan.removeFromParent(); const weak = new WeakRef(orphan); orphan = null;
            const collect = async () => {
                for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
            };
            // The fixture's normal node list must not itself retain the peer.
            nodes.length = 0;
            await collect(); check(weak.deref(), 'registered detached pointer receiver lost its legacy lifetime');
            (() => { const receiver = weak.deref(); receiver.targetOff(receiver); })();
            await collect(); const collected = !weak.deref();
            // The full legacy OFF player already retains this Node/UITransform
            // graph. Record it separately and compare to its previous binary;
            // native-shell profiles must still pass actual collection.
            if (typeof jsb.Node._installNativeShell === 'function') check(collected, 'unregistered pointer receiver still globally rooted');
            cases.gc = collected;
            console.log('POINTER_REGISTRY ' + JSON.stringify({ native, cases }));
        } catch (error) { console.error('POINTER_REGISTRY_FAILED ' + error.stack); cc.game.end(); return; }
        if (native && !restarted) {
            jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM());
        } else cc.game.end();
    }
}
