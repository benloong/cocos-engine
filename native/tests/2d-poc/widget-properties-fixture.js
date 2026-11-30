function installWidgetPropertiesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Widget properties'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('WIDGET_PROPERTIES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [], shapes = [];
        const mark = jsb.fileUtils.getWritablePath() + 'widget-properties-restarted', restarted = jsb.fileUtils.isFileExist(mark);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => {
            observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result;
        };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const root = new cc.Node('root'); root.active = false; director.getScene().addChild(root);
        const node = new cc.Node('widget'); root.addChild(node); node.addComponent(cc.UITransform);
        const widget = node.addComponent(cc.Widget), mask = node.addComponent(cc.Mask);
        const properties = [
            ['target', 'getTarget', 'setTarget'], ['_target', 'getTarget', 'setStoredTarget'],
            ['isStretchWidth', 'getIsStretchWidth'], ['isStretchHeight', 'getIsStretchHeight'],
            ['_dirty', 'getDirty', 'setDirtyValue'], ['_hadAlignOnce', 'getHadAlignOnce', 'setHadAlignOnce'],
            ['_originalWidth', 'getOriginalWidth', 'setOriginalWidth'], ['_originalHeight', 'getOriginalHeight', 'setOriginalHeight'],
        ];
        for (const [index, suffix] of ['Top', 'Bottom', 'Left', 'Right', 'HorizontalCenter', 'VerticalCenter'].entries()) {
            properties.push(['isAbsolute' + suffix, 'getIsAbsolute' + suffix, 'setIsAbsolute' + suffix]);
            properties.push(['_isAbs' + suffix, 'getIsAbsolute' + suffix, 'setStoredAbsolute', index]);
            properties.push(['isAlign' + suffix, 'getIsAlign' + suffix, 'setIsAlign' + suffix]);
        }
        const descriptors = Object.getOwnPropertyDescriptors(cc.Widget.prototype), error = Symbol('widget property');
        const shape = fn => fn ? [fn.name, fn.length, Object.prototype.hasOwnProperty.call(fn, 'prototype')] : null;
        for (const [name, getter, setter, index] of native ? properties : []) {
            const descriptor = descriptors[name]; check(descriptor && typeof descriptor.get === 'function', 'property ' + name);
            shapes.push([name, descriptor.enumerable, descriptor.configurable, shape(descriptor.get), shape(descriptor.set)]);
            const trace = [], sentinel = {}, facade = {};
            Object.defineProperty(facade, getter, { get() { trace.push('method'); return function () { check(this === facade, 'getter receiver'); same([...arguments], [], 'getter arity'); trace.push('read'); return sentinel; }; } });
            const receiver = { get _native() { trace.push('native'); return facade; } };
            check(call('read-' + name, () => descriptor.get.call(receiver)) === sentinel, 'getter result');
            same(trace, ['native', 'method', 'read'], 'getter evaluation order'); results.push(trace.slice()); trace.length = 0;
            if (setter) {
                facade[setter] = function () { check(this === facade, 'setter receiver'); const values = [...arguments]; check(values[values.length - 1] === sentinel, 'setter value identity'); same(values.slice(0, -1), index === undefined ? [] : [index], 'stored absolute index'); trace.push('write'); return 99; };
                check(call('write-' + name, () => descriptor.set.call(receiver, sentinel)) === undefined, 'setter discards backend result');
                same(trace, ['native', 'write'], 'setter evaluation order'); results.push(trace.slice());
                if (Object.prototype.hasOwnProperty.call(descriptor.set, 'prototype')) {
                    check(descriptor.set.prototype.constructor === descriptor.set, 'setter prototype constructor identity');
                    descriptor.set.prototype._native = facade;
                    try { check(call('construct-set-' + name, () => new descriptor.set(sentinel)) instanceof descriptor.set, 'constructible forwarding function'); }
                    finally { delete descriptor.set.prototype._native; }
                }
            } else check(descriptor.set === undefined, 'read-only setter');
            check(attempt('strict-' + name, () => descriptor.get.call(null)).error instanceof TypeError, 'strict getter receiver');
            check(attempt('throw-' + name, () => descriptor.get.call({ get _native() { throw error; } })).error === error, 'raw getter exception');
            check(attempt('noncallable-' + name, () => descriptor.get.call({ _native: { [getter]: 7 } })).error instanceof TypeError, 'noncallable backend');
        }
        call('native-state', () => {
            widget._target = root; check(widget.target === root && widget._target === root, 'native target identity');
            for (const suffix of ['Top', 'Bottom', 'Left', 'Right', 'HorizontalCenter', 'VerticalCenter']) {
                widget['_isAbs' + suffix] = false; check(widget['isAbsolute' + suffix] === false, 'stored alias');
                widget['isAbsolute' + suffix] = true; check(widget['_isAbs' + suffix] === true, 'public absolute');
                widget['isAlign' + suffix] = true; check(widget['isAlign' + suffix] === true, 'align on');
                widget['isAlign' + suffix] = false; check(widget['isAlign' + suffix] === false, 'align off');
            }
            widget.isAlignLeft = widget.isAlignRight = true; check(widget.isStretchWidth, 'stretch width');
            widget.isAlignTop = widget.isAlignBottom = true; check(widget.isStretchHeight, 'stretch height');
            widget._dirty = false; widget.setDirty(); check(widget._dirty, 'native dirty');
            widget._hadAlignOnce = true; check(widget._hadAlignOnce, 'native once');
            widget._originalWidth = 53; widget._originalHeight = 71;
            same([widget._originalWidth, widget._originalHeight], [53, 71], 'native original size');
            results.push([widget.isStretchWidth, widget.isStretchHeight, widget._dirty, widget._hadAlignOnce, widget._originalWidth, widget._originalHeight]);
        });
        for (const name of native ? ['setDirty', 'updateAlignment'] : []) {
            const method = cc.Widget.prototype[name]; shapes.push([name, shape(method)]);
            let calls = 0; const facade = { [name]() { check(this === facade && arguments.length === 0, 'method receiver and arity'); calls++; return error; } };
            check(call('method-' + name, () => method.call({ _native: facade }, 7)) === undefined && calls === 1, 'method discards backend result');
            if (Object.prototype.hasOwnProperty.call(method, 'prototype')) {
                check(method.prototype.constructor === method, 'method prototype constructor identity');
                method.prototype._native = facade;
                try { check(call('construct-' + name, () => new method()) instanceof method && calls === 2, 'method remains constructible'); }
                finally { delete method.prototype._native; }
            }
        }
        const maskType = Object.getOwnPropertyDescriptor(cc.Mask.prototype, 'type'); shapes.push(['Mask.type', shape(maskType.get), shape(maskType.set)]);
        check(call('mask-type', () => mask.type) === cc.Mask.Type.GRAPHICS_RECT, 'native mask type');
        check(call('borrowed-mask-type', () => maskType.get.call({ _type: error })) === error, 'mask field remains dynamic');
        check(attempt('mask-type-error', () => maskType.get.call({ get _type() { throw error; } })).error === error, 'mask field exception');
        const transform = node.getComponent(cc.UITransform);
        for (const [name, field, member] of [['contentSize', '_contentSize'], ['anchorPoint', '_anchorPoint'], ['anchorX', '_anchorPoint', 'x'], ['anchorY', '_anchorPoint', 'y']]) {
            const descriptor = Object.getOwnPropertyDescriptor(cc.UITransform.prototype, name); shapes.push(['UITransform.' + name, shape(descriptor.get), shape(descriptor.set)]);
            check(call('transform-' + name, () => transform[name]) === (member ? transform[field][member] : transform[field]), 'native transform view identity');
            const storage = member ? { [member]: error } : error;
            check(call('borrowed-transform-' + name, () => descriptor.get.call({ [field]: storage })) === error, 'dynamic transform field');
            check(attempt('transform-error-' + name, () => descriptor.get.call({ get [field]() { throw error; } })).error === error, 'transform error identity');
        }
        const replacement = function () { return error; };
        Object.defineProperty(widget, 'target', { configurable: true, get: replacement });
        check(call('own-override', () => widget.target) === error, 'own getter override'); delete widget.target;
        const target = descriptors.target;
        Object.defineProperty(cc.Widget.prototype, 'target', { configurable: true, get: replacement });
        try { check(call('prototype-override', () => widget.target) === error, 'prototype getter override'); }
        finally { Object.defineProperty(cc.Widget.prototype, 'target', target); }
        jsb.garbageCollect(); check(call('after-gc', () => widget.target) === root, 'native target after GC');
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, shapes }), sampleFile);
        console.log('WIDGET_PROPERTIES ' + JSON.stringify({ sampleFile }));
        root.destroy(); director.resume();
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
