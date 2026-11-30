function installNodeCloneBridgeFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Native graph clone'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_CLONE_BRIDGE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], nodes = [], assets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'clone-bridge-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const raw = Symbol('user clone failure'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const host = new cc.Node('native template'); host.active = false; nodes.push(host);
        host.setPosition(13, 17, 19); host.setScale(2, 3, 1);
        const layout = host.addComponent(cc.UITransform); layout.setContentSize(160, 90); layout.setAnchorPoint(0.2, 0.8);
        const opacity = host.addComponent(cc.UIOpacity); opacity.opacity = 117;
        const add = type => { const node = new cc.Node(type.name); host.addChild(node); node.addComponent(cc.UITransform); return node.addComponent(type); };
        const sprite = add(cc.Sprite); sprite.color = new cc.Color(3, 7, 19, 111); sprite.enabled = false;
        const label = add(cc.Label); label.string = 'native configuration'; label.fontSize = 31; label.spacingX = 3;
        const graphics = add(cc.Graphics); graphics.lineWidth = 9;
        const mask = add(cc.Mask); mask.type = cc.Mask.Type.ELLIPSE;
        const rich = add(cc.RichText); rich.string = '<b>native clone</b>'; rich.fontSize = 24;
        const widget = add(cc.Widget); widget.target = host; widget.isAlignLeft = true; widget.left = 12;
        const button = add(cc.Button); button.target = sprite.node; button.zoomScale = 1.7;
        const toggle = add(cc.Toggle); toggle.checkMark = sprite; toggle.isChecked = false;
        const container = add(cc.ToggleContainer); container.allowSwitchOff = true;
        const camera = add(cc.Camera); camera.fov = 61;
        const canvas = host.addComponent(cc.Canvas); canvas.cameraComponent = camera; canvas.alignCanvasWithScreen = false;
        const copy = call('builtins-clone', () => cc.instantiate(host)); nodes.push(copy);
        const find = type => copy.getComponentsInChildren(type).find(item => item.constructor === type);
        check(copy !== host && copy.parent === null && !copy.active && !copy.activeInHierarchy && copy.position.equals(host.position), 'node configuration and inactive topology');
        check(copy.getComponent(cc.UITransform).width === 160 && copy.getComponent(cc.UIOpacity).opacity === 117, 'layout and opacity');
        check(find(cc.Sprite).color.equals(sprite.color) && !find(cc.Sprite).enabled, 'sprite configuration');
        check(find(cc.Label).string === label.string && find(cc.Label).fontSize === 31 && find(cc.Graphics).lineWidth === 9 && find(cc.RichText).fontSize === 24, 'renderers copied');
        check(find(cc.Mask).type === mask.type && find(cc.Widget).target === copy && find(cc.Button).target === find(cc.Sprite).node, 'mask and node references');
        check(find(cc.Toggle).checkMark === find(cc.Sprite) && !find(cc.Toggle).isChecked && find(cc.ToggleContainer).allowSwitchOff, 'component references');
        check(copy.getComponent(cc.Canvas).cameraComponent === find(cc.Camera) && find(cc.Camera).fov === 61, 'Canvas and Camera references');
        results.push({ name: 'builtins' });
        const frame = new cc.SpriteFrame(), material = new cc.Material(), font = new cc.BitmapFont(), richFont = new cc.TTFFont(), atlas = new cc.SpriteAtlas(); assets.push(frame, material, font, richFont, atlas);
        sprite.spriteFrame = frame; sprite.customMaterial = material; label.font = font;
        sprite._atlas = atlas;
        label.outlineColor = new cc.Color(9, 17, 31, 127); label.shadowColor = new cc.Color(11, 19, 37, 131); label.shadowOffset = new cc.Vec2(5, 7);
        rich.font = richFont; rich.imageAtlas = atlas;
        const assetClone = call('assets-and-label-style', () => cc.instantiate(host)); nodes.push(assetClone);
        const assetSprite = assetClone.getComponentsInChildren(cc.Sprite).find(item => item.constructor === cc.Sprite);
        const assetLabel = assetClone.getComponentsInChildren(cc.Label)[0];
        check(assetSprite.spriteFrame === frame && assetSprite.spriteAtlas === atlas && assetSprite.customMaterial === material && assetLabel.font === font && !assetLabel.useSystemFont, 'shared native asset identities ' + JSON.stringify({ frame: assetSprite.spriteFrame === frame, atlas: assetSprite.spriteAtlas === atlas, material: assetSprite.customMaterial === material, font: assetLabel.font === font, system: assetLabel.useSystemFont }));
        check(assetLabel.outlineColor.equals(label.outlineColor) && assetLabel.shadowColor.equals(label.shadowColor) && assetLabel.shadowOffset.equals(label.shadowOffset), 'Label serialized style views reflect native copied state');
        const assetRich = assetClone.getComponentsInChildren(cc.RichText)[0];
        check(assetRich.font === richFont && assetRich.imageAtlas === atlas, 'RichText font and atlas identities');
        results.push({ name: 'assets' });
        let constructed = 0, loaded = 0, enabled = 0, disabled = 0, destroyed = 0, failConstructor = false, nested = false, nestedResult;
        const events = [];
        class User extends cc.Component {
            constructor() { super(); ++constructed; this.a = null; this.b = null; this.peer = null; this.external = null; if (failConstructor) throw raw; if (nested) nestedResult = cc.instantiate(copy); }
            onLoad() { ++loaded; }
            onEnable() { ++enabled; }
            onDisable() { ++disabled; }
            onDestroy() { ++destroyed; }
            clicked(event, data) { events.push({ receiver: this, event, data }); }
        }
        for (const name of ['a', 'b', 'peer', 'external']) cc._decorator.property()(User.prototype, name);
        cc._decorator.ccclass('NativeCloneBridgeUser')(User);
        const user = host.addComponent(User), external = new cc.Node('external'); nodes.push(external);
        const bag = { owner: host, renderer: sprite }; bag.self = bag;
        user.a = user.b = bag; user.peer = sprite.node; user.external = external;
        const before = constructed;
        const mixed = call('mixed-clone', () => cc.instantiate(host)); nodes.push(mixed);
        const script = mixed.getComponent(User);
        check(constructed === before + 1 && loaded === 0 && mixed.getComponents(User).length === 1, 'one actual user construction and one native array identity');
        check(script.a === script.b && script.a !== bag && script.a.self === script.a && script.a.owner === mixed,
            'shared object and cyclic references ' + JSON.stringify({ shared: script.a === script.b, fresh: script.a !== bag, cycle: script.a?.self === script.a, owner: script.a?.owner === mixed, a: script.a !== null, b: script.b !== null }));
        check(script.peer === script.a.renderer.node && script.a.renderer !== sprite && script.external === external && script.node === mixed, 'internal and external references');
        results.push({ name: 'mixed' });
        const handler = new cc.Component.EventHandler(); handler.target = host; handler.component = 'NativeCloneBridgeUser'; handler.handler = 'clicked'; handler.customEventData = 'clone';
        button.clickEvents.push(handler); container.checkEvents.push(handler);
        const callbackClone = call('callback-metadata', () => cc.instantiate(host)); nodes.push(callbackClone);
        const callbackButton = callbackClone.getComponentsInChildren(cc.Button).find(item => item.constructor === cc.Button);
        const callbackContainer = callbackClone.getComponentsInChildren(cc.ToggleContainer)[0];
        check(callbackButton.clickEvents[0] !== handler && callbackButton.clickEvents[0] === callbackContainer.checkEvents[0] && callbackButton.clickEvents[0].target === callbackClone, 'serialized callback sharing and target remapping');
        call('callback-delivery', () => cc.Component.EventHandler.emitEvents(callbackButton.clickEvents, 'event'));
        check(events.length === 1 && events[0].receiver === callbackClone.getComponent(User) && events[0].event === 'event' && events[0].data === 'clone', 'cloned handler reaches cloned user component ' + JSON.stringify({ count: events.length, receiver: events[0]?.receiver === callbackClone.getComponent(User), event: events[0]?.event, data: events[0]?.data, component: callbackButton.clickEvents[0].component, handler: callbackButton.clickEvents[0].handler }));
        results.push({ name: 'callbacks' });
        nested = true; const reentrant = call('reentrant-constructor', () => cc.instantiate(host)); nested = false;
        nodes.push(reentrant, nestedResult);
        check(reentrant.getComponent(User).a.owner === reentrant && nestedResult !== copy && nestedResult.parent === null, 'nested contexts remain independent');
        results.push({ name: 'reentrant' });
        failConstructor = true;
        const cloning = cc.game._isCloning;
        check(attempt('user-constructor-error', () => cc.instantiate(host)).error === raw, 'original constructor exception'); failConstructor = false;
        if (native) check(cc.game._isCloning === cloning, 'constructor error restores clone state');
        Object.defineProperty(user, 'a', { configurable: true, enumerable: true, get() { throw raw; } });
        check(attempt('user-getter-error', () => cc.instantiate(host)).error === raw, 'original payload getter exception');
        if (native) check(cc.game._isCloning === cloning, 'payload error restores clone state');
        Object.defineProperty(user, 'a', { configurable: true, enumerable: true, writable: true, value: bag });
        const recovered = call('after-errors', () => cc.instantiate(host)); nodes.push(recovered);
        check(recovered.getComponent(User).a.owner === recovered && user.node === host, 'failed operations preserve source and release clone context');
        results.push({ name: 'errors' });
        let inner;
        Object.defineProperty(user, 'a', { configurable: true, enumerable: true, get() { inner = cc.instantiate({ node: external }); return bag; } });
        const payloadReentrant = call('reentrant-payload', () => cc.instantiate(host)); nodes.push(payloadReentrant, inner.node);
        check(inner.node !== external && payloadReentrant.getComponent(User).a.owner === payloadReentrant, 'explicit payload recursion has independent references');
        Object.defineProperty(user, 'a', { configurable: true, enumerable: true, writable: true, value: bag });
        results.push({ name: 'reentrant-payload' });
        let nodeConstructions = 0;
        class UserNode extends cc.Node {
            constructor() { super('constructor defaults'); ++nodeConstructions; this.payload = 7; this.peer = null; this.defaultLayout = this.addComponent(cc.UITransform); this.addChild(new cc.Node('constructor child')); }
        }
        cc._decorator.property()(UserNode.prototype, 'payload'); cc._decorator.property(cc.Node)(UserNode.prototype, 'peer');
        cc._decorator.ccclass('NativeCloneBridgeNode')(UserNode);
        const userNode = new UserNode(); userNode.active = false; nodes.push(userNode); userNode.payload = 41;
        const authored = new cc.Node('authored child'); userNode.removeAllChildren(); userNode.addChild(authored); userNode.peer = authored;
        const count = nodeConstructions;
        const copiedNode = call('user-node-constructor', () => cc.instantiate(userNode)); nodes.push(copiedNode);
        check(copiedNode instanceof UserNode && nodeConstructions === count + 1 && copiedNode.payload === 41, 'user Node constructor, prototype and payload');
        check(copiedNode.children.length === 1 && copiedNode.children[0].name === 'authored child' && copiedNode.peer === copiedNode.children[0], 'native topology replaces constructor defaults');
        check(copiedNode.getComponents(cc.UITransform).length === 1 && copiedNode.defaultLayout !== copiedNode.getComponent(cc.UITransform) && copiedNode.defaultLayout.node === null, 'constructor-only fields survive without duplicating component ownership');
        results.push({ name: 'user-node' });
        class Anonymous extends cc.Component { constructor() { super(); this.value = 3; this.peer = null; } }
        const anonymous = host.addComponent(Anonymous); anonymous.peer = host; anonymous.value = 43;
        const anonymousClone = call('anonymous-script', () => cc.instantiate(host)); nodes.push(anonymousClone);
        check(anonymousClone.getComponent(Anonymous).value === 43 && anonymousClone.getComponent(Anonymous).peer === anonymousClone && anonymousClone.getComponent(Anonymous).uuid !== anonymous.uuid, 'anonymous script fields and fresh native identity');
        class AnonymousNode extends cc.Node { constructor() { super('anonymous node'); this.value = 11; this.peer = null; } }
        const anonymousNode = new AnonymousNode(); anonymousNode.active = false; anonymousNode.value = 47; anonymousNode.peer = anonymousNode; nodes.push(anonymousNode);
        const anonymousNodeClone = call('anonymous-node', () => cc.instantiate(anonymousNode)); nodes.push(anonymousNodeClone);
        check(anonymousNodeClone instanceof AnonymousNode && anonymousNodeClone.value === 47 && anonymousNodeClone.peer === anonymousNodeClone && anonymousNodeClone.uuid !== anonymousNode.uuid, 'anonymous Node fields preserve native state authority');
        results.push({ name: 'anonymous' });
        const constructionOrder = [];
        class Parent extends cc.Component { constructor() { super(); constructionOrder.push('parent'); } }
        class First extends cc.Component { constructor() { super(); constructionOrder.push('first'); } }
        class Second extends cc.Component { constructor() { super(); constructionOrder.push('second'); } }
        for (const [name, type] of [['Parent', Parent], ['First', First], ['Second', Second]]) cc._decorator.ccclass('NativeCloneOrder' + name)(type);
        const ordered = new cc.Node('ordered source'); ordered.active = false; nodes.push(ordered); ordered.addComponent(Parent);
        for (const type of [First, Second]) { const child = new cc.Node(type.name); ordered.addChild(child); child.addComponent(type); }
        constructionOrder.length = 0;
        const orderedClone = call('constructor-order', () => cc.instantiate(ordered)); nodes.push(orderedClone);
        check(JSON.stringify(constructionOrder) === JSON.stringify(['first', 'second', 'parent']), 'script construction preserves children-before-parent and sibling order');
        results.push({ name: 'constructor-order', order: constructionOrder.slice() });
        const local = Object.getOwnPropertyDescriptor(copy, '_lpos');
        Object.defineProperty(copy, '_lpos', { configurable: true, get() { throw raw; } });
        const authority = attempt('native-field-authority', () => cc.instantiate(copy));
        if (native) { check(!authority.threw && authority.value.position.equals(host.position), 'native configuration bypasses script transform storage'); nodes.push(authority.value); }
        else check(authority.error === raw, 'legacy path remains an explicit control');
        if (local) Object.defineProperty(copy, '_lpos', local); else delete copy._lpos;
        results.push({ name: 'authority' });
        call('activate-clone', () => { callbackClone.active = true; director.getScene().addChild(callbackClone); });
        check(loaded === 1 && enabled === 1, 'cloned script lifecycle activates once through native ownership');
        const begin = new cc.Event('touch-start', true), end = new cc.Event('touch-end', true);
        call('native-cloned-click', () => { callbackButton.node.dispatchEvent(begin); callbackButton.node.dispatchEvent(end); });
        check(events.length === 2 && events[1].receiver === callbackClone.getComponent(User) && events[1].data === 'clone', 'native cloned Button dispatch reaches the cloned user component');
        call('disable-clone', () => { callbackClone.active = false; });
        check(disabled === 1, 'cloned script disables through native ownership');
        driver.action = driver.result = null;
        for (const node of nodes.reverse()) if (cc.isValid(node)) node._destroyImmediate();
        check(destroyed === 1, 'only the loaded clone invokes user destruction');
        for (const asset of assets) asset.destroy();
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('NODE_CLONE_BRIDGE ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
