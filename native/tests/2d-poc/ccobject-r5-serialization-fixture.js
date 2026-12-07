ccObjectLifecycleCaseNames = () => ['r5-prefab-roundtrip', 'r5-scene-roundtrip', 'r5-scene-globals-roundtrip'];

runCCObjectLifecycleCase = function (cc, caseName) {
    const { Prefab, Scene, SceneAsset, Node, UIOpacity, TextureCube, director } = cc;
    const { PrefabInfo } = Prefab._utils;
    const CCObject = cc.Object || globalThis.cc.Object;
    const trace = [];
    director.pause();

    // The runtime does not ship the editor writer. Encode the fields under test
    // from live objects, requiring the same metadata the editor writer reads.
    const fields = {
        'cc.Prefab': ['_name', 'data', 'optimizationPolicy', 'persistent'],
        'cc.PrefabInfo': ['root', 'asset', 'fileId'],
        'cc.SceneAsset': ['_name', 'scene'],
        'cc.Scene': ['_name', '_children', '_prefab', '_globals', 'autoReleaseAssets'],
        'cc.Node': ['_name', '_parent', '_children', '_components', '_prefab', '_lpos'],
        'cc.UIOpacity': ['node', '_opacity'],
        'cc.SceneGlobals': ['ambient', 'shadows', '_skybox', 'fog', 'octree', 'skin', 'lightProbeInfo', 'postSettings',
            'bakedWithStationaryMainLight', 'bakedWithHighpLightmap'],
        'cc.AmbientInfo': ['_skyIllumHDR', '_skyIllumLDR', '_skyColorHDR', '_skyColorLDR', '_groundAlbedoHDR', '_groundAlbedoLDR'],
        'cc.ShadowsInfo': ['_enabled', '_distance', '_normal', '_shadowColor', '_size'],
        'cc.SkyboxInfo': ['_envmapHDR', '_diffuseMapHDR', '_rotationAngle'],
        'cc.FogInfo': ['_fogDensity', '_fogStart', '_fogColor'],
        'cc.OctreeInfo': ['_depth', '_minPos', '_maxPos'],
        'cc.SkinInfo': ['_blurRadius'],
        'cc.LightProbeInfo': ['_giScale'],
        'cc.PostSettingsInfo': ['_toneMappingType'],
    };
    const wireNames = {
        _envmapHDR: '_envmap', _skyColorHDR: '_skyColor', _skyIllumHDR: '_skyIllum', _groundAlbedoHDR: '_groundAlbedo',
    };
    const valueTypes = {
        _lpos: 'cc.Vec3', _normal: 'cc.Vec3', _minPos: 'cc.Vec3', _maxPos: 'cc.Vec3', _size: 'cc.Vec2',
        _fogColor: 'cc.Color', _shadowColor: 'cc.Color', _skyColorHDR: 'cc.Vec4', _skyColorLDR: 'cc.Vec4',
        _groundAlbedoHDR: 'cc.Vec4', _groundAlbedoLDR: 'cc.Vec4',
    };
    const valueFields = {
        'cc.Color': ['r', 'g', 'b', 'a'], 'cc.Vec2': ['x', 'y'], 'cc.Vec3': ['x', 'y', 'z'], 'cc.Vec4': ['x', 'y', 'z', 'w'],
    };
    const serialize = (root, external = new Map()) => {
        const ids = new Map(), table = [];
        const write = (value) => {
            if (value == null || typeof value !== 'object') return value;
            if (external.has(value)) return { __uuid__: external.get(value) };
            if (ids.has(value)) return { __id__: ids.get(value) };
            const type = cc.js.getClassName(value);
            const id = table.length;
            ids.set(value, id);
            const entry = Array.isArray(value) ? [] : {};
            table.push(entry);
            if (fields[type]) {
                entry.__type__ = type;
                for (const key of fields[type]) {
                    if (!value.constructor.__values__?.includes(key)) throw Error(`${type}.${key} lacks serialization metadata`);
                    const item = value[key], valueType = valueTypes[key], wireName = wireNames[key] || key;
                    if (item === undefined) continue;
                    if (valueType && item) {
                        entry[wireName] = { __type__: valueType };
                        for (const axis of valueFields[valueType]) entry[wireName][axis] = item[axis];
                    } else entry[wireName] = write(item);
                }
            } else if (Array.isArray(value)) {
                for (const item of value) entry.push(write(item));
            } else if (Object.getPrototypeOf(value) === Object.prototype) {
                for (const [key, item] of Object.entries(value)) entry[key] = write(item);
            } else throw Error(`Unexpected fixture type ${type}`);
            return { __id__: id };
        };
        write(root);
        return JSON.stringify(table);
    };
    const restore = (bytes, assets = new Map()) => {
        const details = new cc.deserialize.Details();
        const root = cc.deserialize(bytes, details);
        details.uuidList.forEach((uuid, index) => {
            if (!assets.has(uuid)) throw Error(`Unknown fixture asset ${uuid}`);
            details.uuidObjList[index][details.uuidPropList[index]] = assets.get(uuid);
        });
        return root;
    };
    const configurePrefab = (node, root, asset, fileId) => {
        node._prefab = Object.assign(new PrefabInfo(), { root, asset, fileId });
    };
    const nodeWithOpacity = (name, opacity) => {
        const node = new Node(name);
        node.addComponent(UIOpacity).opacity = opacity;
        node.setPosition(2, 3, 0);
        return node;
    };
    const flush = () => CCObject._deferredDestroy();

    if (caseName === 'r5-prefab-roundtrip') {
        const prefab = new Prefab();
        prefab.name = 'Shared template';
        prefab.persistent = true;
        const root = prefab.data = new Node('template');
        const child = nodeWithOpacity('leaf', 123);
        root.addChild(child);
        configurePrefab(root, root, prefab, 'root');
        configurePrefab(child, root, prefab, 'leaf');
        const container = { prefab, again: prefab };
        const bytes = serialize(container);
        const inspect = ({ prefab: copy, again }) => {
            const node = copy.data, leaf = node.children[0], opacity = leaf.getComponent(UIOpacity);
            return [copy === again, node._prefab.asset === copy,
                node._prefab.root === node, leaf._prefab.root === node, leaf._prefab.asset === copy, leaf.parent === node,
                opacity.node === leaf, opacity.opacity, leaf.position.x, leaf.position.y, copy.persistent, copy.name];
        };
        const copy = restore(bytes);
        trace.push(['decoded', ...inspect(copy)]);
        trace.push(['second-pass', ...inspect(restore(serialize(copy)))]);
        const a = cc.instantiate(copy.prefab), b = cc.instantiate(copy.prefab);
        trace.push(['instantiated', a !== b, a !== copy.prefab.data, a.children[0] !== b.children[0],
            a.children[0].getComponent(UIOpacity).opacity, b.children[0].getComponent(UIOpacity).opacity,
            a.children[0].parent === a, b.children[0].parent === b]);
        if (globalThis.jsb) {
            if (!copy.prefab.validate() || new Prefab().validate()) throw Error('Prefab validation did not read native data');
            copy.prefab.createNode((err, node) => {
                if (err || node === copy.prefab.data || node.name !== copy.prefab.name || node.children[0].getComponent(UIOpacity).opacity !== 123) {
                    throw Error('Prefab.createNode did not assemble the named prefab graph');
                }
                node.destroy();
            });
        }
        const oldRoot = copy.prefab.data, oldChild = oldRoot.children[0], oldComponent = oldChild.getComponent(UIOpacity);
        a.destroy();
        b.destroy();
        copy.prefab.destroy();
        oldRoot.destroy();
        flush();
        trace.push(['destroyed', cc.isValid(copy.prefab), cc.isValid(oldRoot), cc.isValid(oldChild), cc.isValid(oldComponent), copy.prefab.data == null]);
        const rebuilt = restore(bytes);
        trace.push(['rebuilt', rebuilt.prefab !== copy.prefab && rebuilt.prefab.data !== oldRoot, ...inspect(rebuilt)]);
        const instance = cc.instantiate(rebuilt.prefab);
        trace.push(['rebuilt-instance', instance !== rebuilt.prefab.data, instance.children[0].getComponent(UIOpacity).opacity]);
    } else if (caseName === 'r5-scene-roundtrip') {
        const scene = new Scene('roundtrip');
        const child = nodeWithOpacity('leaf', 91);
        scene.addChild(child);
        scene.autoReleaseAssets = true;
        const asset = new SceneAsset();
        asset.name = 'roundtrip asset';
        asset.scene = scene;
        configurePrefab(child, scene, null, 'leaf');
        const container = { asset, scene, child };
        const bytes = serialize(container);
        const inspect = (graph) => {
            const { scene: loaded, child: leaf } = graph;
            const opacity = leaf.getComponent(UIOpacity);
            return [graph.asset.scene === loaded, leaf.parent === loaded,
                leaf === loaded.children[0], leaf._prefab.root === loaded, opacity.node === leaf,
                opacity.opacity, opacity.enabledInHierarchy, loaded.autoReleaseAssets, graph.asset.name];
        };
        const copy = restore(bytes);
        trace.push(['decoded', ...inspect(copy)]);
        trace.push(['second-pass', ...inspect(restore(serialize(copy)))]);
        director.runSceneImmediate(copy.asset);
        trace.push(['published', director.getScene() === copy.scene, ...inspect(copy)]);
        copy.asset.destroy();
        flush();
        trace.push(['asset-destroyed', copy.asset.scene == null, cc.isValid(copy.scene), director.getScene() === copy.scene, copy.child.activeInHierarchy]);
        const oldComponent = copy.child.getComponent(UIOpacity);
        director.runSceneImmediate(new Scene('away'));
        trace.push(['scene-destroyed', cc.isValid(copy.scene), cc.isValid(copy.child), cc.isValid(oldComponent)]);
        const rebuilt = restore(bytes);
        director.runSceneImmediate(rebuilt.asset);
        trace.push(['rebuilt', rebuilt.scene !== copy.scene && rebuilt.child !== copy.child, ...inspect(rebuilt)]);
    } else {
        const first = new Scene('first'), second = new Scene('second'), third = new Scene('third');
        first.addChild(nodeWithOpacity('first-child', 88));
        second.addChild(nodeWithOpacity('second-child', 99));
        first.globals.bakedWithStationaryMainLight = true;
        first.globals.bakedWithHighpLightmap = true;
        first.globals.fog.fogDensity = 0.375;
        first.globals.fog.fogStart = 8;
        first.globals.fog.fogColor = new cc.Color(21, 34, 55, 255);
        first.globals.skybox.rotationAngle = 15;
        first.globals.ambient._skyColorHDR = new cc.Vec4(0.125, 0.25, 0.5, 1);
        first.globals.ambient._skyColorLDR = new cc.Vec4(0.25, 0.5, 0.625, 1);
        first.globals.ambient._groundAlbedoHDR = new cc.Vec4(0.375, 0.5, 0.75, 1);
        first.globals.ambient._groundAlbedoLDR = new cc.Vec4(0.625, 0.5, 0.75, 1);
        first.globals.shadows._normal = new cc.Vec3(1, 0, 0);
        first.globals.shadows._shadowColor = new cc.Color(23, 45, 67, 89);
        first.globals.shadows._size = new cc.Vec2(256, 512);
        first.globals.octree._minPos = new cc.Vec3(-32, -64, -128);
        first.globals.octree._maxPos = new cc.Vec3(32, 64, 128);
        second._globals = first.globals;
        third.globals.fog = first.globals.fog;
        const texture = new TextureCube();
        first.globals.skybox._envmapHDR = texture;
        first.globals.skybox._diffuseMapHDR = texture;
        const external = new Map([[texture, 'r5-shared-cube']]);
        const assets = new Map([['r5-shared-cube', texture]]);
        const bytes = serialize({ first, second, third, globals: first.globals }, external);
        const inspect = ({ first, second, third, globals }) => [
            first.globals === globals, second.globals === globals, third.globals !== globals, third.globals.fog === globals.fog,
            globals.bakedWithStationaryMainLight, globals.bakedWithHighpLightmap, globals.fog.fogDensity, globals.fog.fogStart,
            globals.fog.fogColor.r, globals.skybox.rotationAngle, globals.skybox._envmapHDR === texture, globals.skybox._diffuseMapHDR === texture,
            globals.ambient._skyColorHDR.x, globals.ambient._skyColorLDR.x, globals.ambient._groundAlbedoHDR.x, globals.ambient._groundAlbedoLDR.x,
            globals.shadows._normal.x, globals.shadows._shadowColor.a, globals.shadows._size.x,
            globals.octree._minPos.x, globals.octree._maxPos.x,
        ];
        const copy = restore(bytes, assets);
        trace.push(['decoded', ...inspect(copy)]);
        if (globalThis.jsb) {
            const replacement = third.globals.fog;
            copy.globals.fog = replacement;
            if (copy.globals.fog !== replacement || copy.second.globals.fog !== replacement || copy.globals._skybox !== copy.globals.skybox) {
                throw Error('SceneGlobals properties do not expose the shared native settings');
            }
            copy.globals.fog = copy.third.globals.fog;
            const replacedFields = ['_ambientRef', '_shadowsRef', '_skyboxRef', '_fogRef', '_octreeRef', '_lightProbeRef', '_skinRef', '_postSettingsRef'];
            if (replacedFields.some(name => Object.hasOwn(copy.globals, name))) throw Error('SceneGlobals duplicated native settings in JS');
        }
        const secondPass = restore(serialize(copy, external), assets);
        trace.push(['second-pass', ...inspect(secondPass)]);
        director.runSceneImmediate(copy.first);
        director.runSceneImmediate(copy.second);
        trace.push(['switched', cc.isValid(copy.first), cc.isValid(copy.second), director.getScene() === copy.second,
            copy.second.globals === copy.globals, copy.third.globals.fog === copy.globals.fog, cc.isValid(texture)]);
        director.runSceneImmediate(new Scene('away'));
        const rebuilt = restore(bytes, assets);
        director.runSceneImmediate(rebuilt.second);
        trace.push(['rebuilt', cc.isValid(copy.second), director.getScene() === rebuilt.second, rebuilt.second.children[0].activeInHierarchy,
            rebuilt.globals !== copy.globals, rebuilt.globals.fog !== copy.globals.fog, ...inspect(rebuilt)]);
    }
    return { case: caseName, status: 'observed', trace, states: {} };
};
