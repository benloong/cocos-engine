// Runs inside the exported Windows player's actual V8 and graphics device.
function installComponentDestruction(cc, native) {
    const { director, DirectorEvent, Node, Component, Sprite } = cc;
    if (native !== (typeof jsb.Node._installDestruction === 'function')) throw Error('Wrong destruction runtime');
    const mark = jsb.fileUtils.getWritablePath() + 'restart-pending';
    const restarted = jsb.fileUtils.isFileExist(mark);
    const check = (condition, name) => { if (!condition) throw Error(name); };
    const nextFrame = () => new Promise(resolve => director.once(DirectorEvent.END_FRAME, resolve));
    director.once(DirectorEvent.BEFORE_SCENE_LAUNCH, scene => {
        const probe = scene.getComponentInChildren(cc.js.getClassByName('M6GraphicsGpuProbe'));
        probe.enabled = false;
        director.once(DirectorEvent.AFTER_SCENE_LAUNCH, () => run(probe.node).catch(error => {
            console.error('COMPONENT_DESTRUCTION_FAILED ' + error.stack);
            cc.game.end();
        }));
    });
    async function run(canvas) {
        const calls = [];
        let checkOwner = true;
        class Probe extends Component {
            onLoad() {}
            onDestroy() {
                checkOwner = checkOwner && this.node.getComponents(Probe).includes(this);
                calls.push(this.tag);
                this.action?.();
            }
        }
        cc._decorator.ccclass('DestructionProbe')(Probe);
        const host = new Node('Destroy host');
        canvas.addChild(host);
        const add = (tag, owner = host) => {
            const component = owner.addComponent(Probe);
            component.tag = tag;
            return component;
        };
        const first = add('first'), later = add('later'), last = add('last');
        const child = new Node('Destroy child');
        host.addChild(child);
        add('child', child);
        const legacy = new cc.Asset();
        const preDestroy = legacy._onPreDestroy;
        legacy._onPreDestroy = function () { calls.push('asset'); preDestroy?.call(this); };
        first.action = () => {
            later.destroy();
            if (native) {
                first._destroyImmediate();
                jsb.CCObject._deferredDestroy();
                throw Error('intentional P5 destroy exception');
            }
        };
        const timer = () => { throw Error('destroyed component timer fired'); };
        first.schedule(timer, 60);
        await nextFrame();
        check(director.getScheduler().isScheduled(timer, first), 'timer registration');
        check(first.destroy() && !first.destroy(), 'repeated destroy');
        legacy.destroy();
        child.destroy();
        last.destroy();
        jsb.garbageCollect();
        await nextFrame();
        check(calls.join() === 'first,asset,child,last' && checkOwner, 'mixed FIFO and Node visibility: ' + calls);
        check(!director.getScheduler().isScheduled(timer, first), 'timer survived destroy');
        check(cc.isValid(later) && !cc.isValid(later, true), 'nested request escaped its batch');
        await nextFrame();
        check(calls.join() === 'first,asset,child,last,later', 'next commit: ' + calls);
        if (native) {
            host.once(Node.EventType.COMPONENT_REMOVED, component => {
                check(!component.destroy(), 'removed event accepted recursive destroy');
                component._destroyImmediate();
            });
            let temporary = add('collected');
            const weak = new WeakRef(temporary);
            const control = new WeakRef({});
            temporary.destroy();
            temporary = null;
            for (let i = 0; i < 5; i++) {
                await nextFrame();
                jsb.garbageCollect();
            }
            check(!control.deref(), 'V8 weak reference control still live');
            check(!weak.deref(), 'unmounted script retained by runtime or component snapshot');
            class FramePeer extends Component {
                update() {}
                lateUpdate() {}
            }
            cc._decorator.ccclass('FrameReceiverLifetime')(FramePeer);
            const peers = [new WeakRef(host.addComponent(FramePeer)), new WeakRef(host.addComponent(FramePeer))];
            await nextFrame();
            await nextFrame(); // Exercise both phase caches before removing the entire run.
            for (const peer of peers) peer.deref().destroy();
            for (let i = 0; i < 5; ++i) {
                await nextFrame();
                jsb.garbageCollect();
            }
            check(peers.every(peer => !peer.deref()), 'frame receiver array retained a destroyed script');
        }
        const unloaded = new Node('Never active');
        unloaded.active = false;
        canvas.addChild(unloaded);
        add('unloaded', unloaded);
        unloaded.destroy();
        await nextFrame();
        check(!calls.includes('unloaded'), 'destroy dispatched before load');
        if (native) check(first.node == null && first.action == null, 'retained wrapper fields');

        const loadPrefab = () => new Promise((resolve, reject) =>
            cc.resources.load('M6StaticAtlas/AtlasSprite', cc.Prefab, (error, asset) => error ? reject(error) : resolve(asset)));
        const previous = await loadPrefab();
        const uuid = previous.uuid;
        cc.assetManager.releaseAsset(previous);
        await nextFrame();
        await nextFrame();
        const prefab = await loadPrefab();
        check(prefab !== previous && prefab.uuid === uuid && !cc.isValid(previous), 'actual prefab reload');
        const atlas = prefab.data.getComponent(Sprite).spriteAtlas;
        const frame = atlas.getSpriteFrame('left');
        const copies = [-12, 12].map(x => {
            const node = cc.instantiate(prefab);
            canvas.addChild(node);
            node.setPosition(x, 0, 0);
            node.getComponent(cc.UITransform).setContentSize(8, 8);
            return node.getComponent(Sprite);
        });
        const camera = canvas.getComponent(cc.Canvas).cameraComponent;
        const rt = new cc.RenderTexture();
        rt.reset({ width: 64, height: 64 });
        camera.targetTexture = rt;
        camera.orthoHeight = 32;
        camera.clearFlags = 7;
        camera.clearColor = new cc.Color(0, 0, 0, 255);
        await nextFrame();
        await nextFrame();
        const count = () => {
            const counts = [0, 0], pixels = rt.readPixels();
            for (let i = 0; i < pixels.length; i += 4) {
                if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 100) counts[((i / 4) % 64) >= 32 ? 1 : 0]++;
            }
            return counts;
        };
        const before = count();
        check(copies.every(sprite => sprite.spriteAtlas === atlas && sprite.spriteFrame === frame), 'restored atlas identity');
        copies[0].destroy();
        jsb.garbageCollect();
        await nextFrame();
        await nextFrame();
        const after = count();
        check(before[0] > 0 && before[1] > 0 && after[0] === 0 && after[1] === before[1],
            'shared frame pixels: ' + before + ' -> ' + after);
        check(copies[1].spriteFrame === frame && cc.isValid(frame), 'surviving Sprite lost frame');
        if (typeof verifyUIComponents === 'function') await verifyUIComponents(cc, copies[1], rt, native, nextFrame, check);
        if (typeof verifyRendererComponents === 'function') {
            copies[1].node.active = false;
            await verifyRendererComponents(cc, canvas, rt, native, nextFrame, check);
        }
        camera.targetTexture = null;
        rt.destroy();
        if (typeof verifyCameraCanvas === 'function') await verifyCameraCanvas(cc, native, nextFrame, check);
        cc.assetManager.releaseAsset(prefab);
        const verifyRetired = typeof captureCompositeScene === 'function' ? captureCompositeScene(cc, canvas, check) : null;
        director.runSceneImmediate(new cc.Scene('After destruction'));
        jsb.garbageCollect();
        if (verifyRetired) {
            await nextFrame(); // Segment wrappers queued by scene teardown commit in the next destruction batch.
            verifyRetired();
        }
        check(!cc.isValid(host) && !cc.isValid(copies[1]), 'scene teardown');
        if (native && !restarted) {
            jsb.fileUtils.writeStringToFile('1', mark);
            const pending = new Node('Pending at VM shutdown');
            director.getScene().addChild(pending);
            const peer = add('shutdown', pending);
            peer.action = () => { console.error('P5_STALE_RECEIVER'); };
            director.once(DirectorEvent.END_FRAME, () => {
                peer.destroy();
                const asset = new cc.Asset();
                asset._onPreDestroy = () => console.error('P5_STALE_RECEIVER');
                asset.destroy();
                __restartVM();
            });
        } else {
            console.log('COMPONENT_DESTRUCTION ' + JSON.stringify({ calls, before, after, prefab: uuid, restarted }));
            cc.game.end();
        }
    }
}
