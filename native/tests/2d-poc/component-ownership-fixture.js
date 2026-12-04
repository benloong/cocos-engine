function installComponentOwnershipFixture(cc, profile) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Component ownership'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_OWNERSHIP_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const marker = jsb.fileUtils.getWritablePath() + 'ownership-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const results = [], token = {};
        director.pause();
        const collect = async () => { for (let i = 0; i < 8; ++i) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); } };
        const gone = refs => refs.every(ref => !ref.deref());
        if (profile === '--builtin-prefab-root') {
            function makePrefab() {
                const node = new cc.Node('pure builtin template');
                node.addComponent(cc.Sprite);
                const prefab = new cc.Prefab();
                prefab.data = node;
                const info = new cc.cclegacy._PrefabInfo();
                info.root = node;
                info.asset = prefab;
                node._prefab = info;
                prefab.payload = token;
                return prefab;
            }
            const retained = (() => {
                const value = makePrefab();
                return { claim: nativeOwnershipClaim('retain', value), refs: [new WeakRef(value), new WeakRef(value.data)] };
            })();
            const unretained = (() => {
                const value = makePrefab();
                return [new WeakRef(value), new WeakRef(value.data)];
            })();
            check(nativeOwnershipClaim('observeRoot', retained.claim) === 5, 'Prefab root changes with the C++ reference before GC');
            results.push('prefab:synchronous-root');
            let collections;
            beginComponentPerf(false);
            try {
                await allocateUntilGC();
                check(gone(unretained), 'unretained builtin template graph is collectable');
                const checkRetained = () => {
                    const prefab = retained.refs[0].deref();
                    check(prefab?.payload === token && prefab.data === retained.refs[1].deref(), 'retained builtin template graph keeps wrapper identity');
                };
                checkRetained();
                nativeOwnershipClaim('release', retained.claim);
                await allocateUntilGC();
                check(gone(retained.refs), 'released builtin template graph is collectable');
            } finally {
                collections = Number(endComponentPerf().split(',')[4]);
                console.log('COMPONENT_OWNERSHIP_GC ' + collections);
            }
            check(collections > 0, 'observed allocation-driven GC');
            results.push('prefab:allocation-driven-gc');
            finish();
            return;
        }
        class User extends cc.Component { constructor() { super(); this.peer = null; this.payload = token; } }
        cc._decorator.ccclass('ComponentOwnershipUser')(User);
        function graph(kind) {
            const node = new cc.Node(kind); node.payload = token;
            const user = kind === 'plain' ? null : node.addComponent(User);
            if (user) user.peer = node;
            const prefab = kind === 'prefab' ? new cc.Prefab() : null;
            if (prefab) {
                prefab.data = node;
                const info = new cc.cclegacy._PrefabInfo(); info.root = node; info.asset = prefab; node._prefab = info;
            }
            return { node, user, prefab };
        }
        function retained(kind) {
            const { node, user, prefab } = graph(kind);
            const target = prefab || (kind === 'component' ? user : node);
            return { claim: nativeOwnershipClaim('retain', target), refs: [node, user, prefab].filter(Boolean).map(value => new WeakRef(value)) };
        }
        if (profile === '--reference-root') {
            for (const [Type, name] of [[User, 'script'], [cc.Sprite, 'native']]) {
                const node = new cc.Node('reference root');
                const mounted = node.addComponent(Type);
                const standalone = new Type();
                await new Promise(resolve => setTimeout(resolve, 0));
                const mountedClaim = nativeOwnershipClaim('retain', mounted);
                const standaloneClaim = nativeOwnershipClaim('retain', standalone);
                const mountedRoot = nativeOwnershipClaim('observeRoot', mountedClaim);
                const standaloneRoot = nativeOwnershipClaim('observeRoot', standaloneClaim);
                nativeOwnershipClaim('release', mountedClaim);
                nativeOwnershipClaim('release', standaloneClaim);
                check(mountedRoot === 5 && standaloneRoot === 5,
                    name + ': mounted and standalone root changes with native reference (' + mountedRoot + ', ' + standaloneRoot + ')');
                results.push(name + ':synchronous-root');
            }
            finish();
            return;
        }
        if (profile === '--allocation-gc') {
            await probeAllocationGC();
            finish();
            return;
        }
        for (const kind of ['plain', 'node', 'component', 'prefab']) {
            const held = retained(kind); await collect();
            check(held.refs.every(ref => ref.deref()), kind + ': raw C++ claim keeps graph wrappers');
            check(held.refs[0].deref().payload === token, kind + ': Node user fields');
            if (kind !== 'plain') check(held.refs[1].deref().peer === held.refs[0].deref() && held.refs[1].deref().payload === token, kind + ': script identity and fields');
            nativeOwnershipClaim('release', held.claim); await collect();
            check(gone(held.refs), kind + ': released native claim permits collection');
            results.push(kind + ':retain-release');
        }
        function standalone(Type) {
            const component = new Type(); component.payload = token;
            return { claim: nativeOwnershipClaim('retain', component), refs: [new WeakRef(component)] };
        }
        for (const [Type, name] of [[User, 'script'], [cc.Sprite, 'native']]) {
            const held = standalone(Type); await collect();
            check(held.refs[0].deref()?.payload === token, 'standalone ' + name + ': raw C++ claim preserves fields');
            nativeOwnershipClaim('release', held.claim); await collect(); check(gone(held.refs), 'standalone ' + name + ': released');
            results.push('standalone-' + name);
        }
        function componentHeld() {
            const { node, user } = graph('held-component');
            return { component: user, refs: [new WeakRef(node), new WeakRef(user)] };
        }
        const scriptHeld = componentHeld(); await collect();
        check(scriptHeld.component.node === scriptHeld.refs[0].deref() && scriptHeld.component.node.payload === token, 'held script keeps its Node');
        scriptHeld.component.peer = null;
        scriptHeld.component.node._destroyImmediate(); await collect();
        check(!scriptHeld.component.node && !scriptHeld.refs[0].deref(), 'destroy detaches private ownership without retaining Node');
        scriptHeld.component = null; await collect(); check(gone(scriptHeld.refs), 'held script released');
        function unmounted(readOwner) {
            const node = new cc.Node('unmounted owner');
            const user = node.addComponent(User);
            if (readOwner) {
                check(n2d.Component.prototype.getNode.call(user) === node, 'bound owner identity');
                check(user.node === node, 'public owner identity');
            }
            check(node._unmountComponent(user), 'unmount');
            return { user, owner: new WeakRef(node) };
        }
        const control = unmounted(false), queried = unmounted(true);
        await collect();
        check(!control.owner.deref() && !control.user.node, 'unmounted control releases Node');
        check(!queried.owner.deref() && !queried.user.node, 'generated getNode releases unmounted Node');
        results.push('script-held-destroy');
        const cleared = retained('prefab'); await collect(); nativeOwnershipClaim('clearData', cleared.claim); await collect();
        check(!cleared.refs[0].deref() && !cleared.refs[1].deref() && cleared.refs[2].deref(), 'C++ data detach releases template graph while retaining Asset');
        nativeOwnershipClaim('release', cleared.claim); await collect(); check(gone(cleared.refs), 'C++ data detach Asset released');
        results.push('native-prefab-detach');
        function tree() {
            const parent = new cc.Node('parent'), { node, user } = graph('child'); parent.addChild(node); parent.payload = token;
            return { claim: nativeOwnershipClaim('retain', parent), refs: [parent, node, user].map(value => new WeakRef(value)) };
        }
        const rooted = tree(); await collect(); check(rooted.refs.every(ref => ref.deref()), 'native parent owns child and script wrappers');
        rooted.refs[1].deref().removeFromParent(); await collect();
        check(rooted.refs[0].deref() && !rooted.refs[1].deref() && !rooted.refs[2].deref(), 'detached child graph collects independently');
        nativeOwnershipClaim('release', rooted.claim); await collect(); check(gone(rooted.refs), 'native parent released'); results.push('native-tree-detach');
        function movedTree() {
            const first = new cc.Node('first'), second = new cc.Node('second'), { node, user } = graph('moved'); first.addChild(node);
            return { first: nativeOwnershipClaim('retain', first), second: nativeOwnershipClaim('retain', second), refs: [first, second, node, user].map(value => new WeakRef(value)) };
        }
        const moved = movedTree(); await collect(); moved.refs[1].deref().addChild(moved.refs[2].deref());
        nativeOwnershipClaim('release', moved.first); await collect();
        check(!moved.refs[0].deref() && moved.refs.slice(1).every(ref => ref.deref()), 'reparent transfers wrapper ownership between native roots');
        nativeOwnershipClaim('release', moved.second); await collect(); check(gone(moved.refs), 'reparented graph released'); results.push('native-reparent');

        async function allocateUntilGC() {
            const live = [];
            // Avoid dereferencing the weak references while collecting.
            for (let batch = 0; batch < 8; ++batch) {
                await new Promise(resolve => setTimeout(resolve, 0));
                // Keep the buffers live to trigger old-generation collection.
                for (let slot = 0; slot < 64; ++slot) live.push(new Array(65536).fill(batch));
            }
            await new Promise(resolve => setTimeout(resolve, 0));
        }
        async function probeAllocationGC() {
            const allocationClaims = ['node', 'component', 'prefab'].map(retained);
            const controls = (() => {
                const { node, user, prefab } = graph('prefab');
                return [node, user, prefab].map(value => new WeakRef(value));
            })();
            let collections;
            beginComponentPerf(false);
            try {
                await allocateUntilGC();
                check(gone(controls), 'allocation-driven GC clears the unretained control graph');
                checkAllocationClaims(allocationClaims);
                for (const { claim } of allocationClaims) nativeOwnershipClaim('release', claim);
                await allocateUntilGC();
                check(allocationClaims.every(({ refs }) => gone(refs)), 'allocation-driven GC clears the released graphs');
            } finally {
                collections = Number(endComponentPerf().split(',')[4]);
                console.log('COMPONENT_OWNERSHIP_GC ' + collections);
            }
            check(collections > 0, 'observed allocation-driven GC');
            results.push('allocation-driven-gc');
        }
        function checkAllocationClaims(claims) {
            for (const { refs } of claims) {
                const node = refs[0].deref(), script = refs[1].deref();
                check(node?.payload === token && script?.payload === token && script.peer === node,
                    'allocation-driven GC preserves claims and wrapper identity');
            }
            const refs = claims[2].refs;
            check(refs[2].deref()?.data === refs[0].deref(),
                'allocation-driven GC preserves the native Prefab template wrapper');
        }

        // Deliberately leave a native-only claim for the VM cleanup hook.
        retained('prefab'); results.push('native-claim-vm-cleanup');
        finish();

        function finish() {
            director.resume();
            const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
            jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, results }), sampleFile);
            console.log('COMPONENT_OWNERSHIP ' + JSON.stringify({ sampleFile }));
            if (!restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
            else cc.game.end();
        }
    }
}
