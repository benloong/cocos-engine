function installLabelPublicAPIFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Label public API'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('LABEL_PUBLIC_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const native = mode === 'ON', observations = [], results = [], trace = [], proto = cc.Label.prototype;
        const marker = jsb.fileUtils.getWritablePath() + 'label-public-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const token = {}, raw = Symbol('label API failure'); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const scalar = value => value === token ? 'token' : typeof value === 'number' && Number.isNaN(value) ? 'NaN'
            : typeof value === 'bigint' || typeof value === 'symbol' ? String(value) : value;
        const save = name => results.push({ name, trace: trace.splice(0) });
        const backend = new Proxy({}, { get(_owner, key) { trace.push('select:' + String(key)); return function (...args) {
            trace.push(['call:' + String(key), this === backend, args.map(scalar)]); return String(key).endsWith('Count') ? 0 : token;
        }; } });
        const make = () => ({ _native: backend, _font: null, _fontAtlas: token, _isSystemFontUsed: false, _userDefinedFont: token,
            _cacheMode: 0, _letterTexture: token, _customMaterial: null, _materialInstances: [], _materials: [],
            _syncFont() { trace.push('syncFont'); }, updateRenderData(...args) { trace.push(['update', args]); },
            _acquireLetterTexture() { trace.push('acquire'); }, _releaseLetterTexture() { trace.push('release'); } });
        for (const [name, field] of [['fontAtlas', '_fontAtlas'], ['text', '_string'], ['font', '_font'], ['useSystemFont', '_isSystemFontUsed'],
            ['cacheMode', '_cacheMode'], ['customMaterial', '_customMaterial'], ['outlineColor', '_outlineColor'], ['shadowColor', '_shadowColor'], ['shadowOffset', '_shadowOffset']]) {
            const get = Object.getOwnPropertyDescriptor(proto, name).get, owner = { [field]: token };
            check(call(name + '-borrowed-get', () => get.call(owner)) === token, name + ' getter');
            Object.defineProperty(owner, field, { get() { throw raw; } });
            check(attempt(name + '-raw-getter', () => get.call(owner)).error === raw, name + ' raw getter');
        }
        check(call('assembler-null-receiver', () => Object.getOwnPropertyDescriptor(proto, 'assemblerData').get.call(null)) === null, 'empty getter');
        call('fontAtlas-set', () => { const value = {}; Object.getOwnPropertyDescriptor(proto, 'fontAtlas').set.call(value, token); check(value._fontAtlas === token, 'atlas field'); });
        const text = { set string(value) { trace.push(['string', value === token]); } };
        call('text-delegates-string', () => Object.getOwnPropertyDescriptor(proto, 'text').set.call(text, token)); save('text');
        for (const [name, field, getMethod] of [['contentWidth', '_contentWidth', 'getTTFContentWidth'], ['actualFontSize', '_actualFontSize', 'getActualFontSize'], ['ttfSpriteFrame', '', 'getTTFSpriteFrame']]) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name);
            for (const state of [null, undefined, false, 0, 'backend']) {
                for (const returned of [null, undefined, false, 0, NaN, token]) {
                    const value = { [field]: token, _native: state === 'backend' ? { [getMethod]() { trace.push(getMethod); return returned; } } : state };
                    const result = attempt(name + '-optional-' + results.length, () => descriptor.get.call(value));
                    check(!!result.threw === (state === false || state === 0), 'nullish backend test');
                    const expected = state === 'backend' && returned != null ? returned : field ? token : null;
                    if (!result.threw) check(Object.is(result.value, expected), 'nullish fallback preserves falsy values');
                    results.push({ name, value: result.threw ? 'error' : scalar(result.value), error: result.error?.name }); save('backend-get');
                }
            }
            if (descriptor.set) {
                for (const state of [null, undefined, false, 0, backend]) {
                    const value = { _native: state };
                    const result = attempt(name + '-set-' + results.length, () => descriptor.set.call(value, token));
                    check(value[field] === token && !!result.threw === (state === false || state === 0), 'write before optional backend'); save('backend-set');
                }
            }
        }
        const font = Object.getOwnPropertyDescriptor(proto, 'font'), system = Object.getOwnPropertyDescriptor(proto, 'useSystemFont'), cache = Object.getOwnPropertyDescriptor(proto, 'cacheMode');
        for (const input of [null, false, 0, token]) {
            const value = make(); call('font-set-' + results.length, () => font.set.call(value, input));
            results.push({ name: 'font-state', font: scalar(value._font), atlas: scalar(value._fontAtlas), system: value._isSystemFontUsed }); save('font');
        }
        for (const hook of ['_syncFont', 'updateRenderData', '_acquireLetterTexture']) {
            const value = make(); value[hook] = function () { trace.push('throw:' + hook); throw raw; };
            check(attempt('font-hook-error-' + hook, () => font.set.call(value, token)).error === raw && value._font === token && value._fontAtlas === null, 'font partial state'); save('font-hook-error');
        }
        const atlasWrite = make(); Object.defineProperty(atlasWrite, '_fontAtlas', { set() { throw raw; } });
        check(attempt('font-atlas-write-error', () => font.set.call(atlasWrite, token)).error === raw && atlasWrite._font === token && atlasWrite._isSystemFontUsed === false, 'font write order');
        for (const input of [true, false, 0, 1, 0n, 1n, token]) {
            const value = make(); value._isSystemFontUsed = true; value._font = token;
            Object.defineProperty(value, 'font', { set(input) { trace.push(['font-property', scalar(input)]); } });
            call('system-set-' + results.length, () => system.set.call(value, input));
            results.push({ name: 'system-state', value: value._isSystemFontUsed }); save('system');
        }
        for (const hook of ['_releaseLetterTexture', 'updateRenderData', '_acquireLetterTexture']) {
            const value = make(); value[hook] = function () { trace.push('throw:' + hook); throw raw; };
            check(attempt('cache-error-' + hook, () => cache.set.call(value, 2)).error === raw, 'cache raw error');
            check(value._cacheMode === (hook === '_releaseLetterTexture' ? 0 : 2), 'cache partial state'); save('cache-error');
        }
        for (const input of [0, 2, token]) { const value = make(); call('cache-set-' + results.length, () => cache.set.call(value, input)); save('cache'); }
        for (const name of ['outlineColor', 'shadowColor', 'shadowOffset']) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name), field = '_' + name;
            const data = { set(input) { trace.push(['value-set', input === token]); return raw; } }, value = make(); value[field] = data;
            call(name + '-same', () => descriptor.set.call(value, data)); save('value-same');
            call(name + '-set', () => descriptor.set.call(value, token)); save('value-set');
            value[field] = { set() { throw raw; } };
            check(attempt(name + '-set-error', () => descriptor.set.call(value, token)).error === raw, 'value raw error'); save('value-error');
        }
        for (const input of [undefined, false, null, token]) {
            call('update-' + String(input === token ? 'token' : input), () => proto.updateRenderData.call(make(), input)); save('update');
        }
        for (const state of [null, undefined, false, 0, backend]) {
            const value = { _native: state }, color = { get r() { trace.push('r'); return 1; }, get g() { trace.push('g'); return 2; }, get b() { trace.push('b'); return 3; }, get a() { trace.push('a'); return 4; } };
            const result = attempt('entity-color-' + results.length, () => proto.setEntityColor.call(value, color));
            check(!!result.threw === (state === false || state === 0), 'entity optional backend'); save('entity');
        }
        const previousInstance = Object.getOwnPropertyDescriptor(cc.BitmapFont, Symbol.hasInstance);
        const bitmap = { get spriteFrame() { trace.push('bitmap-frame'); return token; }, get fontSize() { trace.push('bitmap-size'); return 19; } };
        try {
            Object.defineProperty(cc.BitmapFont, Symbol.hasInstance, { configurable: true, value(value) { trace.push('instanceof'); return value === bitmap; } });
            const frame = Object.getOwnPropertyDescriptor(proto, 'spriteFrame').get, size = Object.getOwnPropertyDescriptor(proto, '_bmFontOriginalSize').get;
            check(call('bitmap-frame', () => frame.call({ _font: bitmap })) === token, 'bitmap frame'); save('bitmap-frame');
            check(call('bitmap-size', () => size.call({ _font: bitmap })) === 19, 'bitmap size'); save('bitmap-size');
            check(call('char-frame', () => frame.call({ _font: null, _cacheMode: cc.Label.CacheMode.CHAR, _letterTexture: token })) === token, 'CHAR frame'); save('char-frame');
            check(call('ttf-frame-property', () => frame.call({ _font: null, _cacheMode: 0, get ttfSpriteFrame() { trace.push('ttf-property'); return token; } })) === token, 'TTF property'); save('ttf-frame');
        } finally { if (previousInstance) Object.defineProperty(cc.BitmapFont, Symbol.hasInstance, previousInstance); else delete cc.BitmapFont[Symbol.hasInstance]; }
        const material = Object.getOwnPropertyDescriptor(proto, 'customMaterial');
        for (const name of ['contentWidth', 'actualFontSize', 'ttfSpriteFrame']) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name), value = make();
            Object.defineProperty(value, '_native', { get() { trace.push('native-get'); throw raw; } });
            check(attempt(name + '-native-get-error', () => descriptor.get.call(value)).error === raw, 'native getter raw error'); save('native-error');
        }
        for (const name of ['outlineColor', 'shadowColor', 'shadowOffset']) {
            const descriptor = Object.getOwnPropertyDescriptor(proto, name), value = make(); let reads = 0;
            Object.defineProperty(value, '_' + name, { get() { trace.push('value-read:' + ++reads); return reads === 1 ? {} : { set(input) { trace.push(['selected-set', input === token]); } }; } });
            call(name + '-value-reread', () => descriptor.set.call(value, token)); check(reads === 2, 'value field reread'); save('value-reread');
        }
        const offsetValue = make(); offsetValue._shadowOffset = { set() { trace.push('offset-set'); } };
        const offsetInput = { get x() { trace.push('offset-x'); return 3; }, get y() { trace.push('offset-y'); throw raw; } };
        check(attempt('shadow-offset-y-error', () => Object.getOwnPropertyDescriptor(proto, 'shadowOffset').set.call(offsetValue, offsetInput)).error === raw, 'offset argument raw error'); save('offset-error');
        const backendWrite = make(); Object.defineProperty(backendWrite, '_native', { get() { trace.push('cache-native-get'); throw raw; } });
        check(attempt('cache-native-get-error', () => cache.set.call(backendWrite, 2)).error === raw && backendWrite._cacheMode === 2, 'cache write precedes backend read'); save('cache-native-error');
        const materialValue = make(); let materialReads = 0;
        Object.defineProperty(materialValue, '_native', { get() { trace.push('material-native:' + ++materialReads); return backend; } });
        call('material-native-reread', () => material.set.call(materialValue, token)); check(materialReads >= 2, 'material truthy backend reread'); save('material-reread');
        for (const state of [null, undefined, false, 0, backend]) {
            const value = make(); value._native = state; call('material-set-' + results.length, () => material.set.call(value, token));
            check(value._customMaterial === token, 'material field'); save('material');
        }
        const host = new cc.Node('real-label'); host.active = false; const label = host.addComponent(cc.Label);
        call('real-text', () => { label.text = 19; }); check(label.text === '19', 'real text normalization');
        call('real-cache-char', () => { label.cacheMode = cc.Label.CacheMode.CHAR; });
        const direct = !!label._native; check(!!label.spriteFrame === direct, 'CHAR texture follows native backend availability');
        call('real-shadow-offset', () => { label.shadowOffset = new cc.Vec2(3, 4); });
        call('real-outline', () => { label.outlineColor = new cc.Color(1, 2, 3, 4); });
        const actual = call('real-material-new', () => new cc.Material());
        call('real-material-set', () => { label.customMaterial = actual; }); check(label.customMaterial === actual, 'real material identity');
        call('real-material-clear', () => { label.customMaterial = null; });
        call('real-cache-none', () => { label.cacheMode = cc.Label.CacheMode.NONE; }); check(label._letterTexture === null, 'CHAR texture release');
        const bitmapAsset = new cc.BitmapFont(), bitmapFrame = new cc.SpriteFrame(), ttfAsset = new cc.Font();
        bitmapAsset.spriteFrame = bitmapFrame; bitmapAsset.fontSize = 21;
        for (const [name, suffix] of [['spriteFrame', 'SpriteFrame'], ['fontSize', 'FontSize']]) {
            const descriptor = Object.getOwnPropertyDescriptor(cc.BitmapFont.prototype, name);
            const owner = { ['get' + suffix]() { trace.push('bitmap-get'); return token; }, ['set' + suffix](value) { trace.push(['bitmap-set', value === token]); return raw; } };
            check(call('bitmap-' + name + '-borrowed-get', () => descriptor.get.call(owner)) === token, 'bitmap getter override');
            check(call('bitmap-' + name + '-borrowed-set', () => descriptor.set.call(owner, token)) === undefined, 'bitmap setter result discarded'); save('bitmap-property');
            Object.defineProperty(owner, 'get' + suffix, { get() { throw raw; } });
            check(attempt('bitmap-' + name + '-raw-error', () => descriptor.get.call(owner)).error === raw, 'bitmap property raw error');
            owner['set' + suffix] = function () { throw raw; };
            check(attempt('bitmap-' + name + '-setter-error', () => descriptor.set.call(owner, token)).error === raw, 'bitmap setter raw error');
        }
        call('real-font-bitmap-set', () => { label.font = bitmapAsset; }); check(label.font === bitmapAsset && !label.useSystemFont, 'bitmap font identity');
        check(call('real-font-bitmap-frame', () => label.spriteFrame) === bitmapFrame, 'real bitmap frame identity');
        check(call('real-font-bitmap-size', () => label._bmFontOriginalSize) === 21, 'real bitmap size');
        call('real-font-ttf-set', () => { label.font = ttfAsset; }); check(label.font === ttfAsset && !label.useSystemFont, 'TTF font identity');
        call('real-font-system-set', () => { label.useSystemFont = true; }); check(label.font === null && label.useSystemFont, 'system font clears asset');
        host._destroyImmediate(); actual.destroy(); bitmapAsset.destroy(); bitmapFrame.destroy(); ttfAsset.destroy();
        driver.action = driver.result = null; director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'sample-2.json' : 'sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results }), sampleFile);
        console.log('LABEL_PUBLIC ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
