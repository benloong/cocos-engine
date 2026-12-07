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
import { withPrefabAssembly } from './assembly-transaction.native';
import { updateChildrenForDeserialize } from '../../core/utils/jsb-utils';

declare const jsb: any;
export type Prefab = LegacyPrefab;

const type = jsb.Prefab;
const descriptors = Object.getOwnPropertyDescriptors(LegacyPrefab.prototype);
const nativeInitDefault = type.prototype.initDefault;
const assetInitDefault = Asset.prototype.initDefault;
Object.setPrototypeOf(type, Asset);
Object.setPrototypeOf(type.prototype, Asset.prototype);
type.OptimizationPolicy = LegacyPrefab.OptimizationPolicy;
type.OptimizationPolicyThreshold = LegacyPrefab.OptimizationPolicyThreshold;
js.value(type, '_utils', utils);

const binding = jsb.Node._installNativeShell(undefined, { prefab: {
    type, descriptors, backend: Object.getOwnPropertyDescriptors(type.prototype), jit: SUPPORT_JIT, warn: warnID,
} });
if (binding !== jsb.Prefab || typeof binding !== 'function') {
    throw new Error('Native Prefab binding was not installed');
}

export const Prefab: typeof LegacyPrefab = binding;
type PrefabAssemblyState = Pick<LegacyPrefab, 'data' | 'optimizationPolicy' | '_doInstantiate'> & { _instantiatedTimes: number };

Object.defineProperties(binding.prototype, {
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
binding.prototype.onLoaded = function onLoaded (this: LegacyPrefab): void {
    withPrefabAssembly(() => {
        const root = this.data;
        utils.expandNestedPrefabInstanceNode(root);
        utils.applyTargetOverrides(root);
        updateChildrenForDeserialize(root);
        root.walk((node) => { void node.components; });
    });
};
js.unregisterClass(LegacyPrefab);
for (const [name, value] of [['data', null], ['optimizationPolicy', 0], ['persistent', false]] as const) {
    serializable(binding.prototype, name, () => value);
    editable(binding.prototype, name, Object.getOwnPropertyDescriptor(binding.prototype, name));
}
ccclass('cc.Prefab')(binding);
legacyCC.Prefab = binding;
