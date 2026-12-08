/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import '../asset/asset-manager/deprecated';
import { Director as SharedDirector, director } from './director.legacy';
import '../input/input-dispatch.jsb';
import { scalableContainerManager } from '../core/memop/scalable-container';
import { Pool } from '../core/memop/pool';
import { RecyclePool } from '../core/memop/recycle-pool';
import { CachedArray } from '../core/memop/cached-array';
import { cclegacy } from '../core/global-exports';
import { isCCObject, isValid } from '../core/data/object';
import { SceneAsset } from '../asset/assets/scene-asset';
import { Scene } from '../scene-graph/scene';
import { warnID, assertID } from '../core/platform/debug';
import { callNativeEvent as callNative, eventIdentity as identity, invokeScriptEvent as invoke, nativeEventCalls } from '../core/event/native-event-bridge.jsb';
import { System } from '../core/system';
import { Scheduler, ensureNativeScheduler, nativeSchedulerBindings } from '../core/scheduler.jsb';
import { macro } from '../core/platform/macro';

export * from './director.legacy';
type Director = SharedDirector;
const Director: typeof SharedDirector = SharedDirector;
declare namespace Director {
    type OnBeforeLoadScene = SharedDirector.OnBeforeLoadScene;
    type OnUnload = SharedDirector.OnUnload;
    type OnSceneLoaded = SharedDirector.OnSceneLoaded;
    type OnSceneLaunched = SharedDirector.OnSceneLaunched;
    type OnLoadSceneProgress = SharedDirector.OnLoadSceneProgress;
}
export { Director };
declare const jsb: any;
declare const render: any;
const directorBindings = jsb.Director?.prototype;
const runSceneInNative = directorBindings?.runSceneImmediate;
const registerSystemInNative = directorBindings?.registerSystem;
const unregisterSystemInNative = directorBindings?.unregisterSystem;
const setSchedulerInNative = directorBindings?.setScheduler;
const directorEventBindings = {
    on: directorBindings?.on,
    off: directorBindings?.off,
    hasEventListener: directorBindings?.hasEventListener,
    removeAll: directorBindings?.removeAll,
    clear: directorBindings?.clear,
    emit: directorBindings?.emit,
};

cclegacy.internal.notifyPersistentNodeSceneChanged = (node, scene): boolean => invoke(() => {
    node.emit('scene-changed-for-persists', scene.renderScene);
});
cclegacy.internal.updatePersistentSceneAssetReference = (node, sceneID: string, added: boolean): boolean => invoke(() => {
    const release = cclegacy.assetManager.getReleaseManager();
    node._originalSceneId = sceneID;
    if (added) release._addPersistNodeRef(node);
    else release._removePersistNodeRef(node);
});
cclegacy.internal.releasePreviousSceneAssets = (previous, next, persistent): boolean => invoke(() => {
    const release = cclegacy.assetManager.getReleaseManager();
    const nodes = Object.create(null);
    for (const node of persistent) nodes[node.uuid] = node;
    release._autoRelease(previous, next, nodes);
});
cclegacy.internal.purgeSceneAssets = (releaseAssets: boolean): boolean => invoke(() => {
    if (releaseAssets) cclegacy.assetManager.releaseAll();
    else cclegacy.director.getScheduler().unscheduleAll();
});

