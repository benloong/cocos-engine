function installNodeTouchStateFixture(cc, native) {
    const { Node, Touch, EventTouch, director } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(native === (typeof jsb.Director._bindPointerTouchState === 'function'), 'node touch state configuration');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native node touch state'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_TOUCH_STATE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'node-touch-state-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker), cases = {}, counts = [];
        if (native && restarted) check(retainNativeNodeTouchState(), 'input state leaked across VM cleanup');
        director.pause();
        const collect = async () => { for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); } };
        let cold = new Node('cold processor'); void cold.eventProcessor;
        const weakCold = new WeakRef(cold); cold = null;
        await collect(); const coldGC = !weakCold.deref();
        if (native) check(coldGC, 'cold processor owner remains rooted');
        const node = new Node('touch state'); director.getScene().addChild(node);
        node.addComponent(cc.UITransform).hitTest = () => true;
        const processor = node.eventProcessor, list = processor.claimedTouchIdList;
        check(Array.isArray(list) && list === processor.claimedTouchIdList && list.constructor === Array, 'real array view and stable identity');
        list.push(41, 42); list[1] = 43; list.length = 5; delete list[0];
        check(list.length === 5 && !(0 in list) && list[1] === 43 && Object.keys(list).join() === '1', 'indexed writes, sparse length and deletion');
        const probe = action => {
            const [head, entries] = runNativeNodeTouchState(node, action).split(';');
            const [ok, count, length, eligible, id] = head.split(',').map(Number);
            check(ok === 1 && count === 0, 'native state operation executed JS'); counts.push(count);
            return { length, eligible, id, entries };
        };
        if (native) {
            const value = probe(3); check(value.length === 5 && value.entries === '1:43.000000|', 'script writes are not native authority');
            probe(0);
        } else { list.length = 0; list.push(61, 62); list.splice(0, 1); list.push(63); }
        check(list.join() === '62,63' && list.length === 2, 'native writes did not update retained array view');
        list.unshift(60); list.splice(1, 1, 64, 65); check(list.pop() === 63 && list.shift() === 60, 'array methods');
        check(list.join() === '64,65', 'array method order'); cases.array = list.slice();
        list.length = 0;

        if (native) probe(1); else processor._dispatchingTouch = new Touch(4, 5, 83);
        check(processor._dispatchingTouch instanceof Touch && processor._dispatchingTouch.getID() === 83, 'native active touch view');
        processor.shouldHandleEventTouch = true;
        if (native) { const value = probe(3); check(value.id === 83 && value.eligible === 1, 'native active touch and eligibility authority'); probe(2); }
        else { processor._dispatchingTouch = null; processor.shouldHandleEventTouch = false; }
        check(processor._dispatchingTouch === null && !processor.shouldHandleEventTouch, 'native state clear'); cases.active = true;

        let active = new Touch(1, 2, 84); active.userState = { marker: 17 };
        const weakTouch = new WeakRef(active); processor._dispatchingTouch = active; active = null;
        await collect(); check(weakTouch.deref()?.userState.marker === 17 && processor._dispatchingTouch === weakTouch.deref(), 'active touch lost script identity/state');
        if (native) probe(2); else processor._dispatchingTouch = null;
        await collect(); check(!weakTouch.deref(), 'released active touch remains rooted'); cases.touchGC = true;
        const fake = {}; processor._dispatchingTouch = fake; check(processor._dispatchingTouch === fake, 'legacy active value identity'); processor._dispatchingTouch = null;

        const emit = (type, touch) => { const event = new EventTouch([touch], false, type); event.touch = touch; cc.input._dispatchEventTouch(event); };
        const listener = () => {}; node.on('touch-start', listener);
        emit('touch-start', new Touch(1, 2, 72)); check(list.join() === '72', 'native dispatch claim');
        const external = [55]; processor.claimedTouchIdList = external;
        emit('touch-start', new Touch(1, 2, 73)); check(processor.claimedTouchIdList === external && external.join() === '55,73', 'replaced storage identity');
        processor.claimedTouchIdList = list; check(processor.claimedTouchIdList === list && list.join() === '72', 'restore original storage');
        node.off('touch-start', listener); processor._dispatchingTouch = null; list.length = 0; cases.replaced = true;

        // Exceptional descriptors are deliberate user storage overrides. The
        // actual getter must still run at the registry's original read point.
        const custom = new Node('custom claim accessor'); director.getScene().addChild(custom);
        custom.addComponent(cc.UITransform).hitTest = () => true; custom.on('touch-move', listener);
        const storage = custom.eventProcessor.claimedTouchIdList, sentinel = {};
        storage.length = 1; Object.defineProperty(storage, '0', { configurable: true, get() { throw sentinel; } });
        let caught;
        try { emit('touch-move', new Touch(1, 2, 9)); } catch (error) { caught = error; }
        check(caught === sentinel, 'custom claim getter exception identity');
        custom._destroyImmediate(); cases.accessor = true;
        const frozen = new Node('frozen claims'); director.getScene().addChild(frozen);
        frozen.addComponent(cc.UITransform).hitTest = () => true; frozen.on('touch-start', listener);
        Object.freeze(frozen.eventProcessor.claimedTouchIdList); caught = undefined;
        try { emit('touch-start', new Touch(1, 2, 9)); } catch (error) { caught = error; }
        check(caught instanceof TypeError, 'frozen claim writes must fail'); frozen._destroyImmediate(); cases.frozen = true;

        let orphan = new Node('orphan claims'); orphan.addComponent(cc.UITransform);
        const retained = orphan.eventProcessor.claimedTouchIdList, weakNode = new WeakRef(orphan); retained.push(11); orphan = null;
        await collect(); const collected = !weakNode.deref();
        if (typeof jsb.Node._installNativeShell === 'function') check(collected, 'array view retained its node');
        check(retained.join() === '11', 'retained claim array lost data after node collection');
        node._destroyImmediate();
        if (native && !restarted) check(retainNativeNodeTouchState(node), 'cannot retain native state for VM cleanup test');
        console.log('NODE_TOUCH_STATE ' + JSON.stringify({ native, cases, counts, gc: collected, coldGC }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
