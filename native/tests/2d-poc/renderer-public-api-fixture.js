function installRendererPublicAPIFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Renderer public API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RENDERER_PUBLIC_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], nodes = [], assets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'renderer-public-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action;
            check(runNativePointerCallback(driver, 'invoke', [], driver), name);
            return driver.result;
        };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const make = name => {
            const node = new cc.Node('API-' + name); node.active = false; nodes.push(node);
            return node.addComponent(cc[name]);
        };
        const sprite = make('Sprite'), label = make('Label'), graphics = make('Graphics'), rich = make('RichText'), mask = make('Mask');
        // Inventory is diagnostic: a native-looking function alone never proves
        // that its execution avoids engine scripts. Measured calls below do that.
        const inventory = {};
        for (const name of ['Sprite', 'Label', 'Graphics', 'RichText', 'Mask', 'UIRenderer']) {
            const rows = [];
            for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(cc[name].prototype))) {
                if (key.startsWith('_') || key === 'constructor') continue;
                for (const slot of ['value', 'get', 'set']) if (typeof descriptor[slot] === 'function')
                    rows.push({ key, slot, native: Function.prototype.toString.call(descriptor[slot]).includes('[native code]') });
            }
            inventory[name] = rows;
        }
        const property = (name, receiver, key, input, expected = input) => {
            call(name + '-set', () => { receiver[key] = input; });
            const value = call(name + '-get', () => receiver[key]);
            check(Object.is(value, expected), name + ' value');
            results.push({ name, value: typeof value === 'object' ? 'identity' : value });
        };
        property('sprite-trim', sprite, 'trim', false);
        property('sprite-grayscale', sprite, 'grayscale', true);
        property('sprite-type', sprite, 'type', cc.Sprite.Type.FILLED);
        property('sprite-fillType', sprite, 'fillType', cc.Sprite.FillType.RADIAL);
        property('sprite-fillStart-clamp', sprite, 'fillStart', 2, 1);
        property('sprite-fillRange-clamp', sprite, 'fillRange', -2, -1);
        property('sprite-sizeMode', sprite, 'sizeMode', cc.Sprite.SizeMode.CUSTOM);
        property('sprite-srcBlendFactor', sprite, 'srcBlendFactor', cc.gfx.BlendFactor.ONE);
        property('sprite-dstBlendFactor', sprite, 'dstBlendFactor', cc.gfx.BlendFactor.ZERO);
        const center = call('sprite-fillCenter-get', () => sprite.fillCenter);
        call('sprite-fillCenter-set', () => { sprite.fillCenter = new cc.Vec2(0.25, 0.75); });
        check(sprite.fillCenter === center && center.x === 0.25 && center.y === 0.75, 'center view identity');
        const frame = call('asset-spriteFrame-new', () => new cc.SpriteFrame()); assets.push(frame);
        property('sprite-frame', sprite, 'spriteFrame', frame);
        property('sprite-frame-same', sprite, 'spriteFrame', frame);
        const atlas = call('asset-spriteAtlas-new', () => new cc.SpriteAtlas()); assets.push(atlas);
        property('sprite-atlas', sprite, 'spriteAtlas', atlas);
        const selected = atlas.getSpriteFrame, sentinel = Symbol('atlas callback');
        atlas.getSpriteFrame = function (name) { check(name === 'selected', 'atlas name'); return frame; };
        call('sprite-atlas-selected', () => sprite.changeSpriteFrameFromAtlas('selected'));
        check(sprite.spriteFrame === frame, 'selected frame');
        atlas.getSpriteFrame = function () { throw sentinel; };
        check(attempt('sprite-atlas-error', () => sprite.changeSpriteFrameFromAtlas('selected')).error === sentinel, 'atlas raw error');
        atlas.getSpriteFrame = selected;
        property('label-string', label, 'string', 'native API');
        property('label-fontSize', label, 'fontSize', 24);
        property('label-lineHeight', label, 'lineHeight', 30);
        property('label-fontFamily', label, 'fontFamily', 'Arial');
        property('label-systemFont', label, 'useSystemFont', true);
        property('label-cacheMode', label, 'cacheMode', cc.Label.CacheMode.CHAR);
        const offset = call('label-shadowOffset-get', () => label.shadowOffset);
        call('label-shadowOffset-set', () => { label.shadowOffset = new cc.Vec2(3, 5); });
        check(label.shadowOffset === offset && offset.x === 3 && offset.y === 5, 'shadow view identity');
        call('label-updateRenderData', () => label.updateRenderData(true));
        property('graphics-lineWidth', graphics, 'lineWidth', 3);
        property('graphics-lineJoin', graphics, 'lineJoin', cc.Graphics.LineJoin.ROUND);
        property('graphics-lineCap', graphics, 'lineCap', cc.Graphics.LineCap.ROUND);
        property('graphics-miterLimit', graphics, 'miterLimit', 8);
        for (const [method, args] of [['clear', []], ['moveTo', [0, 0]], ['lineTo', [12, 0]], ['lineTo', [12, 12]], ['close', []],
            ['rect', [2, 3, 5, 7]], ['fillRect', [2, 3, 5, 7]], ['circle', [8, 8, 3]], ['ellipse', [8, 8, 3, 2]],
            ['roundRect', [2, 3, 8, 9, 2]], ['arc', [8, 8, 3, 0, Math.PI, false]], ['bezierCurveTo', [1, 2, 3, 4, 5, 6]],
            ['quadraticCurveTo', [1, 2, 3, 4]], ['stroke', []], ['fill', []], ['clear', []]]) {
            call('graphics-' + method + '-' + observations.length, () => graphics[method](...args));
        }
        property('rich-string', rich, 'string', '<b>Native API</b>');
        property('rich-fontSize', rich, 'fontSize', 23);
        property('rich-lineHeight', rich, 'lineHeight', 29);
        property('rich-maxWidth', rich, 'maxWidth', 120);
        property('rich-fontFamily', rich, 'fontFamily', 'Arial');
        property('rich-handleTouchEvent', rich, 'handleTouchEvent', false);
        property('mask-inverted', mask, 'inverted', true);
        property('mask-alphaThreshold', mask, 'alphaThreshold', 0.5);
        driver.action = driver.result = null;
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        for (const asset of assets) asset.destroy();
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, inventory }), sampleFile);
        console.log('RENDERER_PUBLIC ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
