function installCameraCoordinateFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Camera coordinate'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('CAMERA_COORDINATE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ': ' + JSON.stringify(a));
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'camera-coordinate-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const xyz = v => [v.x, v.y, v.z];
        const signature = fn => ({ name: fn.name, length: fn.length, keys: Reflect.ownKeys(fn).map(String) });
        const proto = cc.Camera.prototype, raw = Symbol('coordinate failure'), input = { x: 3, y: 7, z: 11 };
        const partial = {};
        Object.defineProperty(partial, 'y', { value: 0, writable: false });
        check(attempt('vector-static-partial-write', () => cc.Vec3.set(partial, 1, 2, 3)).error instanceof TypeError && partial.x === 1 && !Object.hasOwn(partial, 'z'), 'Vec3 static partial write');
        const partialMatrix = {};
        Object.defineProperty(partialMatrix, 'm01', { set() { throw raw; } });
        check(attempt('matrix-static-partial-write', () => cc.Mat4.set(partialMatrix, 1, 2)).error === raw && partialMatrix.m00 === 1 && !Object.hasOwn(partialMatrix, 'm02'), 'Mat4 static partial write');
        results.push({ vector: signature(cc.Vec3.set), matrix: signature(cc.Mat4.set), partial: partial.x, partialMatrix: partialMatrix.m00 });
        const ray = call('ray-create-default', () => cc.geometry.Ray.create());
        equal([xyz(ray.o), xyz(ray.d), ray.type], [[0, 0, 0], [0, 0, 1], 1], 'Ray defaults');
        const customRay = call('ray-create-values', () => cc.geometry.Ray.create(-0, NaN, null, 4, 5, 6));
        equal([xyz(customRay.o), xyz(customRay.d)], [[0, 0, 0], [4, 5, 6]], 'Ray scalar normalization');
        check(attempt('ray-create-null', () => cc.geometry.Ray.create(null)).error instanceof TypeError, 'Ray Vec3 object overload rejects null');
        const typed = call('ray-type-borrowed', () => Object.getOwnPropertyDescriptor(cc.geometry.Ray.prototype, 'type').get.call({ get _type() { trace.push('type'); return 71; } }));
        check(typed === 71, 'borrowed Ray type'); results.push({ trace: trace.splice(0), create: signature(cc.geometry.Ray.create) });
        for (const name of ['worldToScreen', 'screenToWorld', 'screenPointToRay', 'convertToUINode']) {
            const out = {}, fake = { _camera: null }, args = name === 'screenPointToRay' ? [2, 4, out] : name === 'convertToUINode' ? [input, {}, out] : [input, out];
            check(call(name + '-null-supplied', () => proto[name].apply(fake, args)) === out, 'null camera output identity');
            results.push(signature(proto[name]));
        }
        const empty = call('world-default-output', () => proto.worldToScreen.call({ _camera: null }, input));
        check(empty instanceof cc.Vec3, 'world default Vec3'); equal(xyz(empty), [0, 0, 0], 'world default value');
        const defaultRay = call('ray-default-output', () => proto.screenPointToRay.call({ _camera: null }, 1, 2));
        check(defaultRay instanceof cc.geometry.Ray, 'ray default class'); equal(xyz(defaultRay.d), [0, 0, 1], 'ray default direction');
        const world = { sent: true };
        const nodeReceiver = { get node() { trace.push('node'); return { get getWorldPosition() { trace.push('method'); return function () { trace.push('position'); return world; }; } }; }, get _camera() { trace.push('camera'); return null; } };
        check(call('screen-default-node', () => proto.screenToWorld.call(nodeReceiver, input)) === world, 'default Node return'); results.push(trace.splice(0));
        const factory = Object.getOwnPropertyDescriptor(cc.geometry.Ray, 'create');
        Object.defineProperty(cc.geometry.Ray, 'create', { configurable: true, get() { trace.push('factory'); return function () { trace.push('create'); return world; }; } });
        try { check(call('ray-dynamic-factory', () => proto.screenPointToRay.call({ _camera: null }, 1, 2)) === world, 'dynamic Ray factory'); }
        finally { Object.defineProperty(cc.geometry.Ray, 'create', factory); }
        results.push(trace.splice(0));
        const rayObject = call('ray-create-object-overload', () => cc.geometry.Ray.create({ get x() { trace.push('x'); return 2; }, get y() { trace.push('y'); return 3; }, get z() { trace.push('z'); return 4; } }, 0, 0, 5, 6, 7));
        results.push({ origin: xyz(rayObject.o), direction: xyz(rayObject.d), trace: trace.splice(0) });
        for (const name of ['worldToScreen', 'screenToWorld', 'screenPointToRay']) {
            const out = {}, backend = { get [name]() { trace.push('method'); return function (...args) { trace.push(['call', this === backend, args[0] === out, args.length]); return raw; }; } };
            const receiver = { get _camera() { trace.push('camera'); return backend; } };
            check(call(name + '-dynamic-backend', () => proto[name].apply(receiver, name === 'screenPointToRay' ? [5, 7, out] : [input, out])) === out, 'backend return ignored');
            equal(trace.slice(0, 3), ['camera', 'camera', 'method'], 'backend lookup order'); results.push(trace.splice(0));
            check(attempt(name + '-raw-error', () => proto[name].apply({ get _camera() { throw raw; } }, name === 'screenPointToRay' ? [1, 2, out] : [input, out])).error === raw, 'raw camera error');
        }
        const point = {}; for (const name of ['x', 'y', 'z']) Object.defineProperty(point, name, { get() { trace.push(name); return input[name]; } });
        const output = { get set() { trace.push('set'); return function (...args) { trace.push(['assign', ...args]); return raw; }; } };
        for (const name of ['convertToNodeSpaceAR', 'convertToWorldSpaceAR']) {
            const backendName = name + 'XYZ';
            const backend = { get [backendName]() { trace.push('method'); return function (...args) { trace.push(['backend', ...args]); return point; }; } };
            const receiver = { get _native() { trace.push('native'); return backend; } };
            check(call(name + '-dynamic', () => cc.UITransform.prototype[name].call(receiver, point, output)) === output, 'UI returns output');
            equal(trace.splice(0), ['native', 'native', 'method', 'x', 'y', 'z', ['backend', 3, 7, 11], 'set', 'x', 'y', 'z', ['assign', 3, 7, 11]], 'UI conversion order');
            check(call(name + '-fallback', () => cc.UITransform.prototype[name].call({ _native: null }, input, output)) === output, 'UI fallback output');
            results.push(trace.splice(0));
            const fallback = call(name + '-default-output', () => cc.UITransform.prototype[name].call({ _native: null }, input));
            equal(xyz(fallback), [3, 7, 11], 'UI default vector');
            check(attempt(name + '-raw-error', () => cc.UITransform.prototype[name].call({ get _native() { throw raw; } }, input, output)).error === raw, 'UI raw error');
        }
        const nodeOutput = { get set() { trace.push('set'); return function (...args) { trace.push(args.length); return raw; }; } };
        check(call('node-world-return', () => cc.Node.prototype.getWorldPosition.call({ _getWorldPosition() { trace.push('position'); } }, nodeOutput)) === raw, 'Node returns set result');
        equal(trace.splice(0), ['position', 'set', 3], 'Node lookup order');
        check(attempt('node-world-raw-error', () => cc.Node.prototype.getWorldPosition.call({ _getWorldPosition() { throw raw; } })).error === raw, 'Node raw error');
        const view = cc.view, viewDescriptors = Object.getOwnPropertyDescriptors(view);
        const visible = call('view-visible-borrowed', () => view.getVisibleSize.call({ get _visibleRect() { trace.push('rect'); return { get width() { trace.push('width'); return 13; }, get height() { trace.push('height'); return 17; } }; } }));
        equal([visible.width, visible.height], [13, 17], 'visible size values');
        equal(trace.splice(0), ['rect', 'width', 'rect', 'height'], 'visible rect repeated lookup');
        const sizeObject = { get width() { trace.push('object-width'); return 23; }, get height() { trace.push('object-height'); return 29; } };
        const visibleObject = call('view-visible-object-overload', () => view.getVisibleSize.call({ _visibleRect: { width: sizeObject, height: 99 } }));
        equal([visibleObject.width, visibleObject.height], [23, 29], 'visible Size object overload'); results.push(trace.splice(0));
        check(attempt('view-visible-null-error', () => view.getVisibleSize.call({ _visibleRect: { width: null, height: 7 } })).error instanceof TypeError, 'visible null Size input');
        check(attempt('view-visible-raw-error', () => view.getVisibleSize.call({ get _visibleRect() { throw raw; } })).error === raw, 'visible raw getter error');
        const sizeParent = Object.getPrototypeOf(cc.Size);
        Object.setPrototypeOf(cc.Size, function () { trace.push(['parent', new.target === cc.Size]); return { parent: true }; });
        try {
            const changed = call('view-visible-dynamic-size-parent', () => view.getVisibleSize.call({ _visibleRect: { width: 31, height: 37 } }));
            check(changed.parent && changed.width === 31 && changed.height === 37, 'visible dynamic Size parent');
        } finally { Object.setPrototypeOf(cc.Size, sizeParent); }
        results.push(trace.splice(0));
        const viewMethods = ['getVisibleSize', 'getScaleX', 'getScaleY'];
        for (const [name, value] of [['getVisibleSize', { width: 800, height: 600 }], ['getScaleX', 2], ['getScaleY', 4]]) Object.defineProperty(view, name, { configurable: true, value() { trace.push(name); return value; } });
        let shared;
        const receiver = { _camera: { width: 400, height: 200 }, worldToScreen(_input, out) { trace.push('world'); shared = out; out.x = 60; out.y = 80; out.z = 5; } };
        const ui = { getComponent(name) { trace.push(name); return { convertToNodeSpaceAR(value, out) { trace.push('convert'); out.x = value.x; out.y = value.y; out.z = value.z; return raw; } }; } };
        try {
            const out = call('ui-default-output', () => proto.convertToUINode.call(receiver, input, ui));
            equal(xyz(out), [330, 295, 5], 'UI coordinate math'); results.push({ values: xyz(out), trace: trace.splice(0) });
            const previous = shared;
            const supplied = {};
            check(call('ui-shared-temporary', () => proto.convertToUINode.call(receiver, input, ui, supplied)) === supplied && previous === shared, 'shared temporary across calls');
            results.push({ values: xyz(supplied), trace: trace.splice(0) });
            const untouched = { x: 42 };
            check(call('ui-missing-transform', () => proto.convertToUINode.call(receiver, input, { getComponent() { return null; } }, untouched)) === untouched && untouched.x === 42, 'missing UI returns untouched output'); trace.length = 0;
            const bigint = { _camera: { width: 1n }, worldToScreen(_input, out) { out.x = 1; } };
            const error = attempt('ui-bigint-error', () => proto.convertToUINode.call(bigint, input, ui, {})).error;
            check(error instanceof TypeError, 'UI bigint arithmetic'); results.push({ error: error.name, message: error.message }); trace.length = 0;
            let depth = 0, first, nested;
            const reentrant = { _camera: { width: 0, height: 0 }, worldToScreen(_input, out) { if (!depth++) { first = out; nested = proto.convertToUINode.call(reentrant, input, ui, {}); } else { check(first === out, 'reentry temporary identity'); out.x = 4; out.y = 8; out.z = 9; } } };
            const reentered = call('ui-reentrant-temporary', () => proto.convertToUINode.call(reentrant, input, ui, {}));
            results.push({ nested: xyz(nested), outer: xyz(reentered) }); trace.length = 0;
        } finally { for (const name of viewMethods) { if (viewDescriptors[name]) Object.defineProperty(view, name, viewDescriptors[name]); else delete view[name]; } }
        const owner = new cc.Node('coordinate-camera'); owner.active = false;
        const camera = owner.addComponent(cc.Camera); camera._createCamera();
        const uiOwner = new cc.Node('coordinate-ui'); director.getScene().addChild(uiOwner); const transform = uiOwner.addComponent(cc.UITransform);
        owner.setPosition(13, 17, 23); uiOwner.setPosition(7, 11, 3);
        const actualPosition = call('actual-node-world-default', () => owner.getWorldPosition());
        equal(xyz(actualPosition), [13, 17, 23], 'actual Node world position');
        const local = call('actual-ui-local-default', () => transform.convertToNodeSpaceAR(input));
        const global = call('actual-ui-world-default', () => transform.convertToWorldSpaceAR(input));
        results.push({ local: xyz(local), global: xyz(global) });
        const v = new cc.Vec3(), r = cc.geometry.Ray.create(), p = { x: 50, y: 70, z: 0.3 };
        for (const projection of [cc.Camera.ProjectionType.ORTHO, cc.Camera.ProjectionType.PERSPECTIVE]) {
            camera.projection = projection; camera.camera.update(true);
            const converted = {};
            for (const name of ['worldToScreen', 'screenToWorld', 'screenPointToRay']) {
                const value = call('actual-' + name + '-' + projection, () => name === 'screenPointToRay' ? camera[name](50, 70, r) : camera[name](p, v));
                converted[name] = name === 'screenPointToRay' ? [xyz(value.o), xyz(value.d)] : xyz(value);
            }
            const def = call('actual-screen-default-' + projection, () => camera.screenToWorld(p)); converted.defaultWorld = xyz(def);
            const defaultRay = call('actual-ray-default-' + projection, () => camera.screenPointToRay(50, 70)); converted.defaultRay = [xyz(defaultRay.o), xyz(defaultRay.d)];
            results.push(converted);
        }
        const matrix = new cc.Mat4(), matrixOut = new cc.Mat4();
        call('actual-world-matrix', () => camera.camera.worldMatrixToScreen(matrixOut, matrix, 640, 480));
        results.push(Array.from({ length: 16 }, (_, i) => matrixOut['m' + String(i).padStart(2, '0')]));
        const vectorSet = Object.getOwnPropertyDescriptor(cc.Vec3, 'set');
        Object.defineProperty(cc.Vec3, 'set', { configurable: true, get() { trace.push('Vec3.set'); return function (out, ...args) { trace.push([out === v, args.length]); return raw; }; } });
        try { check(call('actual-dynamic-vector-set', () => camera.worldToScreen(input, v)) === v, 'render vector set ignores return'); }
        finally { Object.defineProperty(cc.Vec3, 'set', vectorSet); }
        results.push(trace.splice(0));
        const matrixSet = Object.getOwnPropertyDescriptor(cc.Mat4, 'set');
        Object.defineProperty(cc.Mat4, 'set', { configurable: true, get() { trace.push('Mat4.set'); return function (out, ...args) { trace.push([out === matrixOut, args.length]); return raw; }; } });
        try { check(call('actual-dynamic-matrix-set', () => camera.camera.worldMatrixToScreen(matrixOut, matrix, 640, 480)) === matrixOut, 'render matrix set ignores return'); }
        finally { Object.defineProperty(cc.Mat4, 'set', matrixSet); }
        results.push(trace.splice(0));
        const rawOutput = { set x(value) { trace.push('x'); }, set y(value) { trace.push('y'); throw raw; } };
        check(attempt('actual-output-partial-error', () => camera.worldToScreen(input, rawOutput)).error === raw, 'render partial output error');
        equal(trace.splice(0), ['x', 'y'], 'render partial write order');
        check(attempt('actual-input-raw-error', () => camera.worldToScreen({ get x() { throw raw; } }, v)).error === raw, 'render raw input error');
        check(attempt('actual-input-bigint-error', () => camera.worldToScreen({ x: 1n }, v)).error instanceof TypeError, 'typed array bigint input');
        const rayTrace = { get o() { trace.push('o'); return {}; }, get d() { trace.push('d'); return {}; } };
        call('actual-ray-output-lookups', () => camera.screenPointToRay(50, 70, rayTrace));
        equal(trace.splice(0), ['o', 'o', 'o', 'd', 'd', 'd'], 'ray repeated output lookups');
        const uiConverted = call('actual-camera-to-ui', () => camera.convertToUINode(input, uiOwner));
        results.push(xyz(uiConverted));
        owner._destroyImmediate(); uiOwner._destroyImmediate();
        driver.action = driver.result = null;
        for (let i = 0; i < 3; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        director.resume();
        console.log('CAMERA_COORDINATE ' + JSON.stringify({ native, restarted, observations, results }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
