/*
 Copyright (c) 2022-2023 Xiamen Yaji Software Co., Ltd.

 https://www.cocos.com/

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights to
 use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 of the Software, and to permit persons to whom the Software is furnished to do so,
 subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
*/

import { cclegacy } from './core/global-exports';
import { DataPoolManager } from './3d/skeletal-animation/data-pool-manager';
import { Device, deviceManager } from './gfx';
import { settings, Settings, warnID, Pool, macro, log, debug } from './core';
import { PipelineEventProcessor } from './rendering/pipeline-event';
import type { Root as JsbRoot } from './root';
import type { RenderRoot2D } from './2d/framework/render-root-2d';
import type { Batcher2D } from './2d/renderer/batcher-2d';
import { NativeUIRendererManager } from './2d/renderer/native-2d';
import { callNativeEvent, eventIdentity } from './core/event/native-event-bridge.jsb';

declare const nr: any;
declare const jsb: any;

export const Root: typeof JsbRoot = jsb.Root;
export type Root = JsbRoot;

enum LightType {
    DIRECTIONAL,
    SPHERE,
    SPOT,
    POINT,
    RANGED_DIRECTIONAL,
    UNKNOWN,
}

/**
 * @zh
 * Root描述信息
 */
export interface IRootInfo {
    enableHDR?: boolean;
}

const rootProto: any = Root.prototype;
const generatedBatcher = typeof rootProto._borrowBatcher2D === 'function';
if (generatedBatcher) {
    const batcherOwners = new WeakMap<object, Root>();
    const borrowBatcher = rootProto._borrowBatcher2D;
    const getBatcher = function (this: Root): Batcher2D | null {
        const batcher = borrowBatcher.call(this);
        if (batcher) batcherOwners.set(batcher, this);
        return batcher;
    };
    rootProto.getBatcher2D = getBatcher;
    rootProto._getNativeBatcher2D = getBatcher;
}
const generatedPools = typeof jsb.Root._registerPoolBridge === 'function';
const poolFactories = new WeakMap<object, Map<number, new () => object>>();
const modelPrototype = jsb.Model.prototype;
const lightPrototypes = new Map<new () => object, object>([
    jsb.DirectionalLight, jsb.SphereLight, jsb.SpotLight, jsb.PointLight, jsb.RangedDirectionalLight,
].filter(Boolean).map(Type => [Type, Type.prototype]));
let stockDeviceGetter: (() => Device) | undefined;

function poolCallback (callback: () => unknown): { ok: true; value: unknown } | { ok: false; error: unknown } {
    try {
        return { ok: true, value: callback() };
    } catch (error) {
        return { ok: false, error };
    }
}

if (generatedPools) {
    jsb.Root._registerPoolBridge(
        (root: object, key: number) => poolCallback(() => {
            const Constructor = poolFactories.get(root)!.get(key)!;
            return new Constructor();
        }),
        (object: object, destroy: () => void): void => { Reflect.apply(destroy, object, []); },
    );
}

interface NativeBatcher extends Pick<Batcher2D, 'initialize' | 'addScreen' | 'sortScreens'> {
    _nativeObj: Batcher2D['nativeObj'];
    _screens: RenderRoot2D[];
    _screenSort (a: RenderRoot2D, b: RenderRoot2D): number;
}

rootProto._createBatcher2D = function () {
    if (typeof this._getNativeBatcher2D === 'function') {
        this._batcher = this._getNativeBatcher2D();
        return;
    }
    if (!this._batcher && cclegacy.internal.Batcher2D) {
        const batcher: NativeBatcher = new cclegacy.internal.Batcher2D(this);
        this._batcher = batcher;
        if (!batcher.initialize()) {
            this._batcher = null;
            this.destroy();
            return;
        }
        batcher._nativeObj = this.getBatcher2D();
        const addScreen = batcher.addScreen;
        batcher.addScreen = function (this: NativeBatcher, screen: RenderRoot2D): void {
            if (!this._screens.includes(screen)) {
                addScreen.call(this, screen);
            }
        };
        batcher.sortScreens = function (this: NativeBatcher): void {
            this._screens.sort(this._screenSort);
            // Native RenderRoot2D registers directly, so the JS list can be empty.
            this._nativeObj.sortRootNodes();
        };
    }
}

Object.defineProperty(rootProto, 'batcher2D', {
    configurable: true,
    enumerable: true,
    get() {
        if (typeof this._getNativeBatcher2D === 'function') return this._getNativeBatcher2D();
        return this._batcher;
    },
});

Object.defineProperty(rootProto, 'dataPoolManager', {
    configurable: true,
    enumerable: true,
    get(): DataPoolManager {
        return this._dataPoolMgr;
    },
});

Object.defineProperty(rootProto, 'pipelineEvent', {
    configurable: true,
    enumerable: true,
    get() {
        return this._pipelineEvent;
    }
});

