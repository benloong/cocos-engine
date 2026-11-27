/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Touch as ScriptTouch } from './touch';
import { Vec2, cclegacy } from '../../core';

declare const jsb: any;
let PublicTouch: typeof ScriptTouch = ScriptTouch;
if (typeof jsb.Touch === 'function' && typeof jsb.Director?._installNativeTouch === 'function') {
    PublicTouch = jsb.Touch;
    jsb.Director._installNativeTouch(PublicTouch.prototype, Vec2.prototype, true);
} else if (typeof jsb.Director?._installNativeTouch === 'function') {
    const NativeBase = jsb.Director._Touch;
    Object.setPrototypeOf(NativeBase.prototype, ScriptTouch.prototype);
    class NativeTouch extends NativeBase {
        constructor (x: number, y: number, id = 0) {
            super();
            this.setTouchInfo(id, x, y);
        }
        public clone (): ScriptTouch {
            const id = this.getID();
            const point = this.getStartLocation(new Vec2());
            const value = new NativeTouch(point.x, point.y, id);
            this.getLocation(point); value.setPoint(point.x, point.y);
            this.getPreviousLocation(point); value.setPrevPoint(point);
            return value as unknown as ScriptTouch;
        }
    }
    PublicTouch = NativeTouch as unknown as typeof ScriptTouch;
    jsb.Director._installNativeTouch(NativeTouch.prototype, Vec2.prototype);
}
cclegacy.Touch = PublicTouch;
export { PublicTouch as Touch };
export type Touch = ScriptTouch;
