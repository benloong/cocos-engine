function installComponentDefaultFactoriesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Component default factories'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('COMPONENT_DEFAULT_FACTORIES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const same = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const observations = [], results = [], trace = [], assets = [], mark = jsb.fileUtils.getWritablePath() + 'default-factories-restarted';
        const restarted = jsb.fileUtils.isFileExist(mark), error = Symbol('default factory');
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (failure) { this.result = { error: failure, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        let initialValue = () => null;
        class Record { constructor() { this.value = initialValue(); trace.push('record'); } }
        cc._decorator.property(cc.Color)(Record.prototype, 'value'); cc._decorator.ccclass('ComponentFactoryRecord')(Record);
        void Record.__values__; void Record.__props__;
        const attrs = cc.cclegacy.Class.Attr.getClassAttrs(Record), originalDefault = attrs['value$_$default'];
        const declarations = [
            ['Camera', ['_color', '_rect']], ['UIRenderer', ['_materials', '_color']], ['Sprite', ['_fillCenter']],
            ['Label', ['_outlineColor', '_shadowColor', '_shadowOffset']], ['Graphics', ['_strokeColor', '_fillColor']],
            ['RichText', ['_fontColor']], ['Button', ['clickEvents', '_normalColor', '_hoverColor', '_pressedColor', '_disabledColor']],
            ['Toggle', ['checkEvents']], ['ToggleContainer', ['checkEvents']],
        ];
        const rows = [];
        for (const [name, fields] of declarations) {
            const metadata = cc.cclegacy.Class.Attr.getClassAttrs(cc[name]);
            for (const field of fields) { const factory = metadata[field + '$_$default']; check(typeof factory === 'function', name + '.' + field); rows.push({ name: name + '.' + field, factory }); }
        }
        check(rows.length === 18 && new Set(rows.map(row => row.factory)).size === 18, 'eighteen distinct declared factories');
        const inspect = value => Array.isArray(value) ? value.slice() : 'r' in value ? [value.r, value.g, value.b, value.a] : 'width' in value ? [value.x, value.y, value.width, value.height] : [value.x, value.y];
        const prepare = row => {
            const value = row.factory(), before = inspect(value), second = row.factory();
            check(value !== second, 'fresh default ' + row.name); same(inspect(second), before, 'default values ' + row.name);
            initialValue = Array.isArray(value) ? () => [] : 'r' in value ? () => new cc.Color(...before)
                : 'width' in value ? () => new cc.Rect(...before) : () => new cc.Vec2(...before);
            if (Array.isArray(value)) check(before.length === 0, 'declared event/material arrays are empty');
            else {
                const equals = value.equals, defaults = new WeakSet();
                value.equals = function (other) {
                    if (other && typeof other === 'object') {
                        same(inspect(other), before, 'actual factory default ' + row.name);
                        check(!defaults.has(other), 'fresh native default ' + row.name); defaults.add(other);
                        trace.push(['default', inspect(other)]);
                    }
                    return equals.apply(this, arguments);
                };
            }
            if (Array.isArray(value)) value.push(7); else if ('r' in value) value.r = (value.r + 1) % 256; else value.x += 1;
            const source = new Record(); source.value = value; source._prefab = {};
            const prefab = new cc.Prefab(); assets.push(prefab); prefab.data = source;
            attrs['value$_$default'] = row.factory; return { prefab, source, before, expected: inspect(value) };
        };
        const compile = (name, prefab) => { trace.length = 0; call(name, () => prefab.compileCreateFunction()); results.push({ name, trace: trace.slice() }); };
        for (const row of rows) {
            const state = prepare(row); results.push({ name: row.name, default: state.before });
            compile('compile-' + row.name, state.prefab);
            trace.length = 0;
            call('copy-' + row.name, () => {
                const copy = state.prefab._doInstantiate(); check(copy instanceof Record && copy !== state.source && copy.value !== state.source.value, 'copy identity');
                same(inspect(copy.value), state.expected, 'copied values');
            }); results.push({ name: 'copy-' + row.name, trace: trace.slice() });
            attrs['value$_$default'] = function () { trace.push('user-factory'); return null; };
            compile('override-' + row.name, state.prefab); check(trace.length > 0 && trace.every(value => value === 'user-factory'), 'user factory invocation');
            attrs['value$_$default'] = function () { trace.push('user-error'); throw error; }; trace.length = 0;
            const outcome = attempt('throw-' + row.name, () => state.prefab.compileCreateFunction());
            if (outcome.threw) check(outcome.error === error, 'factory error identity');
            check(trace.length > 0 && trace.every(value => value === 'user-error'), 'factory error callback order');
            results.push({ name: 'throw-' + row.name, threw: !!outcome.threw, trace: trace.slice() });
            attrs['value$_$default'] = row.factory; compile('recover-' + row.name, state.prefab);
        }
        const select = name => rows.find(row => row.name === name);
        const colorCase = prepare(select('Button._hoverColor')), set = cc.Color.prototype.set;
        cc.Color.prototype.set = function () { trace.push(['set', arguments.length, this.constructor === cc.Color]); return set.apply(this, arguments); };
        try { compile('color-set-override', colorCase.prefab); } finally { cc.Color.prototype.set = set; }
        const cameraCase = prepare(select('Camera._color')), hex = cc.Color.prototype.fromHEX;
        cc.Color.prototype.fromHEX = function (value) { trace.push(['hex', value, this.constructor === cc.Color]); return hex.call(this, value); };
        try { compile('color-hex-override', cameraCase.prefab); } finally { cc.Color.prototype.fromHEX = hex; }
        for (const name of ['UIRenderer._color', 'Graphics._strokeColor', 'Button._normalColor']) {
            const state = prepare(select(name)), clone = cc.Color.prototype.clone;
            cc.Color.prototype.clone = function () { trace.push(['clone', this.r, this.g, this.b, this.a]); return clone.call(this); };
            try { compile('clone-override-' + name, state.prefab); } finally { cc.Color.prototype.clone = clone; }
        }
        const white = Object.getOwnPropertyDescriptor(cc.Color, 'WHITE');
        if (white.configurable) {
            for (const name of ['UIRenderer._color', 'Button._normalColor', 'RichText._fontColor']) {
                const state = prepare(select(name));
                Object.defineProperty(cc.Color, 'WHITE', { configurable: true, get() { trace.push(['WHITE', this === cc.Color]); return white.value; } });
                try { compile('constant-getter-' + name, state.prefab); } finally { Object.defineProperty(cc.Color, 'WHITE', white); }
            }
        }
        for (const [name, Type] of [['Camera._color', cc.Color], ['Camera._rect', cc.Rect], ['Sprite._fillCenter', cc.Vec2], ['Label._shadowOffset', cc.Vec2]]) {
            const state = prepare(select(name)), base = Object.getPrototypeOf(Type);
            Object.setPrototypeOf(Type, function Parent() { trace.push(['parent', new.target === Type]); });
            try { compile('parent-' + name, state.prefab); } finally { Object.setPrototypeOf(Type, base); }
        }
        const state = prepare(select('Label._outlineColor')), colorSet = cc.Color.prototype.set;
        cc.Color.prototype.set = function () { throw error; };
        try { check(attempt('constructor-error', () => state.prefab.compileCreateFunction()).error === error, 'constructor error identity'); }
        finally { cc.Color.prototype.set = colorSet; }
        attrs['value$_$default'] = originalDefault;
        driver.action = driver.result = null; for (const asset of assets) asset.destroy();
        jsb.garbageCollect(); director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, results }), sampleFile);
        console.log('COMPONENT_DEFAULT_FACTORIES ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
