/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { serializable, editable, ccclass } from 'cc.decorator';
import { Prefab as LegacyPrefab } from './prefab.legacy';
import { Asset } from '../../asset/assets/asset';
import { legacyCC } from '../../core/global-exports';
import { js } from '../../core';
import { SUPPORT_JIT } from 'internal:constants';
import { warnID } from '../../core/platform/debug';
import * as utils from './utils';
import { Node } from '../node';
import { commitNativeNodeAssembly } from '../node.jsb';
import { Component } from '../component';
import { recordPrefabUndo, withPrefabAssembly } from './assembly-transaction.native';
import { updateChildrenForDeserialize } from '../../core/utils/jsb-utils';

declare const jsb: any;
export type Prefab = LegacyPrefab;

const type: typeof LegacyPrefab = jsb.Prefab;
export const Prefab = new Proxy(type, {
    apply () {
        throw new TypeError("Class constructor Prefab cannot be invoked without 'new'");
    },
});
jsb.Prefab = Prefab;
const native = Object.getOwnPropertyDescriptors(type.prototype);
const descriptors = Object.getOwnPropertyDescriptors(LegacyPrefab.prototype);
const nativeInitDefault = native.initDefault.value as (uuid?: string) => void;
const assetInitDefault = Asset.prototype.initDefault;
Object.setPrototypeOf(type, Asset);
Object.setPrototypeOf(type.prototype, Asset.prototype);
type.OptimizationPolicy = LegacyPrefab.OptimizationPolicy;
type.OptimizationPolicyThreshold = LegacyPrefab.OptimizationPolicyThreshold;
js.value(type, '_utils', utils);

type PrefabAssemblyState = Pick<LegacyPrefab, 'data' | 'optimizationPolicy' | '_doInstantiate' | 'compileCreateFunction'> & {
    _instantiatedTimes: number;
    _createFunction: ((root?: Node) => Node) | null;
};
type PrefabWithTemplate = LegacyPrefab & { _templateData?: unknown };

function assemblePrefabGraph (root: unknown): void {
    if (root instanceof Node) commitNativeNodeAssembly(root);
}

legacyCC.internal.commitNativePrefabAssembly = assemblePrefabGraph;

const enum PrefabObjectKind {
    Construct,
    Object,
    NullPrototype,
    Array,
}

const enum PrefabValueKind {
    Constant,
    Reference,
    Module,
}

type CachedValue = [PrefabValueKind, any];
type CachedAssignment = [PropertyKey, CachedValue];
type CachedField = [0, PropertyKey, CachedValue] | [1, PropertyKey, CachedAssignment[]];
type CachedObject = [PrefabObjectKind, CachedValue, unknown[], CachedField[]];

function createPrefabFactory (plan: CachedObject[]): (redirect?: Node) => any {
    return (redirect?: Node): any => withPrefabAssembly(() => {
        const objects: any[] = new Array(plan.length);
        const constructed = new Set<number>();
        type Frame = { object: number; field: number; member: number; owner: any; assignments?: CachedAssignment[] };
        const frames: Frame[] = [];

        function valueOf ([kind, value]: CachedValue): any {
            if (kind === PrefabValueKind.Reference) return objects[value];
            if (kind === PrefabValueKind.Module) {
                return (value as string).split('.').reduce((owner, name) => owner[name], globalThis as any);
            }
            return value;
        }

        function create (index: number): void {
            const [kind, constructor, args] = plan[index];
            const reused = index === 0 && redirect;
            let object: any;
            if (reused) object = redirect;
            else if (kind === PrefabObjectKind.Object) object = {};
            else if (kind === PrefabObjectKind.NullPrototype) object = Object.create(null);
            else if (kind === PrefabObjectKind.Array && !args.length) object = [];
            else object = Reflect.construct(valueOf(constructor), args);
            if (!reused && (object instanceof Node || object instanceof Component)) {
                recordPrefabUndo(() => {
                    if (legacyCC.isValid(object)) object._destroyImmediate();
                });
            }
            objects[index] = object;
            constructed.add(index);
            frames.push({ object: index, field: 0, member: 0, owner: object });
        }

        create(0);
        while (frames.length) {
            const frame = frames[frames.length - 1];
            const fields = plan[frame.object][3];
            if (frame.field === fields.length) {
                frames.pop();
                continue;
            }
            if (!frame.assignments) {
                const field = fields[frame.field];
                const object = objects[frame.object];
                frame.owner = field[0] === 0 ? object : object[field[1]];
                frame.assignments = field[0] === 0 ? [[field[1], field[2]]] : field[2];
            }
            const [key, expression] = frame.assignments[frame.member];
            if (expression[0] === PrefabValueKind.Reference && !constructed.has(expression[1])) {
                create(expression[1]);
                continue;
            }
            const owner = frame.owner;
            Reflect.set(owner == null ? owner : Object(owner), key, valueOf(expression));
            if (++frame.member === frame.assignments.length) {
                ++frame.field;
                frame.member = 0;
                frame.assignments = undefined;
            }
        }
        return objects[0];
    });
}

