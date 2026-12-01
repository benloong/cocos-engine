function installPrefabEntrypointsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab direct utilities'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_ENTRYPOINTS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const U = cc.Prefab._utils, check = (value, message) => { if (!value) throw Error(message); }, trace = [], observations = [], results = [], failure = Symbol('direct error');
        const marker = jsb.fileUtils.getWritablePath() + 'prefab-entrypoints-restarted', restarted = jsb.fileUtils.isFileExist(marker); director.pause();
        const names = ['createNodeWithPrefab', 'generateTargetMap', 'getTarget', 'applyMountedChildren', 'applyMountedComponents', 'applyRemovedComponents', 'applyPropertyOverrides', 'applyTargetOverrides', 'expandPrefabInstanceNode', 'expandNestedPrefabInstanceNode'];
        const shapes = names.map(name => { const fn = U[name], descriptor = Object.getOwnPropertyDescriptor(fn, 'prototype'); return [name, fn.name, fn.length, descriptor?.configurable, descriptor?.enumerable, descriptor?.writable, fn.prototype?.constructor === fn]; });
        const namespaceShape = { frozen: Object.isFrozen(U), nullPrototype: Object.getPrototypeOf(U) === null, tag: Object.prototype.toString.call(U), properties: Reflect.ownKeys(U).map(name => { const d = Object.getOwnPropertyDescriptor(U, name); return [String(name), d.configurable, d.enumerable, d.writable, d.get?.name, d.set?.name]; }) };
        check(!('nativePrefabUtilityBindings' in U) && !('nativePrefabUtilityBindings' in cc) && !('publishPrefabUtilities' in jsb), 'installation details hidden');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const test = (name, action, verify, error) => { trace.length = 0; observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); const result = driver.result;
            if (error) check(result.threw && (error === true || result.error === error), name + ' error'); else { if (result.threw) throw result.error; verify?.(result.value); }
            results.push({ name, trace: trace.slice(), error: result.threw ? result.error === failure ? 'symbol' : result.error.name : null });
        };
        const target = {}, symbol = Symbol('map'), map = { branch: { target }, [symbol]: target };
        test('lookup-direct', () => U.getTarget(['branch', 'target'], map), value => check(value === target, 'target identity'));
        test('lookup-empty', () => U.getTarget([], map), value => check(value === map, 'empty path'));
        test('lookup-null', () => U.getTarget(null, map), value => check(value === null, 'missing localID'));
        test('lookup-symbol', () => U.getTarget([symbol], map), value => check(value === target, 'symbol key'));
        test('lookup-raw-error', () => U.getTarget(['branch'], { get branch() { throw failure; } }), null, failure);
        const dynamicPath = { get length() { trace.push('length'); return 1; }, get 0() { trace.push('index'); return { [Symbol.toPrimitive](hint) { trace.push('key:' + hint); return 'branch'; } }; } };
        test('lookup-dynamic', () => U.getTarget(dynamicPath, map), value => check(value === map.branch, 'dynamic path'));
        test('constructor-object-result', () => new U.getTarget(['branch', 'target'], map), value => check(value === target, 'object constructor return'));
        test('constructor-primitive-result', () => new U.getTarget(null, map), value => check(value instanceof U.getTarget, 'primitive result uses allocated receiver'));
        const component = { __prefab: { fileId: 'component' } }, child = { prefab: { fileId: 'child', instance: { fileId: 'instance' } }, components: [], children: [] };
        const root = { prefab: { fileId: 'root' }, components: [component], children: [child] }, mapped = {};
        test('map-direct', () => U.generateTargetMap(root, mapped, true), () => check(mapped.root === root && mapped.component === component && mapped.instance.child === child, 'nested target identities'));
        test('map-null-input', () => U.generateTargetMap(null, {}, false));
        test('map-raw-error', () => U.generateTargetMap({ get prefab() { throw failure; } }, {}, true), null, failure);
        const calls = [() => U.createNodeWithPrefab(null), () => U.applyMountedChildren(null, null, null), () => U.applyMountedComponents(null, null, null), () => U.applyRemovedComponents(null, null, null), () => U.applyPropertyOverrides(null, [], {}), () => U.applyTargetOverrides({}), () => U.expandPrefabInstanceNode(null), () => U.expandNestedPrefabInstanceNode({})];
        for (const [index, action] of calls.entries()) test('direct-entry-' + index, action, value => check(value === undefined, 'void result'));
        const prefab = { instance: { expanded: true } }; test('explicit-undefined-default', () => U.expandPrefabInstanceNode({ prefab }, undefined));
        driver.action = driver.result = null; for (let index = 0; index < 4; ++index) { await new Promise(resolve => setTimeout(resolve, 0)); jsb.garbageCollect(); }
        test('lookup-after-gc', () => U.getTarget(['branch', 'target'], map), value => check(value === target, 'binding survives GC'));
        director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'second.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results, shapes, namespaceShape }), sampleFile); console.log('PREFAB_ENTRYPOINTS ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
