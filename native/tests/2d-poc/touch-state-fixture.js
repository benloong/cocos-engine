function installTouchStateFixture(cc, native) {
    const { Touch, Vec2, director } = cc;
    const check = (value, message) => { if (!value) throw Error(message); };
    check(native === (typeof jsb.Director._installNativeTouch === 'function' || Touch === jsb.Touch), 'touch state configuration');
    const load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Touch state'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('TOUCH_STATE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const marker = jsb.fileUtils.getWritablePath() + 'touch-state-restarted';
        const restarted = jsb.fileUtils.isFileExist(marker), cases = {};
        director.pause();
        const pair = point => [point.x, point.y];
        const snapshot = value => [value.getID(), pair(value.getLocation()), pair(value.getPreviousLocation()), pair(value.getStartLocation()), pair(value.getDelta())];
        const value = new Touch(16777217.25, -2.5, 9007199254740991);
        check(value.getID() === 9007199254740991 && value.getLocationX() === 16777217.25 && value.getLocationY() === -2.5, 'touch precision');
        cases.initial = snapshot(value);
        const retained = value._point;
        value.setTouchInfo(43, 4, 5); check(value._prevPoint === retained && value._point !== retained, 'touch point identity');
        retained.x = 88.25;
        check(value.getPreviousLocation().x === 88.25 && value.getStartLocation().y === -2.5, 'retained touch history');
        const out = new Vec2(); check(value.getLocation(out) === out && out.x === 4, 'touch out parameter');
        value.setPoint(6.25, 7.5); value.setPrevPoint(new Vec2(2.25, 3.5));
        check(value.lastModified === cc.game.frameStartTime, 'touch frame timestamp'); cases.history = snapshot(value);
        const cloned = value.clone();
        check(cloned instanceof Touch && cloned !== value && cloned.getID() === 43, 'touch clone class/identity');
        cases.clone = snapshot(cloned); cloned.setPoint(99, 100); check(value.getLocationX() === 6.25, 'clone point independence');
        cases.ui = [pair(value.getUILocation()), value.getUILocationX(), value.getUILocationY(), pair(value.getUIPreviousLocation()),
            pair(value.getUIStartLocation()), pair(value.getUIDelta()), pair(value.getLocationInView()), pair(value.getPreviousLocationInView()), pair(value.getStartLocationInView())];

        value.setPoint(Number.NaN, -0); value.setPrevPoint(Number.NaN, -0);
        check(value.getLocationX() === 0 && !Object.is(value.getLocationY(), -0) && value.getPreviousLocation().x === 0, 'numeric normalization');
        value.setPoint({ x: Number.NaN, y: -0 }); value.setPrevPoint({ x: Number.NaN, y: -0 });
        check(Number.isNaN(value.getLocationX()) && value._prevPoint.x === 0 && Object.is(value.getLocationY(), -0), 'object coordinate values');
        const normalized = value.clone();
        check(normalized.getLocationX() === 0 && normalized.getPreviousLocation().x === 0, 'clone coordinate normalization'); cases.normalization = true;

        value.setTouchInfo(44, 8, 9);
        value.setPoint({ get x() { value.setTouchInfo(45, 99, 100); return 11; }, get y() { return 12; } });
        check(value.getLocationX() === 99 && value.getLocationY() === 12 && value.getPreviousLocation().x === 11, 'coordinate getter reentry order');
        const sentinel = {}; let caught;
        try { value.setPoint({ x: 13, get y() { throw sentinel; } }); } catch (error) { caught = error; }
        check(caught === sentinel && value.getLocationX() === 13 && value.getLocationY() === 12, 'partial setter/error identity');
        value.setPrevPoint({ get x() { value.setTouchInfo(46, 51, 52); return 21; }, get y() { return 22; } });
        check(value.getLocationX() === 51 && value.getPreviousLocation().x === 21, 'previous getter reentry'); cases.accessors = snapshot(value);

        let initialized = 0;
        class CustomTouch extends Touch { setTouchInfo(...args) { ++initialized; return super.setTouchInfo(...args); } }
        const custom = new CustomTouch(1, 2, 3);
        check(initialized === 1 && custom instanceof Touch && custom.getID() === 3, 'Touch subclass constructor hook'); cases.subclass = true;

        // Use the real pointer registry to verify ID method overrides and the
        // original Touch capture when a callback replaces event.touch.
        const node = new cc.Node('touch ID'); director.getScene().addChild(node);
        node.addComponent(cc.UITransform).hitTest = () => true;
        const source = new Touch(1, 2, 61), replacement = new Touch(3, 4, 62);
        source.getID = () => 73;
        const start = event => { event.touch = replacement; };
        node.on('touch-start', start);
        let event = new cc.EventTouch([source], false, 'touch-start'); event.touch = source;
        cc.input._dispatchEventTouch(event);
        check(node.eventProcessor.claimedTouchIdList.join() === '73', 'custom original-touch ID was bypassed');
        node.off('touch-start', start); node._destroyImmediate(); cases.capturedID = true;
        const errorNode = new cc.Node('touch ID failure'); director.getScene().addChild(errorNode);
        errorNode.addComponent(cc.UITransform).hitTest = () => true; errorNode.on('touch-start', () => {});
        Object.defineProperty(source, 'getID', { configurable: true, get() { throw sentinel; } });
        event = new cc.EventTouch([source], false, 'touch-start'); event.touch = source; caught = undefined;
        try { cc.input._dispatchEventTouch(event); } catch (error) { caught = error; }
        check(caught === sentinel, 'Touch ID getter error identity'); errorNode._destroyImmediate(); cases.idGetter = true;

        let coreEntries;
        if (native) {
            let rejected = 0;
            for (const method of [Touch.prototype.getID, Touch.prototype.setTouchInfo, Touch.prototype.setPoint]) {
                try { method.call({}, 1, 2); } catch (error) { if (error instanceof TypeError) ++rejected; }
            }
            try { new Proxy(value, {}).getID(); } catch (error) { if (error instanceof TypeError) ++rejected; }
            check(rejected === 4, 'invalid native receivers must be rejected safely');
            const result = runNativeTouchCore(value).split(',').map(Number);
            check(result[0] === 1 && result[1] === 0, 'native touch core executed JS'); coreEntries = result[1];
            check(value.getID() === 97.5 && value.getLocationX() === 31.125 && value.getPreviousLocation().y === -22.75, 'native writes not visible in facade');
            let created = makeNativeTouch();
            check(created instanceof Touch && created.getID() === 53 && created.getLocationX() === 43.25, 'native-created Touch facade');
            const point = created._point, weak = new WeakRef(created); created = null;
            for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(cc.DirectorEvent.END_FRAME, resolve)); jsb.garbageCollect(); }
            check(!weak.deref() && point.x === 43.25, 'retained point must outlive collected Touch without retaining it');
        }
        console.log('TOUCH_STATE ' + JSON.stringify({ native, cases, coreEntries }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(cc.DirectorEvent.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
