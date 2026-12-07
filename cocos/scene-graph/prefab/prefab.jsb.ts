/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { serializable, editable, ccclass } from 'cc.decorator';
import { Prefab as LegacyPrefab } from './prefab.legacy';
import { Asset } from '../../asset/assets/asset';
import { legacyCC } from '../../core/global-exports';
import { js } from '../../core';
import { compile } from '../../serialization/instantiate-jit';
import { SUPPORT_JIT } from 'internal:constants';
import { warnID } from '../../core/platform/debug';
import * as utils from './utils';
import { Node } from '../node';
import { withPrefabAssembly } from './assembly-transaction.native';
import { updateChildrenForDeserialize } from '../../core/utils/jsb-utils';

declare const jsb: any;
export type Prefab = LegacyPrefab;

const binding = jsb.Node._installNativeShell(undefined, { prefab: {
    type: jsb.Prefab, asset: Asset, declaration: LegacyPrefab, descriptors: Object.getOwnPropertyDescriptors(LegacyPrefab.prototype),
    backend: Object.getOwnPropertyDescriptors(jsb.Prefab.prototype), assetBackend: Object.getOwnPropertyDescriptors(Asset.prototype),
    legacy: legacyCC, node: Node, jit: SUPPORT_JIT, compile, warn: warnID, utils,
    records: { PrefabInfo: utils.PrefabInfo, CompPrefabInfo: utils.CompPrefabInfo },
} });
if (binding !== jsb.Prefab || typeof binding !== 'function') {
    throw new Error('Native Prefab binding was not installed');
}

export const Prefab: typeof LegacyPrefab = binding;
Object.defineProperties(binding.prototype, {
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
