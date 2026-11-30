function installVec3CacheOwnerFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Vec3 cache ownership'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('VEC3_CACHE_OWNER_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, type = cc.Vec3;
        const directory = jsb.fileUtils.getWritablePath(), mark = directory + 'vec3-cache-owner-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        function prepare() {
            const cross = type.cross, orthogonal = type.generateOrthogonal;
            let weakSigned, weakSlerp;
            try {
                type.cross = cache => { Object.defineProperty(cache, '__vec3CacheProbe', { value: 'VEC3_CACHE_SIGNED', configurable: true }); weakSigned = new WeakRef(cache); return cache; };
                type.generateOrthogonal = cache => { Object.defineProperty(cache, '__vec3CacheProbe', { value: 'VEC3_CACHE_SLERP', configurable: true }); weakSlerp = new WeakRef(cache); return { x: 0, y: 1, z: 0 }; };
                type.signedAngle({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 });
                type.slerp({}, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5);
            } finally { type.cross = cross; type.generateOrthogonal = orthogonal; }
            return { signed: type.signedAngle, slerp: type.slerp, weakSigned, weakSlerp };
        }
        const retained = prepare(), states = [], snapshots = [];
        const collect = async () => { for (let index = 0; index < 8; ++index) { await new Promise(resolve => setTimeout(resolve, 1)); jsb.garbageCollect(); } };
        await collect(); check(retained.weakSigned.deref() && retained.weakSlerp.deref(), 'functions retain caches');
        states.push(['both-retained', true, true]);
        type.signedAngle = () => 0; type.slerp = out => out;
        check(retained.signed({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }) === Math.PI / 2, 'retained signedAngle remains callable after replacement');
        const output = retained.slerp({}, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5);
        check(Math.abs(output.x) < 1e-12 && Math.abs(output.z - 1) < 1e-12, 'retained slerp remains callable after replacement');
        await collect(); check(retained.weakSigned.deref() && retained.weakSlerp.deref(), 'retained functions survive public replacement');
        states.push(['replaced', true, true]);
        delete type.signedAngle; delete type.slerp; retained.slerp = null;
        await collect();
        if (typeof saveNativeHeapSnapshot === 'function' && !restarted) {
            const file = directory + 'signed-retained.heapsnapshot'; check(saveNativeHeapSnapshot(file), 'write retained snapshot'); snapshots.push(file);
        }
        states.push(['signed-retained', !!retained.weakSigned.deref(), !!retained.weakSlerp.deref()]);
        check(states[2][1], 'independent signed function retains its cache'); retained.signed = null;
        await collect();
        if (typeof saveNativeHeapSnapshot === 'function' && !restarted) {
            const file = directory + 'released.heapsnapshot'; check(saveNativeHeapSnapshot(file), 'write released snapshot'); snapshots.push(file);
        }
        states.push(['released', !!retained.weakSigned.deref(), !!retained.weakSlerp.deref()]);
        director.resume(); const sampleFile = directory + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations: [], states, snapshots }), sampleFile); console.log('VEC3_CACHE_OWNER ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
