function installPrefabOperationsFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab operations'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_OPERATIONS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'prefab-operations-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('operation failure'), U = cc.Prefab._utils; director.pause();
        const emitter = new cc.Node('operations-entry');
        for (const [name, fn] of [['children', U.applyMountedChildren], ['components', U.applyMountedComponents], ['remove', U.applyRemovedComponents], ['properties', U.applyPropertyOverrides]]) emitter.on(name, fn);
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const test = (name, kind, records, map, verify, expected) => {
            trace.length = 0; const result = attempt(name, () => emitter.emit(kind, null, records, map)), observed = trace.slice();
            if (expected) check(result.threw && (expected === true || result.error === expected), name + ' raw error');
            else { if (result.threw) throw result.error; if (verify) verify(); }
            results.push({ name, error: result.threw ? result.error === failure ? 'symbol' : result.error.name : null, trace: observed }); return result;
        };
        const property = (path, value, localID = ['target']) => ({ targetInfo: { localID }, propertyPath: path, value });
        const target = { scalar: 0, slot: { peer: 0 }, array: [0, 1, 2] }, map = { target };
        test('scalar-and-path', 'properties', [property(['scalar'], 17), property(['slot', 'peer'], 19)], map, () => check(target.scalar === 17 && target.slot.peer === 19, 'actual property writes'));
        const key = { [Symbol.toPrimitive](hint) { trace.push('key:' + hint); return 'peer'; } }, keyed = { get peer() { trace.push('read-peer'); return 0; }, set peer(value) { trace.push('write-peer:' + value); } };
        const valueEntry = property([key], 23); Object.defineProperty(valueEntry, 'value', { get() { trace.push('value'); return 23; } });
        test('key-before-value-getter', 'properties', [valueEntry], { target: keyed });
        let selectedKey = 'first'; const mutableKey = { [Symbol.toPrimitive]() { trace.push('key:' + selectedKey); return selectedKey; } }, mutatedOwner = { first: 0, second: 0 };
        const mutatingValue = property([mutableKey], 1); Object.defineProperty(mutatingValue, 'value', { get() { trace.push('value-changes-key'); selectedKey = 'second'; return 61; } });
        test('value-getter-changes-final-key', 'properties', [mutatingValue], { target: mutatedOwner }, () => check(mutatedOwner.first === 0 && mutatedOwner.second === 61, 'final key conversion follows value getter'));
        const symbol = Symbol('property'); test('symbol-property', 'properties', [property([symbol], 29)], map, () => check(target[symbol] === 29, 'symbol property'));
        for (const [index, name] of ['1', '3', '-1', '1tail', '1.5', 'invalid', '', 0].entries()) {
            target.array = [0, 1, 2];
            test('array-index-' + index, 'properties', [property(['array', name], 41)], map, () => { results.push({ name: 'array-result-' + index, values: target.array.slice(), own: Object.getOwnPropertyNames(target.array).map(key => [key, target.array[key]]) }); });
        }
        test('array-length', 'properties', [property(['array', 'length'], 1)], map, () => check(target.array.length === 1, 'array length written'));
        check(test('array-symbol-error', 'properties', [property(['array', symbol], 3)], map, null, true).error instanceof TypeError, 'parseInt Symbol throws');
        const vector = new cc.Vec2(2, 3); target.vector = vector;
        test('value-type-set-retains-identity', 'properties', [property(['vector'], { x: 7, y: 8 })], map, () => check(target.vector === vector && vector.x === 7 && vector.y === 8, 'ValueType.set used'));
        let vectorReads = 0; const replacement = { set(value) { trace.push('replacement-set:' + (this === replacement) + ':' + value.x); } };
        const changingVector = { get vector() { trace.push('vector'); return ++vectorReads === 1 ? vector : replacement; } };
        test('value-type-second-read', 'properties', [property(['vector'], { x: 11 })], { target: changingVector });
        const hasInstance = Object.getOwnPropertyDescriptor(cc.ValueType, Symbol.hasInstance), customValue = { marker: true, set(value) { trace.push('custom-set:' + value); } };
        Object.defineProperty(cc.ValueType, Symbol.hasInstance, { configurable: true, value(value) { trace.push('has-instance:' + (this === cc.ValueType)); return value === customValue; } });
        try { test('custom-has-instance', 'properties', [property(['value'], 13)], { target: { value: customValue } }); }
        finally { if (hasInstance) Object.defineProperty(cc.ValueType, Symbol.hasInstance, hasInstance); else delete cc.ValueType[Symbol.hasInstance]; }
        const arrayDescriptor = Object.getOwnPropertyDescriptor(Array, 'isArray'), number = globalThis.Number;
        Object.defineProperty(Array, 'isArray', { configurable: true, get() { trace.push('isArray-get'); return function (value) { trace.push('isArray-call:' + (this === Array)); return true; }; } });
        try {
            globalThis.Number = { parseInt(value) { trace.push('parse:' + value); globalThis.Number = { isInteger(index) { trace.push('integer:' + index); return {}; } }; return '1'; } };
            const fakeArray = { length: 3, set slot(value) { trace.push('array-like-write:' + value); } };
            test('dynamic-array-and-number-methods', 'properties', [property(['slot'], 31)], { target: fakeArray });
        } finally { Object.defineProperty(Array, 'isArray', arrayDescriptor); globalThis.Number = number; }
        const skippedValue = property(['slot', 'peer'], 1); Object.defineProperty(skippedValue, 'value', { get() { throw Error('must skip value'); } });
        test('falsy-intermediate-owner', 'properties', [skippedValue], { target: { slot: false } });
        test('empty-and-falsy-path-continue', 'properties', [property([], 1), property([''], 1), property(['scalar'], 47)], map, () => check(target.scalar === 47, 'falsy last key continues'));
        const repeated = property(['scalar'], 51); Object.defineProperty(repeated, 'targetInfo', { get() { trace.push('targetInfo'); return { localID: ['target'] }; } });
        test('target-info-repeated-read', 'properties', [repeated], map);
        let lengths = 0; const emptying = { get length() { trace.push('length'); return ++lengths === 1 ? 1 : 0; }, get 0() { throw Error('must not read first entry'); } };
        test('property-initial-length-and-loop', 'properties', emptying, map);
        check(test('property-undefined-list-error', 'properties', undefined, map, null, true).error instanceof TypeError, 'undefined property list throws');
        const badValue = property(['scalar'], 1); Object.defineProperty(badValue, 'value', { get() { throw failure; } }); test('value-getter-raw-error', 'properties', [badValue], map, null, failure);
        const badSetter = { set scalar(_) { throw failure; } }; test('property-setter-raw-error', 'properties', [property(['scalar'], 1)], { target: badSetter }, null, failure);
        const child = { prefab: { fileId: 'child' }, components: [], children: [], modifyParent(parent) { trace.push('parent:' + (parent === parentNode)); this.parent = parent; }, set siblingIndex(index) { trace.push('sibling:' + index); } };
        const parentNode = { children: [] }, childEntry = { targetInfo: { localID: ['scope', 'target'] }, nodes: [child] }, childMap = { scope: { target: parentNode } };
        test('mounted-child-map-scope-and-parent', 'children', [childEntry], childMap, () => check(parentNode.children[0] === child && child.parent === parentNode && childMap.scope.child === child, 'actual child and scope mapping'));
        test('duplicate-mounted-child-skips', 'children', [childEntry], childMap);
        const partialParent = { children: [] }, partial = { modifyParent() { trace.push('parent-error'); throw failure; } };
        test('parent-error-after-push', 'children', [{ targetInfo: { localID: ['target'] }, nodes: [partial] }], { target: partialParent }, null, failure); check(partialParent.children[0] === partial, 'push remains visible before parent error');
        const siblingParent = { children: [] }, sibling = { prefab: { fileId: 'sibling' }, components: [], children: [], modifyParent() {}, set siblingIndex(_) { throw failure; } }, siblingMap = { target: siblingParent };
        test('sibling-error-after-map', 'children', [{ targetInfo: { localID: ['target'] }, nodes: [sibling] }], siblingMap, null, failure); check(siblingMap.sibling === sibling, 'mapping remains before sibling setter error');
        const skipping = { children: { includes(value) { trace.push('includes:' + (value === child)); return {}; } } };
        test('custom-includes-truthy-result', 'children', [{ targetInfo: { localID: ['target'] }, nodes: [child] }], { target: skipping });
        const mounted = { set node(value) { trace.push('set-node:' + (value === componentOwner)); } }, writable = { push(value) { trace.push('push:' + (this === writable) + ':' + (value === mounted)); } }, componentOwner = { getWritableComponents() { trace.push('writable:' + (this === componentOwner)); return writable; } };
        test('mounted-component-set-before-push', 'components', [{ targetInfo: { localID: ['target'] }, components: [null, mounted] }], { target: componentOwner });
        const failingComponent = { set node(_) { throw failure; } };
        test('component-node-setter-error', 'components', [{ targetInfo: { localID: ['target'] }, components: [failingComponent] }], { target: componentOwner }, null, failure);
        const assigned = {}, failingOwner = { getWritableComponents() { return { push() { throw failure; } }; } };
        test('component-push-error-after-node', 'components', [{ targetInfo: { localID: ['target'] }, components: [assigned] }], { target: failingOwner }, null, failure); check(assigned.node === failingOwner, 'node assignment remains before push error');
        const index = { valueOf() { trace.push('index-conversion'); return 0; } }, list = { indexOf(value) { trace.push('indexOf:' + (value === removed)); return index; } }, removed = { get node() { trace.push('node'); return removedOwner; } }, removedOwner = { components: list, getWritableComponents() { trace.push('remove-writable'); return { splice(value, count) { trace.push('splice:' + (value === index) + ':' + count); } }; } };
        test('remove-node-reads-and-raw-index', 'remove', [{ localID: ['component'] }], { component: removed });
        const absent = { node: { components: { indexOf() { trace.push('index-missing'); return -1; } }, getWritableComponents() { throw Error('must not get writable components'); } } };
        test('missing-component-index-skips', 'remove', [{ localID: ['component'] }], { component: absent });
        test('falsy-and-missing-records', 'children', [null, {}, { targetInfo: { localID: ['missing'] } }], {});
        test('null-mount-list', 'components', null, {}); test('null-remove-list', 'remove', null, {});
        driver.action = driver.result = null; jsb.garbageCollect();
        test('property-after-gc', 'properties', [property(['scalar'], 59)], map, () => check(target.scalar === 59, 'after GC'));
        for (const [name, fn] of [['children', U.applyMountedChildren], ['components', U.applyMountedComponents], ['remove', U.applyRemovedComponents], ['properties', U.applyPropertyOverrides]]) emitter.off(name, fn);
        emitter._destroyImmediate(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_OPERATIONS ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
