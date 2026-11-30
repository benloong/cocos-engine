function installPrefabExpansionFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab expansion'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_EXPANSION_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'prefab-expansion-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('expansion failure'), nodes = [], assets = [], U = cc.Prefab._utils; director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const runCase = (name, action, verify, expected) => {
            trace.length = 0; const result = attempt(name, action);
            if (expected) check(result.threw && (expected === true || result.error === expected), name + ' error');
            else { if (result.threw) throw result.error; if (verify) verify(); }
            results.push({ name, error: result.threw ? result.error === failure ? 'symbol' : result.error.name : null, trace: trace.slice() });
            return result;
        };
        const makeNode = name => { const node = new cc.Node(name); nodes.push(node); return node; };
        const makeAsset = node => { const asset = new cc.Prefab(); asset.data = node; assets.push(asset); return asset; };
        const info = (node, asset, fileId) => { const value = new U.PrefabInfo(); value.asset = asset; value.root = node; value.fileId = fileId; node._prefab = value; return value; };
        const componentInfo = (component, fileId) => { component.__prefab = new U.CompPrefabInfo(); component.__prefab.fileId = fileId; };
        class User extends cc.Component { constructor() { super(); trace.push('user-constructor'); this.peer = null; } }
        cc._decorator.ccclass('PrefabExpansionUser')(User);
        const template = makeNode('template'), templateAsset = makeAsset(template); info(template, templateAsset, 'root');
        const child = makeNode('child'); template.addChild(child); info(child, templateAsset, 'child');
        const component = child.addComponent(User); componentInfo(component, 'script');
        const outer = makeNode('outer'), outerAsset = makeAsset(outer), outerInfo = info(outer, outerAsset, 'outer');
        const instance = makeNode('instance'); outer.addChild(instance);
        const instanceInfo = info(instance, templateAsset, 'root'), record = new U.PrefabInstance(); record.fileId = 'instance-a'; instanceInfo.instance = record;
        outerInfo.nestedPrefabInstanceRoots = [instance];
        record.propertyOverrides = [{ targetInfo: { localID: ['child'] }, propertyPath: ['name'], value: 'overridden-child' }];
        runCase('real-nested-on-loaded', () => outerAsset.onLoaded(), () => {
            check(record.expanded && instance.children[0].name === 'overridden-child', 'real nested instance expanded');
            check(record.targetMap.root === instance && record.targetMap.child === instance.children[0] && record.targetMap.script === instance.children[0].getComponent(User), 'real Node and ScriptComponent map');
            check(instance.children[0].parent === instance, 'native parent ownership');
        });
        const firstMap = record.targetMap, firstChild = instance.children[0];
        runCase('expanded-instance-stable', () => outerAsset.onLoaded(), () => check(record.targetMap === firstMap && instance.children[0] === firstChild, 'expanded instance is not rebuilt'));
        const emitter = makeNode('native-entry'); emitter.on('expand-instance', U.expandPrefabInstanceNode);
        const expand = (node, recursively) => emitter.emit('expand-instance', node, recursively);
        const fake = (name, expanded = false) => ({ name, _objFlags: 0, uuid: name, getParent() { trace.push(name + ':parent'); return null; }, modifyParent(value) { trace.push(name + ':restore:' + (value === null)); },
            prefab: { fileId: name, instance: Object.assign(new U.PrefabInstance(), { expanded }), asset: { _doInstantiate(node) { trace.push(name + ':create:' + (node.name === name)); } } }, components: [], children: [] });
        const parent = fake('parent'), nested = fake('nested'); nested.prefab.instance.fileId = 'nested-instance'; parent.children = [nested];
        const user = { __prefab: { fileId: 'nested-component' } }; nested.components = [user];
        for (const node of [parent, nested]) {
            node.prefab.instance.propertyOverrides = [{ targetInfo: { localID: [node.name] }, propertyPath: ['value'], value: 1 }];
            Object.defineProperty(node, 'value', { set(_) { trace.push(node.name + ':property'); } });
        }
        runCase('recursive-child-before-parent', () => expand(parent, true), () => {
            check(parent.prefab.instance.expanded && nested.prefab.instance.expanded, 'recursive expanded flags');
            check(parent.prefab.instance.targetMap['nested-instance'].nested === nested && parent.prefab.instance.targetMap['nested-instance']['nested-component'] === user, 'nested maps preserve scope');
            check(trace.indexOf('nested:property') >= 0 && trace.indexOf('nested:property') < trace.indexOf('parent:property'), 'child properties apply before parent properties');
        });
        const already = fake('already', true), unexpanded = fake('descendant'); already.children = [unexpanded];
        runCase('expanded-parent-still-recurses', () => expand(already, true), () => check(unexpanded.prefab.instance.expanded, 'expanded parent recursively expands child'));
        runCase('expanded-no-recursion', () => expand(already, false));
        runCase('null-node-recursive', () => expand(null, true));
        const noInfo = { name: 'no-info', components: [], children: [fake('no-info-child')], prefab: null };
        runCase('no-instance-recurses', () => expand(noInfo, true), () => check(noInfo.children[0].prefab.instance.expanded, 'recursive node without instance'));
        const callbacks = fake('callbacks'), a = { get __prefab() { trace.push('component-info'); return { get fileId() { trace.push('component-file'); return 'component'; } }; } };
        callbacks.components = { forEach(fn) { trace.push('components-forEach:' + (this === callbacks.components) + ':' + fn.length); fn(a); } };
        callbacks.children = { forEach(fn) { trace.push('children-forEach:' + (this === callbacks.children) + ':' + fn.length); } };
        runCase('dynamic-for-each-callbacks', () => expand(callbacks, false), () => check(callbacks.prefab.instance.targetMap.component === a, 'custom component callback writes map'));
        const keyed = fake('keyed'), key = { [Symbol.toPrimitive](hint) { trace.push('key:' + hint); return 'converted'; } };
        keyed.components = [{ __prefab: { fileId: key } }];
        runCase('component-key-converted-once', () => expand(keyed, false), () => check(keyed.prefab.instance.targetMap.converted === keyed.components[0], 'converted component map key'));
        const symbol = Symbol('component'), symbolic = fake('symbolic'); symbolic.components = [{ __prefab: { fileId: symbol } }];
        runCase('symbol-map-key', () => expand(symbolic, false), () => check(symbolic.prefab.instance.targetMap[symbol] === symbolic.components[0], 'symbol map key'));
        const changing = fake('changing'), scoped = fake('scoped', true); let reads = 0;
        Object.defineProperty(scoped.prefab.instance, 'fileId', { get() { trace.push('instance-file-id'); return ++reads === 1 ? 'first' : 'second'; } }); changing.children = [scoped];
        runCase('instance-key-repeated-read', () => expand(changing, false), null, true);
        const invalidMap = fake('invalid-map'), invalidChild = fake('invalid-child', true); let invalidReads = 0;
        Object.defineProperty(invalidChild.prefab.instance, 'fileId', { get() { return ++invalidReads === 1 ? 'first' : 'second'; } });
        invalidChild.prefab.fileId = { [Symbol.toPrimitive]() { trace.push('unexpected-key-conversion'); throw failure; } }; invalidMap.children = [invalidChild];
        check(runCase('map-owner-error-before-key-conversion', () => expand(invalidMap, false), null, true).error instanceof TypeError, 'invalid map owner throws before key conversion');
        const bad = fake('bad'); bad.components = [{ get __prefab() { throw failure; } }];
        runCase('map-getter-raw-error', () => expand(bad, false), () => {}, failure); check(!bad.prefab.instance.expanded, 'mapping error does not mark expanded');
        const badEach = fake('bad-forEach'); badEach.children = { forEach() { throw failure; } };
        runCase('for-each-raw-error', () => expand(badEach, false), null, failure);
        const props = fake('properties'); props.prefab.instance.propertyOverrides = [{ targetInfo: { localID: ['properties'] }, propertyPath: ['changed'], value: 17 }];
        Object.defineProperty(props, 'changed', { set(value) { trace.push('property:' + value); } });
        runCase('property-after-map', () => expand(props, false));
        const stop = fake('property-error'); stop.prefab.instance.propertyOverrides = [{ targetInfo: { localID: ['property-error'] }, propertyPath: ['changed'], value: 17 }];
        Object.defineProperty(stop, 'changed', { set(_) { throw failure; } });
        runCase('property-error-before-expanded', () => expand(stop, false), null, failure); check(!stop.prefab.instance.expanded, 'property exception does not mark expanded');
        const order = fake('order'), fields = ['mountedChildren', 'removedComponents', 'mountedComponents', 'propertyOverrides'];
        for (const field of fields) Object.defineProperty(order.prefab.instance, field, { get() { trace.push(field); return []; } });
        runCase('mount-remove-property-order', () => expand(order, false));
        const reenter = fake('reenter'), reentrantOther = fake('reentrant-other');
        Object.defineProperty(reenter.prefab.instance, 'expanded', { configurable: true, get() { trace.push('expanded-get'); return false; }, set(value) { trace.push('expanded-set:' + value); expand(reentrantOther, false); } });
        runCase('expanded-setter-reentry', () => expand(reenter, false), () => check(reentrantOther.prefab.instance.expanded, 'reentrant instance expanded'));
        const rootArray = outerInfo.nestedPrefabInstanceRoots;
        outerInfo.nestedPrefabInstanceRoots = { forEach(fn) { trace.push('roots-callback:' + fn.length); fn(instance); } };
        runCase('nested-roots-custom-forEach', () => outerAsset.onLoaded()); outerInfo.nestedPrefabInstanceRoots = rootArray;
        const mountedInstance = makeNode('mounted-instance'); info(mountedInstance, templateAsset, 'root').instance = new U.PrefabInstance();
        const mountOuter = fake('mount-outer'); mountOuter.prefab.instance.mountedChildren = [{ targetInfo: { localID: ['mount-outer'] }, nodes: [] }];
        runCase('empty-mount-record-with-target', () => expand(mountOuter, false));
        const realMount = makeNode('real-mount-parent'), realMountInfo = info(realMount, templateAsset, 'root'); realMountInfo.instance = new U.PrefabInstance();
        realMountInfo.instance.mountedChildren = [{ targetInfo: { localID: ['child'] }, nodes: [mountedInstance] }];
        runCase('real-mounted-nested-instance', () => expand(realMount, false), () => check(realMount.children[0].children.includes(mountedInstance) && mountedInstance.children.length === 1, 'mounted nested graph expanded'));
        const removed = makeNode('removed-instance'), removedInfo = info(removed, templateAsset, 'root'); removedInfo.instance = new U.PrefabInstance(); removedInfo.instance.removedComponents = [{ localID: ['script'] }];
        runCase('real-removed-script-component', () => expand(removed, false), () => check(removed.children[0].components.length === 0, 'actual component removed'));
        const mountedComponent = new User(); componentInfo(mountedComponent, 'mounted-script');
        const added = makeNode('added-instance'), addedInfo = info(added, templateAsset, 'root'); addedInfo.instance = new U.PrefabInstance(); addedInfo.instance.mountedComponents = [{ targetInfo: { localID: ['child'] }, components: [mountedComponent] }];
        runCase('real-mounted-script-component', () => expand(added, false), () => check(added.children[0].components.includes(mountedComponent) && mountedComponent.node === added.children[0], 'actual component mounted'));
        const deep = fake('deep-map'); let cursor = deep;
        for (let index = 0; index < 5000; ++index) { const child = { prefab: null, components: [], children: [] }; cursor.children = [child]; cursor = child; }
        check(runCase('deep-map-stack-error', () => expand(deep, false), null, true).error instanceof RangeError, 'mapping stack exhaustion is a script RangeError');
        check(!deep.prefab.instance.expanded, 'deep failure does not mark expanded'); deep.children = [];
        runCase('deep-map-error-recovery', () => expand(deep, false), () => check(deep.prefab.instance.expanded, 'mapping recovers after stack exhaustion'));
        driver.action = driver.result = null; jsb.garbageCollect();
        runCase('map-after-gc', () => expand(instance, false), () => check(record.targetMap.script === instance.children[0].getComponent(User), 'map keeps wrapper identity'));
        emitter.off('expand-instance', U.expandPrefabInstanceNode);
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate(); for (const asset of assets) asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_EXPANSION ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
