function installRichTextNativeInputFixture(cc, mode, nativePackets) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('RichText native input'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('RICHTEXT_INPUT_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], packets = [];
        const marker = jsb.fileUtils.getWritablePath() + 'richtext-input-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action;
            check(runNativePointerCallback(driver, 'invoke', [], driver), 'native callback ' + name);
            return driver.result;
        };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        let expectedEvent, mutate;
        const Receiver = cc._decorator.ccclass('RichTextInputReceiver')(class extends cc.Component {
            tap(event, param) { trace.push([this.label, param, event === expectedEvent, event.propagationStopped]); if (mutate) mutate(this); }
        });
        const host = new cc.Node('rich-input'); host.active = false; host.layer = cc.Layers.Enum.UI_2D;
        const rich = host.addComponent(cc.RichText), first = host.addComponent(Receiver), second = host.addComponent(Receiver);
        first.label = 'a'; second.label = 'b';
        rich.fontSize = 16; rich.lineHeight = 20; rich.string = '<b click="tap" param="first">X</b>';
        director.getScene().addChild(host);
        call('activate', () => { host.active = true; });
        call('hierarchy-short-circuit', () => {
            const getter = Object.getOwnPropertyDescriptor(cc.Component.prototype, 'enabledInHierarchy').get;
            const reads = [];
            for (const enabled of [false, 0, null, undefined, true]) {
                const receiver = { get _enabled() { reads.push('enabled'); return enabled; },
                    get node() { reads.push('node'); return { get activeInHierarchy() { reads.push('hierarchy'); return 'active'; } }; } };
                check(getter.call(receiver) === (enabled && 'active'), 'hierarchy returns the original short-circuit value');
            }
            check(JSON.stringify(reads) === JSON.stringify(['enabled', 'enabled', 'enabled', 'enabled', 'enabled', 'node', 'node', 'hierarchy']), 'hierarchy getter read order');
            const raw = Symbol('hierarchy-getter');
            try { getter.call({ get _enabled() { throw raw; } }); throw Error('missing error'); } catch (error) { check(error === raw, 'hierarchy getter error identity'); }
        });
        for (const name of ['getBoundingBox', 'getBoundingBoxToWorld']) call('bounds-' + name, () => {
            const reads = [], backend = {};
            for (const [index, suffix] of ['X', 'Y', 'Width', 'Height'].entries()) backend[name + suffix] = function () { check(this === backend, 'bounds backend receiver'); reads.push(suffix); return index + 1; };
            const receiver = { get _native() { reads.push('native'); return backend; } };
            const value = cc.UITransform.prototype[name].call(receiver);
            check(value instanceof cc.Rect && value.x === 1 && value.y === 2 && value.width === 3 && value.height === 4, 'bounds result');
            check(reads.join(',') === 'native,native,X,native,Y,native,Width,native,Height', 'bounds getter order');
            const empty = cc.UITransform.prototype[name].call({ _native: null });
            check(empty.x === 0 && empty.y === 0 && empty.width === 0 && empty.height === 0, 'missing bounds backend');
        });
        const superDestroy = Object.getOwnPropertyDescriptor(cc.Component.prototype, '_onPreDestroy');
        try {
            for (const failSuper of [false, true]) for (const failCleanup of [false, true]) call('destroy-finally-' + failSuper + '-' + failCleanup, () => {
                const order = [], firstError = Symbol('super'), lastError = Symbol('cleanup');
                Object.defineProperty(cc.Component.prototype, '_onPreDestroy', { configurable: true, value() { order.push('super'); if (failSuper) throw firstError; } });
                const receiver = { _native: 'live', _removeEventListeners() { order.push('cleanup'); if (failCleanup) throw lastError; } };
                let failure;
                try { cc.RichText.prototype._onPreDestroy.call(receiver); } catch (error) { failure = error; }
                check(order.join(',') === 'super,cleanup', 'destroy finally order: ' + JSON.stringify({ order, failure: String(failure), failSuper, failCleanup }));
                check(failure === (failCleanup ? lastError : failSuper ? firstError : undefined), 'destroy error precedence and identity');
                check(receiver._native === (failCleanup ? 'live' : null), 'destroy partial write');
            });
        } finally { if (superDestroy) Object.defineProperty(cc.Component.prototype, '_onPreDestroy', superDestroy); else delete cc.Component.prototype._onPreDestroy; }
        const rendererDestroy = Object.getOwnPropertyDescriptor(cc.UIRenderer.prototype, '_onPreDestroy');
        try {
            for (const failSuper of [false, true]) for (const failCleanup of [false, true]) call('label-destroy-finally-' + failSuper + '-' + failCleanup, () => {
                const order = [], firstError = Symbol('super'), lastError = Symbol('cleanup');
                Object.defineProperty(cc.UIRenderer.prototype, '_onPreDestroy', { configurable: true, value() { order.push('super'); if (failSuper) throw firstError; } });
                const backend = { resizeMaterials(size) { check(size === 0, 'label material release'); order.push('materials'); } };
                const receiver = { _native: backend, _materials: [], _materialInstances: [],
                    _releaseLetterTexture() { order.push('cleanup'); if (failCleanup) throw lastError; } };
                let failure;
                try { cc.Label.prototype._onPreDestroy.call(receiver); } catch (error) { failure = error; }
                check(order.join(',') === (failCleanup ? 'super,cleanup' : 'super,cleanup,materials'), 'label destroy finally order');
                check(failure === (failCleanup ? lastError : failSuper ? firstError : undefined), 'label destroy error precedence');
                check(receiver._native === (failCleanup ? backend : null), 'label destroy partial write');
            });
        } finally { if (rendererDestroy) Object.defineProperty(cc.UIRenderer.prototype, '_onPreDestroy', rendererDestroy); else delete cc.UIRenderer.prototype._onPreDestroy; }
        const point = () => {
            const box = host.children[0].getComponent(cc.UITransform).getBoundingBoxToWorld();
            return { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 };
        };
        const event = location => ({ _hitTestWorldPoint: location, propagationStopped: false });
        const send = (name, input) => {
            expectedEvent = input; trace.length = 0;
            call(name, () => host.emit('touch-end', input));
            results.push({ name, trace: trace.slice(), stopped: input.propagationStopped });
        };
        send('hit', event(point()));
        check(trace.length === 2 && trace.every(row => row[2] && row[3]), 'ordered receiver calls and original event');
        send('miss', event({ x: 100000, y: 100000 })); check(!trace.length && !expectedEvent.propagationStopped, 'miss');
        call('disable-handler', () => { rich.handleTouchEvent = false; });
        send('disabled-handler', event(point())); check(!trace.length, 'handleTouchEvent false');
        call('enable-handler', () => { rich.handleTouchEvent = true; });
        second.enabled = false;
        send('disabled-component', event(point())); check(trace.length === 1 && trace[0][0] === 'a', 'disabled script receiver');
        Object.defineProperty(second, 'tap', { configurable: true, get() { trace.push(['disabled-lookup']); return Receiver.prototype.tap; } });
        send('disabled-getter-order', event(point()));
        check(trace.length === 2 && trace[0][0] === 'a' && trace[1][0] === 'disabled-lookup', 'handler lookup precedes enabled check');
        delete second.tap;
        second.enabled = true;
        const fallback = { propagationStopped: false, touch: { getUILocation() { trace.push(['location']); return point(); } } };
        send('fallback-location', fallback); check(trace.length === 3 && trace[0][0] === 'location', 'touch UI location fallback');
        rich.string = '<b click="missing">X</b>';
        send('missing-handler', event(point())); check(!trace.length && expectedEvent.propagationStopped, 'hit stops even without a handler');
        const enabled = Object.getOwnPropertyDescriptor(cc.Component.prototype, 'enabledInHierarchy');
        const uiEnabled = Object.getOwnPropertyDescriptor(cc.UITransform.prototype, 'enabledInHierarchy');
        try {
            Object.defineProperty(cc.UITransform.prototype, 'enabledInHierarchy', { configurable: true, get() { trace.push(['native-enabled']); return enabled.get.call(this); } });
            send('native-enabled-getter', event(point()));
            check(trace.length === 1 && trace[0][0] === 'native-enabled', 'native receiver getter remains observable without a handler');
        } finally { if (uiEnabled) Object.defineProperty(cc.UITransform.prototype, 'enabledInHierarchy', uiEnabled); else delete cc.UITransform.prototype.enabledInHierarchy; }
        const parent = Object.getPrototypeOf(cc.UITransform.prototype);
        // Keep Component.prototype in the real chain so getComponents(Component)
        // includes this receiver in both the legacy and native implementations.
        const proxy = new Proxy(Object.create(parent), {
            get(target, name, receiver) { trace.push(['proxy-get', String(name)]); return Reflect.get(target, name, receiver); },
            has() { throw Error('unexpected has trap'); }, getOwnPropertyDescriptor() { throw Error('unexpected descriptor trap'); },
        });
        try {
            Object.setPrototypeOf(cc.UITransform.prototype, proxy);
            send('native-prototype-proxy', event(point()));
            check(trace[0]?.[1] === 'missing' && trace[1]?.[1] === 'enabledInHierarchy', 'actual get traps and receiver order: ' + JSON.stringify(trace));
        } finally { Object.setPrototypeOf(cc.UITransform.prototype, parent); }
        const method = 'tap点击😀', param = 'arg值😀';
        first[method] = second[method] = Receiver.prototype.tap;
        rich.string = '<b click="' + method + '" param="' + param + '">X</b>';
        send('unicode-handler', event(point()));
        check(trace.length === 2 && trace.every(row => row[1] === param), 'UTF-8 callback names and parameters');
        delete first[method]; delete second[method];
        // Existing generic JSB string conversion truncates at NUL before the
        // RichText parser sees it. Record that boundary, without claiming NUL support.
        rich.string = '<b click="tap\u0000点击" param="arg">X</b>';
        check(rich.string === '<b click="tap', 'existing JSB NUL conversion boundary');
        rich.string = '<b click="tap" param="first">X</b><i click="tap" param="second">X</i>';
        host.children[1].setPosition(host.children[0].position);
        let changed = false;
        mutate = receiver => { if (!changed && receiver === first) { changed = true; rich.string = 'replacement'; jsb.garbageCollect(); } };
        send('layout-reentry', event(point())); mutate = null;
        check(JSON.stringify(trace.map(row => row.slice(0, 2))) === JSON.stringify([['a', 'first'], ['b', 'first'], ['a', 'second'], ['b', 'second']]), 'hit metadata and receiver snapshot');
        rich.string = '<b click="tap" param="first">X</b>';
        mutate = receiver => { if (receiver === first) rich.handleTouchEvent = false; };
        send('stop-during-handler', event(point())); mutate = null;
        check(trace.length === 1 && trace[0][0] === 'a', 'stop after disabling from a callback');
        rich.handleTouchEvent = true;
        first.tap = { call(receiver, input, param) { trace.push(['custom-call', receiver === first, input === expectedEvent, param, this === first.tap]); } };
        send('callable-object', event(point()));
        check(trace[0][0] === 'custom-call' && trace[0][1] && trace[0][2] && trace[0][4], 'custom handler.call receiver and arguments');
        delete first.tap;
        const raw = Symbol('rich-touch-error');
        Object.defineProperty(first, 'tap', { configurable: true, get() { throw raw; } });
        expectedEvent = event(point());
        check(attempt('handler-getter-error', () => host.emit('touch-end', expectedEvent)).error === raw, 'original getter error');
        delete first.tap;
        const badPoint = { get _hitTestWorldPoint() { throw raw; } };
        check(attempt('location-error', () => host.emit('touch-end', badPoint)).error === raw, 'original location error');
        first.tap = function () { throw raw; };
        expectedEvent = event(point());
        check(attempt('handler-error', () => host.emit('touch-end', expectedEvent)).error === raw, 'original handler error');
        delete first.tap;
        send('recovery', event(point())); check(trace.length === 2, 'input recovers after error');
        // Exercise the actual native packet -> hit test -> listener -> EventTouch
        // path as well as emit's existing-object argument path above.
        if (nativePackets && typeof runNativePointerInput === 'function') {
            const cameraNode = new cc.Node('rich-input-camera'); director.getScene().addChild(cameraNode);
            cameraNode.setPosition(0, 0, 1000);
            const camera = cameraNode.addComponent(cc.Camera);
            camera.projection = cc.Camera.ProjectionType.ORTHO; camera.orthoHeight = 40;
            camera.near = .1; camera.far = 10000; camera.visibility = cc.Layers.Enum.UI_2D;
            for (let i = 0; i < 2; ++i) await new Promise(resolve => director.once(E.END_FRAME, resolve));
            const packet = (type, id) => {
                const p = point(), values = runNativePointerInput(host, type, [[id, p.x, p.y]]).split(',').map(Number);
                check(values[0] === 1, 'native packet ' + type); packets.push({ type, entries: values[1], touches: values[2] });
            };
            rich.string = '<b click="missing">X</b>';
            packet('touch-start', 91); packet('touch-end', 91);
            rich.string = '<b click="tap" param="native">X</b>';
            let actual;
            first.tap = function (input, param) {
                check(input instanceof cc.EventTouch && input.touch instanceof cc.Touch && input.touch.getID() === 92, 'native event and touch class/ID');
                check(input.propagationStopped && param === 'native', 'native event propagation and parameter');
                actual = input; trace.push(['native-a']); jsb.garbageCollect();
            };
            second.tap = function (input, param) { check(input === actual && param === 'native', 'native callback event identity after GC'); trace.push(['native-b']); };
            trace.length = 0; packet('touch-start', 92); packet('touch-end', 92);
            check(JSON.stringify(trace) === JSON.stringify([['native-a'], ['native-b']]), 'native packet callback order');
            results.push({ name: 'native-packet', trace: trace.slice(), stopped: actual.propagationStopped });
            delete first.tap; delete second.tap; cameraNode._destroyImmediate();
        }
        rich.string = '<b click="tap" param="first">X</b>';
        mutate = receiver => { if (receiver === first) host._destroyImmediate(); };
        send('destroy-during-handler', event(point())); mutate = null;
        check(trace.length === 1 && trace[0][0] === 'a', 'owner destruction interrupts dispatch safely');
        driver.action = driver.result = null; mutate = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, packets }), sampleFile);
        console.log('RICHTEXT_INPUT ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
