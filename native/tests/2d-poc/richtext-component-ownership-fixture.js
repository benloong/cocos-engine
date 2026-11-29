function installRichTextComponentOwnershipFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('RichText component ownership'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RICHTEXT_OWNERSHIP_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [];
        check(!('getType' in cc.Sprite.prototype) && !('getFillType' in cc.Sprite.prototype), 'native initialization getters stay out of the script API');
        const marker = jsb.fileUtils.getWritablePath() + 'richtext-ownership-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const call = (name, action) => {
            observations.push(name); driver.action = action;
            check(runNativePointerCallback(driver, 'invoke', [], driver), name);
            if (driver.result.threw) throw driver.result.error;
            return driver.result.value;
        };
        const host = new cc.Node('richtext-owner'); host.active = false;
        const rich = host.addComponent(cc.RichText);
        const icon = new cc.SpriteFrame(), atlas = new cc.SpriteAtlas();
        icon.rect = new cc.Rect(0, 0, 8, 8); icon.originalSize = new cc.Size(8, 8);
        atlas.spriteFrames = { icon }; rich.imageAtlas = atlas;
        rich.fontSize = 24; rich.lineHeight = 30; rich.maxWidth = 0;
        rich.cacheMode = cc.Label.CacheMode.CHAR;
        rich.string = '<color=#ef1234><b>native</b></color><i> tail</i>';
        director.getScene().addChild(host);
        call('activate', () => { host.active = true; });
        const first = call('first-child', () => host.children[0]);
        check(first && host.children.length === 2, 'two text segment nodes');
        const label = call('first-label', () => first.getComponent(cc.Label));
        const layout = call('first-layout', () => first.getComponent(cc.UITransform));
        const components = call('first-components', () => first.getComponents(cc.Component));
        check(label instanceof cc.Label && label instanceof cc.UIRenderer && label instanceof cc.Component, 'label public inheritance');
        check(layout instanceof cc.UITransform && layout instanceof cc.Component, 'layout public inheritance');
        check(components.length === 2 && components.includes(label) && components.includes(layout), 'authoritative component query');
        check(label.node === first && layout.node === first && first.getComponent(cc.Label) === label, 'native and wrapper identity');
        const style = call('first-style', () => ({ text: label.string, size: label.fontSize, bold: label.isBold,
            color: [label.color.r, label.color.g, label.color.b, label.color.a], wrap: label.enableWrapText, overflow: label.overflow, cache: label.cacheMode }));
        check(style.text === 'native' && style.size === 24 && style.bold && !style.wrap && style.overflow === cc.Label.Overflow.NONE,
            'first exposure preserves text and layout style');
        check(JSON.stringify(style.color) === JSON.stringify([239, 18, 52, 255]), 'first exposure preserves native color: ' + JSON.stringify(style));
        check(style.cache === cc.Label.CacheMode.CHAR, 'first exposure preserves native font cache mode');
        results.push(style);
        call('disable', () => { rich.enabled = false; });
        check(!first.active && !label.enabledInHierarchy, 'segment disables with owner');
        call('deferred-text', () => { rich.string = '<color=#ef1234><b>changed</b></color><i> tail</i>'; });
        check(label.string === 'native', 'disabled layout is deferred');
        call('enable', () => { rich.enabled = true; });
        check(first.active && label.enabledInHierarchy && label.string === 'changed' && host.children[0] === first, 'enable reuses segment and applies pending text');
        call('pool', () => { rich.string = ''; });
        check(!host.children.length && cc.isValid(label) && label.node === first && !first.parent && !first.active, 'pooled node retains its component');
        call('reuse', () => { rich.string = '<b>reused</b>'; });
        const reused = call('reused-label', () => host.children[0].getComponent(cc.Label));
        check(reused && reused.string === 'reused', 'pooled component resumes');
        call('image-segment', () => { rich.string = '<img src="icon" width=8 height=8/>'; });
        const imageNode = call('image-node', () => host.children[0]);
        const sprite = call('image-sprite', () => imageNode.getComponent(cc.Sprite));
        check(sprite instanceof cc.Sprite && sprite instanceof cc.UIRenderer && sprite.node === imageNode &&
            sprite.type === cc.Sprite.Type.SLICED && sprite.sizeMode === cc.Sprite.SizeMode.CUSTOM && sprite.spriteFrame === icon,
            'image first exposure preserves native type, size mode, asset and identity');
        check(imageNode.getComponents(cc.Component).length === 2, 'image components belong to its node');
        call('destroy-owner', () => rich._destroyImmediate());
        check(!host.children.length && !cc.isValid(label) && !cc.isValid(layout) && !cc.isValid(first), 'retained node and components retire with owner: ' + JSON.stringify({ children: host.children.length, label: cc.isValid(label), layout: cc.isValid(layout), node: cc.isValid(first), nodeFlags: first._objFlags, labelFlags: label._objFlags }));
        check(!label.node && !layout.node && !first.parent, 'retired components detach');
        results.push({ segmentCount: components.length, nodeOwned: true, pooled: true, retired: true });
        driver.action = driver.result = null;
        host._destroyImmediate();
        atlas.destroy(); icon.destroy();
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('RICHTEXT_OWNERSHIP ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
