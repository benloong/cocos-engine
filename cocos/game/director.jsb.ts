/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { EDITOR, TEST, NODEJS, USE_XR } from 'internal:constants';
import Cache from '../asset/asset-manager/cache';
import dependUtil from '../asset/asset-manager/depend-util';
import Bundle from '../asset/asset-manager/bundle';
import Config from '../asset/asset-manager/config';
import { loader } from '../asset/asset-manager/deprecated';
import { assets, bundles } from '../asset/asset-manager/shared';
import { getUrlWithUuid, transform } from '../asset/asset-manager/helper';
import * as misc from '../core/utils/misc';
import { callInNextTick } from '../core/utils/misc';
import { createMap } from '../core/utils/js-typed';
import * as assetUtilities from '../core/utils/js';
import { setTimeoutRAF } from '../../pal/utils';
import { Director as SharedDirector, director, DirectorEvent } from './director.legacy';
import { input } from '../input';
import '../input/input-dispatch.jsb';
import { installNativePointerSources } from '../input/pointer-source.jsb';
import { uiRendererManager } from '../2d/framework/ui-renderer-manager';
import { scalableContainerManager } from '../core/memop/scalable-container';
import { Pool } from '../core/memop/pool';
import { RecyclePool } from '../core/memop/recycle-pool';
import { CachedArray } from '../core/memop/cached-array';
import { cclegacy } from '../core/global-exports';
import { isCCObject, isValid } from '../core/data/object';
import { releaseManager } from '../asset/asset-manager/release-manager';
import { SceneAsset } from '../asset/assets/scene-asset';
import assetManager from '../asset/asset-manager/asset-manager';
import { Scene } from '../scene-graph/scene';
import { NodeEventType } from '../scene-graph/node-event';
import { warnID, assertID, errorID, error } from '../core/platform/debug';
import { callNativeEvent as callNative, eventIdentity as identity, invokeScriptEvent as invoke, nativeEventCalls } from '../core/event/native-event-bridge.jsb';
import { System } from '../core/system';
import { Scheduler, ensureNativeScheduler } from '../core/scheduler.jsb';
import { touchManager } from '../../pal/input/touch-manager';
import { macro } from '../core/platform/macro';
import { Root } from '../root';
import { deviceManager } from '../gfx';
import { installLegacyNativeTouchManager } from './native-touch-manager.legacy';

import * as js from '../core/utils/js';
import { ComponentScheduler, LifeCycleInvoker, OneOffInvoker } from '../scene-graph/component-scheduler';
import NodeActivator from '../scene-graph/node-activator';
import { MutableForwardIterator } from '../core/utils/array';

export * from './director.legacy';
type Director = SharedDirector;
let Director: typeof SharedDirector = SharedDirector;
declare namespace Director {
    type OnBeforeLoadScene = SharedDirector.OnBeforeLoadScene;
    type OnUnload = SharedDirector.OnUnload;
    type OnSceneLoaded = SharedDirector.OnSceneLoaded;
    type OnSceneLaunched = SharedDirector.OnSceneLaunched;
    type OnLoadSceneProgress = SharedDirector.OnLoadSceneProgress;
}
export { Director };
declare const jsb: any;

