function installPrefabTargetOverridesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Prefab target overrides'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PREFAB_TARGET_OVERRIDES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const mark = jsb.fileUtils.getWritablePath() + 'prefab-target-overrides-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        const observations = [], results = [], trace = [], failure = Symbol('target override failure'), nodes = []; director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const asset = new cc.Prefab(), root = new cc.Node('override-root'), source = new cc.Node('source'), targetRoot = new cc.Node('target-root'), target = new cc.Node('target');
        nodes.push(root, source, targetRoot, target); asset.data = root;
        const info = node => { const value = new cc.cclegacy._PrefabInfo(); value.root = node; value.asset = asset; node._prefab = value; return value; };
        const rootInfo = info(root), sourceInfo = info(source), targetInfo = info(targetRoot);
        targetInfo.instance = { targetMap: { nested: { destination: target } } };
        source.payload = { peer: null };
        class User extends cc.Component { constructor() { super(); this.peer = null; } }
        cc._decorator.ccclass('TargetOverrideUser')(User); const component = source.addComponent(User);
        const entry = (owner = source, path = ['payload', 'peer'], id = ['nested', 'destination']) => ({ source: owner, sourceInfo: null, target: targetRoot, targetInfo: { localID: id }, propertyPath: path });
        const test = (name, entries, verify, expectedError) => {
            rootInfo.targetOverrides = entries; trace.length = 0;
            const outcome = attempt(name, () => asset.onLoaded());
            if (expectedError) check(outcome.threw && (expectedError === true || outcome.error === expectedError), name + ' raw error');
            else { if (outcome.threw) throw outcome.error; if (verify) verify(); }
            results.push({ name, error: outcome.threw ? outcome.error === failure ? 'symbol' : outcome.error.name : null, trace: trace.slice() });
        };
        test('node-reference', [entry()], () => check(source.payload.peer === target, 'real cross-node target'));
        test('script-component-reference', [entry(component, ['peer'])], () => check(component.peer === target, 'real ScriptComponent target'));
        sourceInfo.instance = { targetMap: { script: component } }; component.peer = null;
        const resolved = entry(source, ['peer']); resolved.sourceInfo = { localID: ['script'] };
        test('source-instance-reference', [resolved], () => check(component.peer === target, 'source instance target map'));
        const targetMap = targetInfo.instance.targetMap;
        const lengthID = { get length() { trace.push('id-length'); return 2; }, get 0() { trace.push('id-0'); return 'nested'; }, get 1() { trace.push('id-1'); return 'destination'; } };
        test('arraylike-local-id', [entry(source, ['payload', 'peer'], lengthID)]);
        test('empty-local-id', [entry(source, ['mapPeer'], [])], () => check(source.mapPeer === targetMap, 'empty id returns whole map'));
        test('missing-local-id', [entry(source, ['skipped'], ['missing', 'destination'])], () => check(!('skipped' in source), 'missing map path skipped'));
        test('null-local-id', [entry(source, ['skipped'], null)]);
        for (const [index, value] of [undefined, null, false, 0, '', NaN].entries()) {
            const item = entry(); item.source = value;
            Object.defineProperty(item, 'targetInfo', { get() { throw Error('targetInfo must not be read'); } });
            test('falsy-source-' + index, [item]);
        }
        const missingInfo = entry(); missingInfo.targetInfo = null; test('missing-target-info', [missingInfo]);
        const missingTarget = entry(); missingTarget.target = null; test('missing-target-instance', [missingTarget]);
        const missingSource = entry(source, ['skipped']); missingSource.sourceInfo = { localID: ['missing'] };
        test('missing-source-map-entry', [missingSource]);
        const fallback = entry(source, ['payload', 'peer']); fallback.sourceInfo = { localID: ['missing'] }; sourceInfo.instance = null;
        test('source-without-instance-fallback', [fallback], () => check(source.payload.peer === target, 'original source fallback'));
        const dynamicMap = { get targetMap() { trace.push('target-map'); return targetMap; } }; targetInfo.instance = dynamicMap;
        test('target-map-repeated-get', [entry()]); targetInfo.instance = { targetMap };
        sourceInfo.instance = { get targetMap() { trace.push('source-map'); return { script: component }; } };
        test('source-map-repeated-get', [resolved]);
        const outer = entry(); Object.defineProperty(outer, 'source', { get() { trace.push('source'); return source; } }); outer.sourceInfo = { localID: ['script'] };
        test('source-repeated-get', [outer]);
        const path = { slice() { trace.push('slice:' + (this === path)); return { get length() { trace.push('path-length'); return 1; }, pop() { trace.push('pop'); return 'directPeer'; }, 0: 'payload' }; } };
        test('custom-slice-pop', [entry(source, path)], () => check(source.payload.directPeer === target, 'dynamic slice/pop'));
        const slot = { set peer(value) { trace.push('setter:' + (value === target)); } };
        Object.defineProperty(source, 'slot', { configurable: true, get() { trace.push('owner-getter'); return slot; } });
        test('owner-getter-and-setter', [entry(source, ['slot', 'peer'])]);
        test('falsy-intermediate-owner', [entry({ slot: false }, ['slot', 'peer'])]);
        test('empty-property-path', [entry(source, [])]);
        test('falsy-final-key-stops-whole-list', [entry(source, ['']), entry({ set peer(_) { throw Error('must stop'); } }, ['peer'])]);
        const symbol = Symbol('peer'); test('symbol-property-key', [entry(source, [symbol])], () => check(source[symbol] === target, 'symbol key identity'));
        const converted = { [Symbol.toPrimitive](hint) { trace.push('property-key:' + hint); return 'convertedPeer'; } };
        test('converted-property-key', [entry(source, [converted])], () => check(source.convertedPeer === target, 'property key conversion'));
        const badID = { length: 1, get 0() { throw failure; } }; test('local-id-raw-error', [entry(source, ['payload'], badID)], null, failure);
        const badOwner = { get slot() { throw failure; } }; test('owner-getter-raw-error', [entry(badOwner, ['slot', 'peer'])], null, failure);
        const badSetter = { set peer(_) { throw failure; } }; test('setter-raw-error', [entry(badSetter, ['peer'])], null, failure);
        test('strict-frozen-owner', [entry(Object.freeze({}), ['peer'])], null, true);
        const badSlice = { slice() { throw failure; } }; test('slice-raw-error', [entry(source, badSlice)], null, failure);
        let following = false; const stop = { set peer(_) { throw failure; } }, follow = { set peer(_) { following = true; } };
        test('error-stops-next-override', [entry(stop, ['peer']), entry(follow, ['peer'])], () => {}, failure); check(!following, 'no next override after error');
        const changing = [entry(source, ['firstPeer']), entry({ set peer(_) { throw Error('removed entry'); } }, ['peer'])];
        Object.defineProperty(source, 'firstPeer', { configurable: true, set(value) { trace.push('shrink:' + (value === target)); changing.length = 1; } });
        test('list-length-rechecked', changing);
        const nestedAsset = new cc.Prefab(), nestedRoot = new cc.Node('reentrant-root'); nodes.push(nestedRoot); nestedAsset.data = nestedRoot;
        const nestedInfo = info(nestedRoot); nestedInfo.targetOverrides = [entry(component, ['peer'])];
        const reentrant = { set peer(value) { trace.push('reentrant-enter'); nestedAsset.onLoaded(); trace.push('reentrant-exit:' + (value === target)); } };
        test('reentrant-on-loaded', [entry(reentrant, ['peer'])]); nestedAsset.destroy();
        driver.action = driver.result = null; jsb.garbageCollect();
        test('after-gc', [entry(component, ['peer'])], () => check(component.peer === target, 'target identity after GC'));
        for (const node of nodes) if (cc.isValid(node)) node._destroyImmediate(); asset.destroy(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile); console.log('PREFAB_TARGET_OVERRIDES ' + JSON.stringify({ sampleFile }));
        if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
