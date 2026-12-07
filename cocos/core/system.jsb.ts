/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { System as SharedSystem } from './system.legacy';

export * from './system.legacy';
type PublicSystem = SharedSystem;
let PublicSystem: typeof SharedSystem = SharedSystem;
export { PublicSystem as System };
declare const jsb: any;

if (typeof jsb !== 'undefined' && typeof jsb.Director?._registerSystems !== 'function' && jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { baseConstructor: { type: SharedSystem, idGenerator: false } });
    PublicSystem = native?.type || PublicSystem;
}
