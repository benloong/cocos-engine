function installNativeNodeTransforms(cc, expectedNative) {
    const { director, Node } = cc;
    const native = typeof jsb.Node._onEvent === 'function';
    if (native !== expectedNative) throw Error('Wrong native transform configuration');
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('NativeNodeTransforms'), unloaded, launched);
        run().catch(error => console.error('NATIVE_NODE_TRANSFORMS_FAILED ' + error.stack)).finally(() => cc.game.end());
        return true;
    };
    async function run() {
        const node = new Node('Native animated node');
        director.getScene().addChild(node);
        const position = node.position, rotation = node.rotation, scale = node.scale;
        const verify = () => {
            check(node.position === position && node.rotation === rotation && node.scale === scale, 'public view identity');
            check([position.x, position.y, position.z].join() === '7,8,9', 'position cache');
            check([rotation.x, rotation.y, rotation.z, rotation.w].join() === '0,0,0,1', 'rotation cache');
            check([scale.x, scale.y, scale.z].join() === '4,5,6', 'scale cache');
        };
        const sample = () => {
            beginComponentPerf(true);
            mutateNativeNodeTransform(node);
            return endComponentPerf().split(',').map(Number)[5];
        };
        const empty = sample(); verify();
        if (native) check(empty === 0, 'native transform cache entered JS ' + empty);
        const flags = [];
        const callbackPositions = [];
        function listener(value) {
            check(typeof value === 'number' && arguments.length === 5, 'transform callback arguments');
            flags.push(value);
            callbackPositions.push([position.x, position.y, position.z]);
        }
        node.on(Node.EventType.TRANSFORM_CHANGED, listener);
        const subscribed = sample(); verify();
        check(flags.join() === '1,2,4,7', 'transform event order ' + flags);
        check(JSON.stringify(callbackPositions) === '[[7,8,9],[2,3,4],[2,3,4],[7,8,9]]', 'transform cache callback timing ' + JSON.stringify(callbackPositions));
        if (native) check(subscribed === 4, 'native transform entered extra JS ' + subscribed);
        node.off(Node.EventType.TRANSFORM_CHANGED, listener);
        const removed = sample(); verify();
        if (native) check(removed === 0, 'removed transform listener entered JS');
        const once = [];
        node.once(Node.EventType.TRANSFORM_CHANGED, value => once.push(value));
        const one = sample(); verify();
        check(once.join() === '1', 'transform once delivery');
        if (native) check(one === 1, 'transform once entered extra JS');
        const precise = 12.3456789012345;
        node.setPosition(precise, 17, 19);
        check(position.x === precise && position.y === 17 && node.worldPosition.x === Math.fround(precise), 'JS setter precision/invalidation');
        node.setScale(3, 5, 7);
        check(scale.x === 3 && node.worldScale.y === 5, 'JS scale invalidation');
        node._lpos = new cc.Vec3(21, 22, 23);
        check(node.position.x === 21, 'serialized cache assignment values');
        if (native) check(node.position === position, 'serialized cache assignment preserves native view');
        else node._lpos = position; // Legacy serialization replaces its ordinary Vec3 field.
        sample(); verify();
        const clone = cc.instantiate(node);
        check(clone.position.x === 7 && clone.scale.z === 6 && clone.position !== position, 'clone transform storage independence');
        clone.setPosition(31, 32, 33);
        check(position.x === 7 && clone.position.x === 31, 'clone does not alias source buffer');
        clone._destroyImmediate();
        node._destroyImmediate();
        jsb.garbageCollect();
        check(position.x === 7 && scale.z === 6, 'retained views survive node destruction');
        const retained = (() => {
            const temporary = new Node('view retained after wrapper collection');
            temporary.setPosition(41, 42, 43);
            return { position: temporary.position, weak: new WeakRef(temporary) };
        })();
        for (let i = 0; i < 5; ++i) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            jsb.garbageCollect();
        }
        check(!retained.weak.deref() && retained.position.x === 41, 'transform view retained its Node or freed its backing store');
        console.log('NATIVE_NODE_TRANSFORMS ' + JSON.stringify({ native, entries: { empty, subscribed, removed, once: one },
            flags, once, callbackPositions, cacheIdentity: true, precision: true, clone: true, retainedViews: true, collectedWrapper: true, values: { position: [position.x, position.y, position.z],
                rotation: [rotation.x, rotation.y, rotation.z, rotation.w], scale: [scale.x, scale.y, scale.z] } }));
    }
}