legacyCC.internal.createPrefabFactory = createPrefabFactory;

Object.defineProperties(type.prototype, {
    constructor: { ...native.constructor, value: Prefab },
    data: {
        ...native.data,
        get (this: PrefabWithTemplate): unknown {
            const root = native.data.get!.call(this) as Node | null;
            if (root && root !== this._templateData) {
                Object.defineProperty(this, '_templateData', { value: root, writable: true, configurable: true });
            }
            return root ?? (Object.prototype.hasOwnProperty.call(this, '_templateData') ? this._templateData : null);
        },
        set (this: PrefabWithTemplate, value: unknown) {
            native.data.set!.call(this, value instanceof Node ? value : null);
            // The prefab asset owns this serialized graph reference, including fields stored on its template wrapper.
            Object.defineProperty(this, '_templateData', { value, writable: true, configurable: true });
        },
    },
    validate: descriptors.validate,
    compileCreateFunction: {
        ...descriptors.compileCreateFunction,
        value (this: LegacyPrefab): void {
            if (SUPPORT_JIT) {
                native.compileCreateFunction.value.call(this);
            }
        },
    },
    _doInstantiate: {
        ...descriptors._doInstantiate,
        value (this: PrefabAssemblyState, rootToRedirect?: Node): Node {
            if (!this.data._prefab) {
                warnID(3700);
            }
            if (!this._createFunction) {
                this.compileCreateFunction();
            }
            return withPrefabAssembly(() => {
                const root = this._createFunction!(rootToRedirect);
                // The caller assembling a redirected root still has to expand
                // nested instances and apply overrides to that placeholder.
                if (!rootToRedirect && root instanceof Node) {
                    recordPrefabUndo(() => root._destroyImmediate());
                    assemblePrefabGraph(root);
                }
                return root;
            });
        },
    },
    initDefault: {
        ...descriptors.initDefault,
        value (this: LegacyPrefab, uuid?: string): void {
            if (Asset.prototype.initDefault !== assetInitDefault) {
                LegacyPrefab.prototype.initDefault.call(this, uuid);
                return;
            }
            nativeInitDefault.call(this, uuid);
            const root = this.data as Node;
            const prefabInfo = new legacyCC._PrefabInfo();
            prefabInfo.asset = this;
            prefabInfo.root = root;
            root._prefab = prefabInfo;
        },
    },
    _instantiate: {
        ...descriptors._instantiate,
        value (this: PrefabAssemblyState): Node {
            const policy = Prefab.OptimizationPolicy;
            const useCache = SUPPORT_JIT && this.optimizationPolicy !== policy.SINGLE_INSTANCE
                && (this.optimizationPolicy === policy.MULTI_INSTANCE || this._instantiatedTimes + 1 >= Prefab.OptimizationPolicyThreshold);
            let node: Node;
            if (useCache) {
                node = this._doInstantiate();
                this.data._instantiate(node);
            } else {
                node = this.data._instantiate();
            }
            ++this._instantiatedTimes;
            return node;
        },
    },
    _ctor: {
        configurable: true,
        writable: true,
        value (this: LegacyPrefab): void {
            jsb.Asset.prototype._ctor.call(this);
            (this as any)._createFunction = null;
            (this as any)._instantiatedTimes = 0;
        },
    },
    createNode: {
        configurable: true,
        writable: true,
        value (this: LegacyPrefab, callback: (error: Error | null, node: Node) => void): void {
            const node = legacyCC.instantiate(this) as Node;
            node.name = this.name;
            callback(null, node);
        },
    },
});
type.prototype.onLoaded = function onLoaded (this: LegacyPrefab): void {
    withPrefabAssembly(() => {
        const root = this.data;
        utils.expandNestedPrefabInstanceNode(root);
        utils.applyTargetOverrides(root);
        assemblePrefabGraph(root);
        updateChildrenForDeserialize(root);
        root.walk((node) => { void node.components; });
    });
};
js.unregisterClass(LegacyPrefab);
for (const [name, value] of [['data', null], ['optimizationPolicy', 0], ['persistent', false]] as const) {
    serializable(type.prototype, name, () => value);
    editable(type.prototype, name, Object.getOwnPropertyDescriptor(type.prototype, name));
}
ccclass('cc.Prefab')(Prefab);
legacyCC.Prefab = Prefab;
