/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { IDGenerator as SharedIDGenerator } from './id-generator.legacy';

export * from './id-generator.legacy';
type PublicIDGenerator = SharedIDGenerator;
let PublicIDGenerator: typeof SharedIDGenerator = SharedIDGenerator;
export { PublicIDGenerator as IDGenerator };
declare const jsb: any;

if (typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { baseConstructor: { type: SharedIDGenerator, idGenerator: true } });
    PublicIDGenerator = native?.type || PublicIDGenerator;
}