rootProto._ctor = function (device: Device) {
    const pools = generatedPools && typeof this._configurePools === 'function';
    if (pools) {
        poolFactories.set(this, new Map());
        Object.defineProperty(this, '_ccprivate$_poolWrappers', { value: Object.create(null) });
        this._configurePools();
    }
    this._device = device;
    this._dataPoolMgr = cclegacy.internal.DataPoolManager && new cclegacy.internal.DataPoolManager(device) as DataPoolManager;
    if (!pools) {
        this._modelPools = new Map();
        this._lightPools = new Map();
    }
    this._batcher = null;
    this._pipelineEvent = new PipelineEventProcessor();
    this._registerListeners();
};

rootProto.initialize = function (info: IRootInfo) {
    // TODO:
    this._initialize(deviceManager.swapchain);
    const customJointTextureLayouts = settings.querySettings(Settings.Category.ANIMATION, 'customJointTextureLayouts') || [];
    this._dataPoolMgr?.jointTexturePool.registerCustomTextureLayouts(customJointTextureLayouts);
};

rootProto.createModel = function (ModelCtor) {
    const factories = poolFactories.get(this);
    if (factories) {
        const key = eventIdentity(ModelCtor);
        factories.set(key, ModelCtor);
        const device = ModelCtor === jsb.Model && stockDeviceGetter &&
            !Object.getOwnPropertyDescriptor(deviceManager, 'gfxDevice') &&
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(deviceManager), 'gfxDevice')?.get === stockDeviceGetter
            ? deviceManager.gfxDevice : undefined;
        // Reading the descriptor keeps user getters on the actual construction path.
        const ctor = device && Object.getOwnPropertyDescriptor(modelPrototype, '_ctor')?.value;
        let model;
        callNativeEvent(() => { model = this._checkoutModel(ModelCtor, key, device, ctor); });
        if (!model) throw new TypeError('Root factory must construct a native Model');
        model.initialize();
        return model;
    }
    let p = this._modelPools.get(ModelCtor);
    if (!p) {
        this._modelPools.set(ModelCtor, new Pool(() => new ModelCtor(), 10, (obj) => obj.destroy()));
        p = this._modelPools.get(ModelCtor)!;
    }
    const model = p.alloc();
    model.initialize();
    return model;
};

const defaultBuildRenderPipeline = typeof jsb.Director?._registerRenderPipeline !== 'function'
    ? (jsb.buildRenderPipeline = function () {
        const director = cclegacy.director;
        director.buildRenderPipeline();
    }) : undefined;

rootProto.destroyModel = function (m) {
    const constructor = m.constructor;
    let returned;
    if (poolFactories.has(this)) {
        returned = this._returnModel(m, constructor, eventIdentity(constructor));
        if (returned === undefined) throw new TypeError('Root requires a native Model');
    } else {
        const pool = this._modelPools.get(constructor);
        if (pool) {
            pool.free(m);
            returned = true;
        }
    }
    if (returned) {
        if (m.scene) {
            m.scene.removeModel(m);
        }
    } else {
        warnID(1300, m.constructor.name);
    }
    m.destroy();
};

rootProto.createLight = function (LightCtor) {
    const factories = poolFactories.get(this);
    if (factories) {
        const key = eventIdentity(LightCtor);
        factories.set(key, LightCtor);
        const prototype = lightPrototypes.get(LightCtor);
        const stock = !!prototype && !Object.getOwnPropertyDescriptor(prototype, '_ctor');
        let light;
        callNativeEvent(() => { light = this._checkoutLight(LightCtor, key, stock); });
        if (!light) throw new TypeError('Root factory must construct a native Light');
        light.initialize();
        return light;
    }
    let l = this._lightPools.get(LightCtor);
    if (!l) {
        this._lightPools.set(LightCtor, new Pool(() => new LightCtor(), 4, (obj) => obj.destroy()));
        l = this._lightPools.get(LightCtor)!;
    }
    const light = l.alloc();
    light.initialize();
    return light;
};

rootProto.destroyLight = function (l) {
    if (poolFactories.has(this) && this._returnLight(l, undefined, 0) === undefined) {
        throw new TypeError('Root requires a native Light');
    }
    if (l.scene) {
        switch (l.type) {
            case LightType.DIRECTIONAL:
                l.scene.removeDirectionalLight(l);
                break;
            case LightType.SPHERE:
                l.scene.removeSphereLight(l);
                break;
            case LightType.SPOT:
                l.scene.removeSpotLight(l);
                break;
            case LightType.POINT:
                l.scene.removePointLight(l);
                break;
            case LightType.RANGED_DIRECTIONAL:
                l.scene.removeRangedDirLight(l);
                break;
            default:
                break;
        }
    }
    l.destroy();
};