/** @engineInternal */
export function installNativeDirector (): void {
    if (typeof jsb !== 'undefined' && typeof jsb.Director?._registerScheduler !== 'function' && jsb.Node._installNativeShell?.length === 5) {
        const native = jsb.Node._installNativeShell(undefined, { directorConstructor: {
            type: SharedDirector, scheduler: Scheduler, component: ComponentScheduler, activator: NodeActivator,
            oneOff: OneOffInvoker, lifecycle: LifeCycleInvoker, iterator: MutableForwardIterator, utilities: js,
            componentReset: Object.getOwnPropertyDescriptor(ComponentScheduler.prototype, 'unscheduleAll'),
            activatorReset: Object.getOwnPropertyDescriptor(NodeActivator.prototype, 'reset'),
            template: director._compScheduler,
        } });
        Director = native?.director || Director;
        cclegacy.Director = Director;
    }

    let nativeTickFallback: typeof Director.prototype.tick | undefined;

    const NativeDirector = jsb.Director;
    if (typeof NativeDirector?._registerRenderPipeline === 'function') {
        const root = Object.getOwnPropertyDescriptor(director, '_root');
        if (root?.configurable && root.writable && root.value === null) {
            Object.defineProperty(director, '_root', {
                configurable: true,
                enumerable: root.enumerable,
                get: NativeDirector._getRenderRoot,
                set: (value: Root | null) => {
                    if (!NativeDirector._trySetRenderRoot(value)) throw new TypeError('Director root must be a native Root or null');
                },
            });
        }

        const name = Object.getOwnPropertyDescriptor(macro, 'CUSTOM_PIPELINE_NAME');
        let selected: unknown;
        if (name?.configurable && name.writable) {
            selected = name.value;
            NativeDirector._selectBuiltinPipeline(selected === 'Builtin');
            Object.defineProperty(macro, 'CUSTOM_PIPELINE_NAME', {
                configurable: true,
                enumerable: name.enumerable,
                get: () => selected,
                set: (value) => {
                    NativeDirector._selectBuiltinPipeline(value === 'Builtin');
                    selected = value;
                },
            });
        }
        const defaultBuild = SharedDirector.prototype.buildRenderPipeline;
        const lookupBuilder = Map.prototype.get;
        jsb.buildRenderPipeline ??= (): void => {
            const receiver = cclegacy.director;
            const build = receiver.buildRenderPipeline;
            if (build !== defaultBuild || typeof selected !== 'string') {
                Reflect.apply(build, receiver, []);
                return;
            }
            if (!receiver._root) return;
            const pipeline = receiver._root.customPipeline;
            const cameras = receiver._root.cameraList;
            pipeline.beginSetup();
            const rendering = cclegacy.rendering;
            const builders = rendering.customPipelineBuilderMap;
            const builder = lookupBuilder.call(builders, selected) || lookupBuilder.call(builders, 'Forward');
            rendering.dispatchResizeEvents(cameras, builder, pipeline);
            builder.setup(cameras, pipeline);
            pipeline.endSetup();
        };
        let forward: (() => void) | undefined;
        NativeDirector._registerRenderPipeline((): void => {
            // The previous Native renderer resolved this callback on its first scripted build.
            forward ??= jsb.buildRenderPipeline as () => void;
            forward();
        });
    }

    if (typeof jsb.Director?._installFrameStages === 'function') {
        const native = jsb.Director.getInstance();
        const setupTouchManager = jsb.Director._installNativeTouchManager;
        if (setupTouchManager?.length === 2) setupTouchManager(touchManager, macro);
        else if (typeof setupTouchManager === 'function') installLegacyNativeTouchManager();
        if (typeof jsb.Director._installInputFrame === 'function') {
            installNativePointerSources();
            const source = input as any;
            const mouse = source._mouseInput;
            const touch = source._touchInput;
            jsb.Director._installInputFrame(input, {
                frame: input._frameDispatchEvents,
                clear: input._clearEvents,
                mouseDispatch: mouse.dispatchEventsInCache,
                mouseForEach: mouse._ccprivate$_cache.forEach,
                mouseClear: mouse._ccprivate$_cache.clear,
                touchDispatch: touch.dispatchEventsInCache,
                touchForEach: touch._ccprivate$_cache.forEach,
                touchClear: touch._ccprivate$_cache.clear,
            }, nativeEventCalls ? Function.prototype : (receiver, method, args: unknown[], failed: boolean): boolean => invoke(() => {
                if (failed) throw method;
                Reflect.apply(method, receiver, args);
            }));
        }
        if (typeof jsb.Director._installFrameMaintenance === 'function') {
            const manager = scalableContainerManager as any;
            const elapsed = manager._lastShrinkPassed;
            const interval = manager.shrinkTimeSpan;
            manager.update = (dt: number): void => callNative(() => jsb.Director._frameMaintenance(0, dt));
            manager.tryShrink = (): void => callNative(() => jsb.Director._frameMaintenance(1));
            const invokeMaintenance = (receiver: unknown, method: (...args: unknown[]) => unknown, argument: unknown,
                hasArgument: boolean, failed: boolean): boolean => invoke(() => {
                if (failed) throw method;
                Reflect.apply(method, receiver, hasArgument ? [argument] : []);
            });
            if (typeof jsb.Director._registerFrameMaintenance === 'function') {
                jsb.Director._registerFrameMaintenance(manager, manager.update, manager.tryShrink,
                    Pool.prototype.tryShrink, RecyclePool.prototype.tryShrink, CachedArray.prototype.tryShrink,
                    invokeMaintenance, elapsed, interval, nativeEventCalls);
            } else {
                jsb.Director._installFrameMaintenance(manager, manager.update, manager.tryShrink,
                    Pool.prototype.tryShrink, RecyclePool.prototype.tryShrink, CachedArray.prototype.tryShrink,
                    invokeMaintenance, elapsed, interval);
            }
            Object.defineProperties(manager, {
                _lastShrinkPassed: {
                    configurable: true, enumerable: true,
                    get: () => jsb.Director._frameMaintenance(2),
                    set: (value: number) => jsb.Director._frameMaintenance(3, value),
                },
                shrinkTimeSpan: {
                    configurable: true, enumerable: true,
                    get: () => jsb.Director._frameMaintenance(4),
                    set: (value: number) => jsb.Director._frameMaintenance(5, value),
                },
            });
        }
        if (typeof jsb.Director._enableNativeUIQueue === 'function') {
            const mutateQueue = (method: (renderer: unknown) => boolean, renderer: unknown): void => {
                if (!method(renderer)) throw new TypeError('Native UI queues require a native UIRenderer');
            };
            uiRendererManager.addRenderer = (renderer): void => mutateQueue(jsb.Director._addUIRenderer, renderer);
            uiRendererManager.removeRenderer = (renderer): void => mutateQueue(jsb.Director._removeUIRenderer, renderer);
            uiRendererManager.markDirtyRenderer = (renderer): void => mutateQueue(jsb.Director._markUIRendererDirty, renderer);
            uiRendererManager.updateAllDirtyRenderers = (): void => { jsb.Director._flushUIRenderers(); };
            jsb.Director._enableNativeUIQueue();
        } else if (typeof jsb.Director._installNativeUIQueue === 'function') {
            const dispatch = (operation: number, renderer: unknown): void => {
                if (!jsb.Director._uiRendererQueue(operation, renderer)) throw new TypeError('Native UI queues require a native UIRenderer');
            };
            uiRendererManager.addRenderer = (renderer): void => dispatch(0, renderer);
            uiRendererManager.removeRenderer = (renderer): void => dispatch(1, renderer);
            uiRendererManager.markDirtyRenderer = (renderer): void => dispatch(2, renderer);
            uiRendererManager.updateAllDirtyRenderers = (): void => { jsb.Director._uiRendererQueue(3); };
            jsb.Director._installNativeUIQueue();
        }
        const registeredSystems = (director as any)._systems.slice();
        const useGeneratedSystems = typeof jsb.Director._registerSystems === 'function';
        if (useGeneratedSystems) {
            jsb.Director._registerSystems(System.prototype.update, System.prototype.postUpdate);
        } else {
            jsb.Director._installSystems((system, method, dt: number, failed: boolean): boolean => invoke(() => {
                if (failed) throw method;
                Reflect.apply(method, system, [dt]);
            }), System.prototype.update, System.prototype.postUpdate);
        }
        director.registerSystem = function (name, system, priority): void {
            system.id = name;
            system.priority = priority;
            const controller = ensureNativeScheduler(system);
            callNative(() => {
                if (useGeneratedSystems) native._addSystem(identity(system), name, priority, system, controller);
                else if (controller) native._registerSystem(identity(system), name, priority, system, controller);
                else native._registerSystem(identity(system), name, priority, system);
            });
        };
        director.unregisterSystem = function (system): void { callNative(() => native._unregisterSystem(identity(system))); };
        Object.defineProperty(director, '_systems', { configurable: true, get: () => native._getSystems() });
        for (const system of registeredSystems) director.registerSystem(system.id, system, system.priority);
        const bindScheduler = native._bindScheduler || native._setScheduler;
        if (typeof bindScheduler === 'function') {
            let scheduler = director.getScheduler();
            bindScheduler.call(native, ensureNativeScheduler(scheduler));
            // Original setScheduler assigns this field between unregister/register.
            // Publish native ownership at that assignment, including reentrant calls.
            Object.defineProperty(director, '_scheduler', {
                configurable: true,
                get: () => scheduler,
                set: (value) => { bindScheduler.call(native, ensureNativeScheduler(value)); scheduler = value; },
            });
        }
        const oldCallbacks = (director as any)._callbackTable;
        const clear = director.clear;
        director.on = function (type, callback, target?, once?): typeof callback {
            if (this !== director) return Director.prototype.on.call(this, type, callback, target, once);
            if (this.hasEventListener(type, callback, target)) return callback;
            const dispatch = (...args: unknown[]): boolean => invoke(() => {
                if (isCCObject(target) && !isValid(target, true)) { this.off(type, callback, target); return; }
                callback.apply(target || undefined, args);
            });
            Object.defineProperty(dispatch, 'name', { value: `${String(type)}:${callback.name || 'anonymous'}` });
            native._on(String(type), identity(callback), identity(target), dispatch, !!once);
            return callback;
        };
        director.off = function (type, callback?, target?): void {
            native._off(String(type), callback ? identity(callback) : 0, identity(target));
        };
        director.hasEventListener = function (type, callback?, target?): boolean {
            if (callback && isCCObject(target) && !isValid(target, true)) return false;
            return native._has(String(type), callback ? identity(callback) : 0, identity(target));
        };
        director.removeAll = function (typeOrTarget): void {
            if (typeof typeOrTarget === 'string' || typeof typeOrTarget === 'number') this.off(typeOrTarget);
            else if (typeOrTarget) native._removeTarget(identity(typeOrTarget));
        };
        director.clear = function (): void { native._clear(); };
        director.emit = function (type, ...args): void { callNative(() => native._emit(String(type), ...args)); };
        if (typeof native._bindScheduler !== 'function' && jsb.Node._installNativeShell?.length === 5) {
            jsb.Node._installNativeShell(undefined, { directorEvents: {
                director, native, type: Director, descriptors: Object.getOwnPropertyDescriptors(director),
            } });
        }
        for (const type of Object.keys(oldCallbacks)) {
            for (const info of oldCallbacks[type].callbackInfos) {
                if (info) director.on(type, info.callback, info.target, info.once);
            }
        }
        clear.call({ _callbackTable: oldCallbacks } as any);
        jsb.Director._installSceneAdapter((operation: number, first: any, second: any): boolean => invoke(() => {
            switch (operation) {
            case 0: first._load(); break; // Prefab expansion and deserialization stay in JSB.
            case 1: first.emit(NodeEventType.SCENE_CHANGED_FOR_PERSISTS, second.renderScene); break;
            case 2: {
                const nodes = Object.create(null);
                for (const node of native.getPersistRootNodes()) nodes[node.uuid] = node;
                releaseManager._autoRelease(first, second, nodes);
                break;
            }
            case 3:
                first._originalSceneId = second ? native.getOriginalSceneId(first) : '';
                if (second) releaseManager._addPersistNodeRef(first);
                else releaseManager._removePersistNodeRef(first);
                break;
            case 4:
                if (first) assetManager.releaseAll();
                else director.getScheduler().unscheduleAll();
                break;
            }
        }));
        director.addPersistRootNode = function (node): void {
            if (!(node instanceof cclegacy.Node)) { warnID(3800); return; }
            callNative(() => {
                const warning = native.addPersistRootNode(node);
                if (warning) warnID(warning);
            });
        };
        director.removePersistRootNode = function (node): void { callNative(() => native.removePersistRootNode(node)); };
        Object.defineProperty(director, '_persistRootNodes', {
            configurable: true,
            get: () => {
                const nodes = Object.create(null);
                for (const node of native.getPersistRootNodes()) nodes[node.uuid] = node;
                return nodes;
            },
        });
        director.runSceneImmediate = function (scene, before?, launched?): void {
            if (scene instanceof SceneAsset) scene = scene.scene!;
            assertID(scene instanceof Scene, 1216);
            const prepared = typeof native._commitPreparedScene === 'function';
            if (prepared) scene._load();
            const commit = prepared ? native._commitPreparedScene : native._runSceneImmediate;
            callNative(() => commit.call(native, scene,
                before ? () => invoke(before) : undefined,
                launched ? (value: Scene) => invoke(() => launched(null, value)) : undefined));
        };
        director.purgeDirector = (): void => callNative(() => native.purgeDirector());
        director.reset = (): void => callNative(() => native.reset());
        director.end = (): void => { native.end(); };
        // The singleton's public API keeps its original event and loading interface.
        // These four properties have one authoritative value in the native Director.
        Object.defineProperties(director, {
            _scene: { configurable: true, get: () => native.getScene(), set: value => native.setScene(value) },
            _paused: {
                configurable: true, get: () => native.isPaused(),
                set: value => { if (value) native.pause(); else native.resume(); },
            },
            _invalid: {
                configurable: true, get: () => native.isStopped(),
                set: value => { if (value) native.stopAnimation(); else native.startAnimation(); },
            },
            _totalFrames: { configurable: true, get: () => native.getTotalFrames(), set: value => native.setTotalFrames(value) },
        });
        const invokeStage = (stage: number, dt: number): void => {
            // These measured compatibility stages are migrated individually after the frame driver.
            switch (stage) {
            case 1: input._frameDispatchEvents(); break;
            case 7: uiRendererManager.updateAllDirtyRenderers(); break;
            case 9: scalableContainerManager.update(dt); break;
            }
        };
        jsb.Director._installFrameStages((stage: number, dt: number): boolean => invoke(() => invokeStage(stage, dt)));
        const tick = Director.prototype.tick;
        nativeTickFallback = tick;
        Director.prototype.tick = function (dt: number): void {
            if (this !== director) return tick.call(this, dt);
            callNative(() => native.tick(dt));
        };
    }

    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { directorScheduler: {
            director, native: jsb.Director.getInstance(), current: director.getScheduler(),
            descriptor: Object.getOwnPropertyDescriptor(director, '_scheduler'),
            prototype: Director.prototype, descriptors: Object.getOwnPropertyDescriptors(Director.prototype),
            tick: nativeTickFallback,
            runtime: { descriptors: Object.getOwnPropertyDescriptors(director), ensure: ensureNativeScheduler,
                scheduler: Scheduler, warn: warnID, legacy: cclegacy },
            scenes: typeof jsb.Director.prototype._commitPreparedScene === 'function' ? undefined
                : { asset: SceneAsset, scene: Scene, events: DirectorEvent, manager: assetManager, assert: assertID, warn: warnID, errorID, error },
            initialization: typeof jsb.Director._registerRenderPipeline === 'function' ? undefined : { root: Root, devices: deviceManager, scheduler: Scheduler, macro, legacy: cclegacy, events: DirectorEvent },
        } });
        jsb.Node._installNativeShell(undefined, { assetManagement: {
            manager: assetManager, managerPrototype: Object.getPrototypeOf(assetManager), managerDescriptors: Object.getOwnPropertyDescriptors(Object.getPrototypeOf(assetManager)),
            release: releaseManager, prototype: Object.getPrototypeOf(releaseManager), descriptors: Object.getOwnPropertyDescriptors(Object.getPrototypeOf(releaseManager)),
            instanceDescriptors: Object.getOwnPropertyDescriptors(releaseManager),
            loader,
            cachePrototype: Cache.prototype, cacheDescriptors: Object.getOwnPropertyDescriptors(Cache.prototype),
            dependencyPrototype: Object.getPrototypeOf(dependUtil), dependencyDescriptors: Object.getOwnPropertyDescriptors(Object.getPrototypeOf(dependUtil)),
            bundlePrototype: Bundle.prototype, bundleDescriptors: Object.getOwnPropertyDescriptors(Bundle.prototype),
            configPrototype: Config.prototype, configDescriptors: Object.getOwnPropertyDescriptors(Config.prototype),
            depends: dependUtil, assets, bundles, asset: cclegacy.Asset, valid: isValid, misc, nextTick: callInNextTick, timer: setTimeoutRAF,
            utilities: assetUtilities, map: createMap, url: getUrlWithUuid, transform, editor: EDITOR, test: TEST, nodejs: NODEJS, xr: USE_XR,
        } });
    }
}
