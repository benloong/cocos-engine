/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { Director, director } from './director';
import { input } from '../input';
import { uiRendererManager } from '../2d/framework/ui-renderer-manager';
import { scalableContainerManager } from '../core/memop/scalable-container';
import { cclegacy } from '../core/global-exports';
import { isCCObject, isValid } from '../core/data/object';
import { releaseManager } from '../asset/asset-manager/release-manager';
import { SceneAsset } from '../asset/assets/scene-asset';
import assetManager from '../asset/asset-manager/asset-manager';
import { Scene } from '../scene-graph/scene';
import { NodeEventType } from '../scene-graph/node-event';
import { warnID, assertID } from '../core/platform/debug';

export * from './director';

declare const jsb: any;

if (typeof jsb.Director?._installFrameStages === 'function') {
    const native = jsb.Director.getInstance();
    let caller: { error?: unknown } | undefined;
    const invoke = (callback: () => void): boolean => {
        try {
            callback();
            return true;
        } catch (error) {
            if (caller) caller.error = error;
            else cclegacy._throw(error);
            return false;
        }
    };
    const callNative = (callback: () => void): void => {
        const previous = caller;
        const result: { error?: unknown } = {};
        caller = result;
        try {
            callback();
            if ('error' in result) throw result.error;
        } finally {
            caller = previous;
        }
    };
    // Numeric identities are stable even when V8 creates a fresh se::Object wrapper.
    const objects = new WeakMap<object, number>();
    const primitives = new Map<unknown, number>();
    let nextIdentity = 0;
    const identity = (value: unknown): number => {
        const table = value !== null && (typeof value === 'object' || typeof value === 'function') ? objects : primitives;
        let id = table.get(value as object);
        if (id === undefined) { id = ++nextIdentity; table.set(value as object, id); }
        return id;
    };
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
        callNative(() => native._runSceneImmediate(scene,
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
    const runtime = director as unknown as { _systems: { update(dt: number): void; postUpdate(dt: number): void }[] };
    const invokeStage = (stage: number, dt: number): void => {
        // These measured compatibility stages are migrated individually after the frame driver.
        switch (stage) {
        case 1: input._frameDispatchEvents(); break;
        case 3:
            for (let i = 0; i < runtime._systems.length; ++i) runtime._systems[i].update(dt);
            break;
        case 5:
            for (let i = 0; i < runtime._systems.length; ++i) runtime._systems[i].postUpdate(dt);
            break;
        case 7: uiRendererManager.updateAllDirtyRenderers(); break;
        case 9: scalableContainerManager.update(dt); break;
        }
    };
    jsb.Director._installFrameStages((stage: number, dt: number): boolean => invoke(() => invokeStage(stage, dt)));
    const tick = Director.prototype.tick;
    Director.prototype.tick = function (dt: number): void {
        if (this !== director) return tick.call(this, dt);
        callNative(() => native.tick(dt));
    };
}