rootProto.recycleLight = function (l) {
    const constructor = l.constructor;
    let returned;
    if (poolFactories.has(this)) {
        returned = this._returnLight(l, constructor, eventIdentity(constructor));
        if (returned === undefined) throw new TypeError('Root requires a native Light');
    } else {
        const pool = this._lightPools.get(constructor);
        if (pool) {
            pool.free(l);
            returned = true;
        }
    }
    if (returned) {
        if (l.scene) {
            switch (l.type) {
                case LightType.DIRECTIONAL:
                    l.scene.removeDirectionalLight(l);
                    break;
                case LightType.SPHERE:
                    l.scene.removeSphereLight(l);
                    break;
                case LightType.SPOT:
                    l.scene.removeSpotLight(l);
                    break;
                case LightType.POINT:
                    l.scene.removePointLight(l);
                    break;
                case LightType.RANGED_DIRECTIONAL:
                    l.scene.removeRangedDirLight(l);
                    break;
                default:
                    break;
            }
        }
    }
};

rootProto._onDirectorBeforeCommit = function () {
    cclegacy.director.emit(cclegacy.Director.EVENT_BEFORE_COMMIT);
};

rootProto._onDirectorBeforeRender = function () {
    cclegacy.director.emit(cclegacy.Director.EVENT_BEFORE_RENDER);
};

rootProto._onDirectorAfterRender = function () {
    cclegacy.director.emit(cclegacy.Director.EVENT_AFTER_RENDER);
};

rootProto._onDirectorPipelineChanged = function () {
    const scene = cclegacy.director.getScene();
    if (scene) {
        scene._activate();
    }
}

const oldOnGlobalPipelineStateChanged = rootProto.onGlobalPipelineStateChanged;
rootProto.onGlobalPipelineStateChanged = function() {
    oldOnGlobalPipelineStateChanged.call(this);
    const builder = cclegacy.rendering.getCustomPipeline(macro.CUSTOM_PIPELINE_NAME);
    if (builder) {
        if (typeof builder.onGlobalPipelineStateChanged === 'function') {
            builder.onGlobalPipelineStateChanged();
        }
        cclegacy.rendering.forceResizeAllWindows();
    }
}

const nativeUIRendererManager = new NativeUIRendererManager();
const oldFrameMove = rootProto.frameMove;
rootProto.frameMove = function (deltaTime: number) {
    // Director has already processed the TypeScript renderer queue.
    nativeUIRendererManager.updateAllDirtyRenderers();
    oldFrameMove.call(this, deltaTime, cclegacy.director.getTotalFrames());
};

const oldSetPipeline = rootProto.setRenderPipeline;
rootProto.setRenderPipeline = function (customPipeline: boolean) {
    let ppl;
    if (customPipeline) {
        cclegacy.rendering.createCustomPipeline();
        ppl = oldSetPipeline.call(this, null);
        debug(`Using custom pipeline: ${macro.CUSTOM_PIPELINE_NAME}`);
    } else {
        // pipeline should not be created in C++, ._ctor need to be triggered
        if (cclegacy.legacy_rendering) {
            const pipeline = cclegacy.legacy_rendering.createDefaultPipeline();
            pipeline.init();
            ppl = oldSetPipeline.call(this, pipeline);
        } else {
            log(`No render pipeline: legacy-pipeline is not available`);
        }
    }
    this._createBatcher2D();
    return ppl;
}

rootProto.addBatch = function (batch) {
    console.error('The Draw Batch class is implemented differently in the native platform and does not support this interface.');
}

rootProto.removeBatch = function (batch) {
    console.error('The Draw Batch class is implemented differently in the native platform and does not support this interface.');
}

rootProto.removeBatches = function () {
    console.error('The Draw Batch class is implemented differently in the native platform and does not support this interface.');
}

if (jsb.Node._installNativeShell?.length === 5) {
    const descriptors = Object.getOwnPropertyDescriptors(rootProto);
    if (generatedBatcher) delete descriptors.batcher2D;
    jsb.Node._installNativeShell(undefined, { rootAssetView: {
        prototype: rootProto, descriptors,
        legacy: cclegacy, pipeline: PipelineEventProcessor,
        pipelinePrototype: PipelineEventProcessor.prototype, pipelineDescriptors: Object.getOwnPropertyDescriptors(PipelineEventProcessor.prototype),
        devices: deviceManager, devicePrototype: Object.getPrototypeOf(deviceManager), deviceDescriptors: Object.getOwnPropertyDescriptors(Object.getPrototypeOf(deviceManager)),
        settings, settingsType: Settings, settingsPrototype: Settings.prototype, settingsDescriptors: Object.getOwnPropertyDescriptors(Settings.prototype),
        canvasType: globalThis.HTMLCanvasElement,
        pipelineSetup: generatedBatcher ? undefined : { native: oldSetPipeline, stateChanged: oldOnGlobalPipelineStateChanged, debug, log, macro },
        ...(defaultBuildRenderPipeline ? {
            pipelineBuildOwner: jsb, pipelineBuildDescriptor: Object.getOwnPropertyDescriptor(jsb, 'buildRenderPipeline'),
            pipelineBuildDefault: defaultBuildRenderPipeline,
        } : {}),
    } });
}
stockDeviceGetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(deviceManager), 'gfxDevice')?.get;
