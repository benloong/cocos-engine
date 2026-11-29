function installObjectGraphCloneFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Object graph clone'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('OBJECT_CLONE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'object-clone-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause(); const game = cc.cclegacy.game;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const shared = { number: 7 }, root = { a: shared, b: shared, values: [shared, null, 3], __type__: 'tag', __prefab: { id: 1 } };
        root.self = root; Object.defineProperty(root, '__skip', { enumerable: true, get() { throw Error('read skipped key'); } });
        const copy = call('cycles-shared', () => cc.instantiate(root));
        check(copy !== root && copy.self === copy && copy.a === copy.b && copy.a === copy.values[0] && copy.a !== shared, 'graph identity');
        check(!Object.hasOwn(copy, '__skip') && copy.__type__ === 'tag' && copy.__prefab !== root.__prefab, 'reserved properties');
        results.push({ keys: Object.keys(copy), memo: [root._iN$t, shared._iN$t, root.values._iN$t], number: copy.a.number });
        class Data {
            constructor() { trace.push(['data-ctor', game._isCloning]); this.color = new cc.Color(0, 0, 0, 0); }
        }
        Data.__values__ = ['color', 'first', 'second'];
        const data = new Data(); data.color.set(11, 12, 13, 14); data.first = shared; data.second = shared;
        const dataCopy = call('ccclass-value-type', () => cc.instantiate(data));
        check(dataCopy instanceof Data && dataCopy.color !== data.color && dataCopy.first === dataCopy.second && dataCopy.first !== shared, 'CCClass data identity');
        results.push({ rgba: [dataCopy.color.r, dataCopy.color.g, dataCopy.color.b, dataCopy.color.a], trace: trace.splice(0) });
        class Mutable { constructor() { this.first = 0; this.second = 0; } }
        const properties = ['first']; Mutable.__values__ = properties;
        const mutable = new Mutable(); mutable.second = 2;
        Object.defineProperty(mutable, 'first', { configurable: true, get() { trace.push(['first']); properties.push('second'); return 1; } });
        const mutableCopy = call('live-properties', () => cc.instantiate(mutable));
        check(mutableCopy.first === 1 && mutableCopy.second === 2, 'live CCClass property length');
        results.push({ values: [mutableCopy.first, mutableCopy.second], trace: trace.splice(0) });
        let entered = false;
        const reentrant = { get first() { if (!entered) { entered = true; cc.instantiate({ inner: 1 }); trace.push(['nested', game._isCloning, reentrant._iN$t]); } return 1; } };
        reentrant.self = reentrant;
        const reentrantCopy = call('shared-reentrant-cleanup', () => cc.instantiate(reentrant));
        check(reentrantCopy.self !== reentrantCopy && reentrantCopy.self.self === reentrantCopy.self, 'shared non-reentrant cleanup semantics');
        results.push({ nested: trace.splice(0), marker: reentrant._iN$t, cloning: game._isCloning });
        const sparse = []; sparse.length = 4; sparse[1] = shared; sparse.extra = 'ignored';
        const cyclicArray = []; cyclicArray[0] = cyclicArray;
        const arrayCopy = call('sparse-array', () => cc.instantiate({ sparse, cyclicArray }));
        check(arrayCopy.sparse.length === 4 && [0, 1, 2, 3].every(index => Object.hasOwn(arrayCopy.sparse, index)) && !Object.hasOwn(arrayCopy.sparse, 'extra'), 'array holes');
        check(arrayCopy.cyclicArray[0] === arrayCopy.cyclicArray, 'array cycle');
        results.push({ values: arrayCopy.sparse.map(value => value?.number ?? value), sourceKeys: Object.keys(sparse) });
        const bytes = new Uint8Array([1, 2, 3]), floats = new Float32Array([1.5, 2.5]), big = new BigInt64Array([1n, -2n]);
        const typed = call('typed-array', () => cc.instantiate({ bytes, other: bytes, floats, big }));
        check(typed.bytes !== bytes && typed.bytes === typed.other && typed.floats !== floats, 'typed array identity');
        results.push({ bytes: Array.from(typed.bytes), floats: Array.from(typed.floats), big: Array.from(typed.big, String), memo: [bytes._iN$t, floats._iN$t] });
        class Unknown { constructor() { this.value = 3; } }
        const asset = new cc.Asset(), unknown = new Unknown(), dead = { _objFlags: 1 };
        const retained = call('assets-unknown-destroyed', () => cc.instantiate({ asset, unknown, dead }));
        check(retained.asset === asset && retained.unknown === unknown && retained.dead === null, 'retained references');
        results.push({ asset: true, unknown: true, dead: null });
        const supplied = {}, source = { _iN$t: supplied, value: 9 };
        check(call('supplied-target', () => cc.instantiate._clone(source)) === supplied && supplied.value === 9 && source._iN$t === null, 'supplied target');
        let constructorReads = 0;
        const getters = { get constructor() { trace.push(['constructor', ++constructorReads]); return Object; }, get value() { trace.push(['value']); return 5; } };
        const getterCopy = call('getters', () => cc.instantiate(getters));
        results.push({ trace: trace.splice(0), value: getterCopy.value });
        const proxyTarget = Object.create({ inherited: 1 }); proxyTarget.value = 5;
        const proxy = new Proxy(proxyTarget, {
            get(owner, key, receiver) { trace.push(['get', String(key)]); return Reflect.get(owner, key, receiver); },
            ownKeys(owner) { trace.push(['keys']); return Reflect.ownKeys(owner); },
            getOwnPropertyDescriptor(owner, key) { trace.push(['descriptor', String(key)]); return Reflect.getOwnPropertyDescriptor(owner, key); },
            getPrototypeOf(owner) { trace.push(['prototype']); return Reflect.getPrototypeOf(owner); },
        });
        const proxyCopy = call('proxy-trace', () => cc.instantiate(proxy));
        results.push({ value: proxyCopy.value, trace: trace.splice(0) });
        for (const wrapped of [false, true]) {
            const changing = { get first() { Object.defineProperty(changing, 'second', { enumerable: false }); return 1; }, second: 2 };
            const value = wrapped ? new Proxy(changing, {}) : changing;
            const clone = call('enumerability-' + wrapped, () => cc.instantiate(value));
            results.push({ wrapped, keys: Object.keys(clone), second: clone.second });
        }
        const failure = Symbol('clone failure'), failing = { good: 1, get failure() { throw failure; } };
        check(attempt('getter-throw', () => cc.instantiate(failing)).error === failure, 'raw getter exception');
        results.push({ cloning: game._isCloning, memo: !!failing._iN$t });
        call('exception-recovery', () => cc.instantiate({ recovered: true }));
        check(failing._iN$t === null && game._isCloning === false, 'failure cleanup recovery');
        const nullPrototype = Object.assign(Object.create(null), { value: 1 });
        const nullResult = attempt('null-prototype', () => cc.instantiate(nullPrototype));
        results.push({ error: nullResult.error?.name, cloning: game._isCloning });
        call('null-recovery', () => cc.instantiate({ recovered: true }));
        const viewResult = attempt('data-view', () => cc.instantiate({ view: new DataView(new ArrayBuffer(4)) }));
        results.push({ error: viewResult.error?.name, cloning: game._isCloning });
        call('view-recovery', () => cc.instantiate({ recovered: true }));
        Object.defineProperty(asset, '_instantiate', { configurable: true, writable: true, value: undefined });
        const assetError = attempt('root-asset-error', () => cc.instantiate(asset));
        check(assetError.error instanceof TypeError, 'root Asset rejection');
        results.push({ message: assetError.error.message, cloning: game._isCloning });
        let hookReads = 0;
        const customResult = { children: [{ children: [] }], _setChildren(children) { trace.push(['setChildren', children.length, game._isCloning]); } };
        Object.defineProperty(asset, '_instantiate', { configurable: true, get() {
            trace.push(['hook-get', ++hookReads, game._isCloning]);
            return function (existing, sync) { trace.push(['hook-call', existing, sync, game._isCloning]); return customResult; };
        } });
        check(call('custom-instantiate', () => cc.instantiate(asset)) === customResult, 'custom root result');
        results.push({ hookReads, trace: trace.splice(0) });
        delete asset._instantiate;
        const host = new cc.Node('parent'), child = new cc.Node('inside'), external = new cc.Node('outside');
        host.addChild(child); const component = host.addComponent(cc.UITransform);
        const holder = new cc.EventHandler(); holder.target = external;
        const withParent = call('external-node-parent', () => cc.instantiate._clone(holder, host));
        check(withParent.target === external, 'external node retained by parent');
        holder.target = child;
        const withComponentParent = call('component-parent', () => cc.instantiate._clone(holder, component));
        check(withComponentParent.target === child, 'component parent retains nodes');
        const parentDescriptor = Object.getOwnPropertyDescriptor(cc.Node, Symbol.hasInstance);
        try {
            Object.defineProperty(cc.Node, Symbol.hasInstance, { configurable: true, value(value) { return Function.prototype[Symbol.hasInstance].call(this, value); } });
            call('parent-instanceof', () => cc.instantiate._clone(holder, component));
        } finally { if (parentDescriptor) Object.defineProperty(cc.Node, Symbol.hasInstance, parentDescriptor); else delete cc.Node[Symbol.hasInstance]; }
        const nodeClone = call('native-node-clone', () => cc.instantiate(host));
        check(nodeClone !== host && nodeClone.children.length === 1 && nodeClone.getComponent(cc.UITransform), 'Node clone behavior');
        nodeClone._destroyImmediate();
        host._destroyImmediate(); external._destroyImmediate(); asset.destroy();
        driver.action = null; driver.result = null; director.resume();
        console.log('OBJECT_CLONE ' + JSON.stringify({ native, restarted, observations, results }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