/** @engineInternal */
export function installNativeDirector (): void {
    const NativeDirector = jsb.Director;
    if (typeof NativeDirector?.prototype.adoptFrameDriver === 'function') {
        const name = Object.getOwnPropertyDescriptor(macro, 'CUSTOM_PIPELINE_NAME');
        const lookupBuilder = Map.prototype.get;
        const selectBuiltin = (value: unknown): void => {
            const builders = cclegacy.rendering?.customPipelineBuilderMap;
            const builder = value === 'Builtin' && builders ? lookupBuilder.call(builders, value) : undefined;
            if (typeof render !== 'undefined') render.Factory?.selectBuiltin2DBuilder(builder);
        };
        let selected: unknown;
        if (name?.configurable && name.writable) {
            selected = name.value;
            selectBuiltin(selected);
            Object.defineProperty(macro, 'CUSTOM_PIPELINE_NAME', {
                configurable: true,
                enumerable: name.enumerable,
                get: () => selected,
                set: (value) => {
                    selectBuiltin(value);
                    selected = value;
                },
            });
        }
        const defaultBuild = SharedDirector.prototype.buildRenderPipeline;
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
        const native = jsb.Director.getInstance();
        const manager = scalableContainerManager;
        const invokeMaintenance = (receiver: unknown, method: (...args: unknown[]) => unknown, argument: unknown,
            hasArgument: boolean, failed: boolean): boolean => invoke(() => {
            if (failed) throw method;
            Reflect.apply(method, receiver, hasArgument ? [argument] : []);
        });
        cclegacy.internal.frameMaintenance = [
            manager, manager.update, manager.tryShrink, Pool.prototype.tryShrink,
            RecyclePool.prototype.tryShrink, CachedArray.prototype.tryShrink, invokeMaintenance, nativeEventCalls,
        ];
        const registeredSystems: System[] = (director as any)._systems.slice();
        let systems: System[] = [];
        cclegacy.internal.nativeSystemDefaults = [System.prototype.update, System.prototype.postUpdate, Scheduler.prototype.update];
        director.registerSystem = function (name, system, priority): void {
            system.id = name;
            system.priority = priority;
            const controller = ensureNativeScheduler(system);
            callNative(() => {
                const registered = registerSystemInNative.call(native, name, system, priority, controller);
                if (registered) systems = registered;
            });
        };
        director.unregisterSystem = function (system): void {
            callNative(() => {
                const registered = unregisterSystemInNative.call(native, system);
                if (registered) systems = registered;
            });
        };
        Object.defineProperty(director, '_systems', { configurable: true, get: () => systems.slice() });
        NativeDirector.prototype.registerSystem = director.registerSystem;
        NativeDirector.prototype.unregisterSystem = director.unregisterSystem;
        NativeDirector.prototype.getSystem = (name: string): System | undefined => director.getSystem(name);
        for (const system of registeredSystems) director.registerSystem(system.id, system, system.priority);

        if (nativeSchedulerBindings) {
            let scheduler = director.getScheduler();
            setSchedulerInNative.call(native, ensureNativeScheduler(scheduler));
            // The public operation assigns this field between unregister and register.
            Object.defineProperty(director, '_scheduler', {
                configurable: true,
                get: () => scheduler,
                set: (value) => { setSchedulerInNative.call(native, ensureNativeScheduler(value)); scheduler = value; },
            });
            NativeDirector.prototype.getScheduler = (): Scheduler => director.getScheduler();
            NativeDirector.prototype.setScheduler = (value: Scheduler): void => director.setScheduler(value);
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
            directorEventBindings.on.call(native, String(type), identity(callback), identity(target), dispatch, !!once);
            return callback;
        };
        director.off = function (type, callback?, target?): void {
            directorEventBindings.off.call(native, String(type), callback ? identity(callback) : 0, identity(target));
        };
        director.hasEventListener = function (type, callback?, target?): boolean {
            if (callback && isCCObject(target) && !isValid(target, true)) return false;
            return directorEventBindings.hasEventListener.call(native, String(type), callback ? identity(callback) : 0, identity(target));
        };
        director.removeAll = function (typeOrTarget): void {
            if (typeof typeOrTarget === 'string' || typeof typeOrTarget === 'number') this.off(typeOrTarget);
            else if (typeOrTarget) directorEventBindings.removeAll.call(native, identity(typeOrTarget));
        };
        director.clear = function (): void { directorEventBindings.clear.call(native); };
        director.emit = function (type, ...args): void { callNative(() => directorEventBindings.emit.call(native, String(type), ...args.slice(0, 5))); };
        for (const name of ['on', 'off', 'hasEventListener', 'removeAll', 'clear', 'emit'] as const) {
            NativeDirector.prototype[name] = (director[name] as (...args: any[]) => unknown).bind(director);
        }
        for (const type of Object.keys(oldCallbacks)) {
            for (const info of oldCallbacks[type].callbackInfos) {
                if (info) director.on(type, info.callback, info.target, info.once);
            }
        }
        clear.call({ _callbackTable: oldCallbacks } as any);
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
        const runSceneImmediate: typeof director.runSceneImmediate = (scene, before?, launched?): void => {
            if (scene instanceof SceneAsset) scene = scene.scene!;
            assertID(scene instanceof Scene, 1216);
            scene._load();
            callNative(() => runSceneInNative.call(native, scene,
                before ? () => invoke(before) : undefined,
                launched ? (value: Scene) => invoke(() => launched(null, value)) : undefined));
        };
        director.runSceneImmediate = runSceneImmediate;
        NativeDirector.prototype.runSceneImmediate = runSceneImmediate;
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
        const tick = Director.prototype.tick;
        Director.prototype.tick = function (dt: number): void {
            if (this !== director) return tick.call(this, dt);
            callNative(() => native.tick(dt));
        };
    }
}
