function installRootOwnerFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Root ownership'), unloaded, launched);
        setTimeout(() => run().catch(fail), 250); return true;
    };
    function fail(error) { console.error('ROOT_OWNER_FAILED ' + error.stack); cc.game.end(); }
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const observations = [], driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const source = value => typeof value === 'function' && Function.prototype.toString.call(value).includes('[native code]');
        const descriptor = Object.getOwnPropertyDescriptor(director, '_root');
        const generated = descriptor.get === jsb.Director?._getRenderRoot && source(jsb.Director?._trySetRenderRoot);
        const native = source(descriptor.get) && (source(descriptor.set) || generated);
        check(native === (mode === 'ON') && descriptor.configurable && descriptor.enumerable, 'selected Root authority and original visibility');
        check(Object.hasOwn(descriptor, 'value') !== native, 'canonical Root has no VM data field');
        check(!jsb.Director || (!('getRoot' in jsb.Director.prototype) && !('setRoot' in jsb.Director.prototype)), 'no internal Director exports');
        let root = call('root-query', () => director.root);
        check(root instanceof cc.Root && !('addRef' in root) && !('release' in root), 'public Root identity and no refcount exports');
        const weak = new WeakRef(root), events = new WeakRef(root.pipelineEvent);
        if (native) {
            call('root-canonical-accessor', () => check(descriptor.get.call({}) === root, 'canonical accessor owner'));
            call('root-same-assignment', () => { director._root = root; check(director.root === root, 'same assignment identity'); });
            call('root-null-and-restore', () => {
                try { director._root = null; check(director.root === null, 'native null owner'); }
                finally { director._root = root; }
                check(director.root === root && root.pipelineEvent === events.deref(), 'restore same Root and metadata');
            });
            let traps = 0;
            const wrongNativeType = new cc.Node('invalid Root assignment');
            for (const [index, candidate] of [undefined, {}, Object.create(cc.Root.prototype), wrongNativeType, new Proxy(root, { get() { ++traps; throw Error('must not inspect proxy'); } })].entries()) {
                const failed = attempt('root-invalid-' + index, () => { director._root = candidate; });
                check(failed.threw && failed.error instanceof TypeError && director.root === root, 'reject invalid Root without mutation');
            }
            check(traps === 0, 'no user getter probes');
            wrongNativeType.destroy();
        }
        driver.action = driver.result = null; root = null;
        for (let index = 0; index < 6; ++index) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        call('root-after-gc', () => check(weak.deref() === director.root && director.root.pipelineEvent === events.deref(), 'Native ownership preserves wrapper and metadata identity'));
        driver.action = driver.result = null;
        const marker = jsb.fileUtils.getWritablePath() + 'root-owner-restarted', restarted = jsb.fileUtils.isFileExist(marker), id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, native, behavior: true, preservedMetadata: true, observations }), marker + '.' + id + '.json');
        console.log('ROOT_OWNER ' + JSON.stringify({ id }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
