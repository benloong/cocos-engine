ccObjectLifecycleCaseNames = () => ['asset-material-effect-sharing', 'asset-material-instance-release',
    'asset-effect-registration', 'asset-payload-release'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const CCObject = cc.Object || globalThis.cc?.Object;
    const trace = [];
    cc.director.pause();
    CCObject._deferredDestroy();
    if (caseName === 'asset-material-effect-sharing') {
        const effect = cc.EffectAsset.get('builtin-unlit');
        const first = new cc.Material(), second = new cc.Material();
        first.initialize({ effectAsset: effect });
        second.initialize({ effectAsset: effect });
        if (!first.passes.length || !second.passes.length) throw Error('No real material passes');
        const peerPass = second.passes[0];
        first._onPreDestroy = () => trace.push(['before-commit', first.effectAsset === effect, first.passes.length]);
        trace.push(['initial', first.effectAsset === effect, second.effectAsset === effect, first.passes[0] !== peerPass]);
        trace.push(['request', first.destroy(), first.destroy(), first.effectAsset === effect, first.passes.length]);
        CCObject._deferredDestroy();
        trace.push(['commit', first.effectAsset == null, cc.isValid(first), second.effectAsset === effect,
            second.passes[0] === peerPass, cc.isValid(effect, true)]);
        second.destroy();
    } else if (caseName === 'asset-material-instance-release') {
        const node = new cc.Node('Material instance owner');
        cc.director.getScene().addChild(node);
        const owner = node.addComponent(cc.Sprite);
        const parent = new cc.Material();
        parent.initialize({ effectName: 'builtin-unlit' });
        const parentPass = parent.passes[0];
        owner.setSharedMaterial(parent, 0);
        const instance = owner.getMaterialInstance(0);
        if (!instance?.passes.length || !parentPass) throw Error('Could not create a material instance with real passes');
        trace.push(['initial', instance.parent === parent, instance.passes[0] !== parentPass]);
        trace.push(['released', instance.destroy(), instance.destroy(), instance.passes.length, cc.isValid(instance, true)]);
        CCObject._deferredDestroy();
        trace.push(['flush', instance.parent === parent, cc.isValid(instance, true), parent.passes[0] === parentPass,
            cc.isValid(parent.effectAsset, true)]);
        node.destroy();
        parent.destroy();
    } else if (caseName === 'asset-effect-registration') {
        const first = new cc.EffectAsset(), replacement = new cc.EffectAsset();
        const name = 'r4-shared-effect-name';
        const register = effect => (cc.EffectAsset.register ?? cc.EffectAsset.cpp_keyword_register).call(cc.EffectAsset, effect);
        first.name = replacement.name = name;
        first._uuid = 'r4-first-effect-id';
        replacement._uuid = 'r4-replacement-effect-id';
        register(first);
        trace.push(['first', cc.EffectAsset.get(name) === first, cc.EffectAsset.get(first._uuid) === first]);
        register(replacement);
        trace.push(['replace', cc.EffectAsset.get(name) === replacement, cc.EffectAsset.get(first._uuid) == null]);
        trace.push(['request-first', first.destroy(), cc.EffectAsset.get(name) === replacement]);
        CCObject._deferredDestroy();
        trace.push(['commit-first', cc.EffectAsset.get(name) === replacement, cc.isValid(replacement)]);
        trace.push(['request-replacement', replacement.destroy(), replacement.destroy(), cc.EffectAsset.get(name) == null]);
        const payload = new cc.EffectAsset();
        payload.initDefault();
        const techniques = payload.techniques, shaders = payload.shaders;
        if (!techniques?.length || !shaders?.length) throw Error('Effect payload was not initialized');
        payload.destroy();
        trace.push(['payload-request', !!payload.techniques?.length, !!payload.shaders?.length]);
        CCObject._deferredDestroy();
        trace.push(['payload-commit', !payload.techniques?.length, !payload.shaders?.length, !!techniques.length, !!shaders.length]);
    } else {
        const bytes = new Uint8Array([7, 8, 9]);
        const buffer = new cc.BufferAsset(), text = new cc.TextAsset(), json = new cc.JsonAsset();
        buffer._nativeAsset = bytes.buffer;
        text.text = 'content';
        const jsonValue = { value: 'content' };
        json.json = jsonValue;
        const sceneAsset = new cc.SceneAsset(), scene = new cc.Scene();
        sceneAsset.scene = scene;
        const contents = () => [buffer._nativeAsset === bytes.buffer, text.text, json.json === jsonValue, sceneAsset.scene === scene];
        buffer._onPreDestroy = () => trace.push(['buffer-hook', buffer._nativeAsset === bytes.buffer]);
        trace.push(['initial', ...contents()]);
        trace.push(['request', buffer.destroy(), text.destroy(), json.destroy(), sceneAsset.destroy(), ...contents()]);
        CCObject._deferredDestroy();
        trace.push(['commit', buffer._nativeAsset == null, text.text, json.json == null, sceneAsset.scene == null,
            [...bytes], jsonValue.value, cc.isValid(scene, true)]);
        scene.destroy();
    }
    CCObject._deferredDestroy();
    return { case: caseName, status: 'observed', trace, states: {} };
};
