/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Pool as SharedPool } from './pool.legacy';
import { ScalableContainer, scalableContainerManager } from './scalable-container';
import { max } from '../math/bits';

export * from './pool.legacy';
type PublicPool<T> = SharedPool<T>;
let PublicPool: typeof SharedPool = SharedPool;
export { PublicPool as Pool };

declare const jsb: any;
if (typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { poolConstructor: {
        type: SharedPool, parent: ScalableContainer, manager: scalableContainerManager, max, registered: true,
    } });
    PublicPool = native?.type || PublicPool;
}
