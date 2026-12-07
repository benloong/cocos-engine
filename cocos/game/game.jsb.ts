/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.
*/
import { Game, game } from './game';
export * from './game';

declare const jsb: any;

if (typeof jsb.Director?.prototype.adoptFrameDriver === 'function') {
    const native = jsb.Director.getInstance();
    class FramePacer {
        private _handle = 0;
        private _playing = false;
        private _native = false;
        private _rate: number;
        public onTick: (() => void) | null;
        private _callback = (): void => {
            if (this._playing) this._handle = requestAnimationFrame(this._callback);
            this.onTick?.();
        };
        constructor (onTick: (() => void) | null, rate: number) {
            this.onTick = onTick;
            this._rate = rate;
        }
        get targetFrameRate (): number { return this._rate; }
        set targetFrameRate (rate: number) {
            if (this._rate === rate) return;
            if (!(rate > 0)) throw Error('Frame rate must be positive');
            this._rate = rate;
            jsb.setPreferredFramesPerSecond(rate);
            if (this._playing) { this.stop(); this.start(); }
        }
        start (): void {
            if (this._playing) return;
            this._playing = true;
            if (this._native) native.setEngineDriven(true);
            else this._handle = requestAnimationFrame(this._callback);
        }
        stop (): void {
            if (!this._playing) return;
            this._playing = false;
            if (this._native) native.setEngineDriven(false);
            else cancelAnimationFrame(this._handle);
            this._handle = 0;
        }
        adopt (): boolean {
            if (this._playing && !native.adoptFrameDriver(this._handle)) return false;
            this._native = true;
            return true;
        }
    }
    const runtime = game as unknown as {
        _inited: boolean; _initTime: number; _paused: boolean;
        _startTime: number; _deltaTime: number; _useFixedDeltaTime: boolean;
        _pacer: FramePacer;
        _updateCallback(): void;
    };
    const proto = Game.prototype as unknown as { _updateCallback(): void; initPacer(): void };
    const initPacer = proto.initPacer;
    proto.initPacer = function (): void {
        initPacer.call(this);
        if (this === game) runtime._pacer = new FramePacer(runtime._pacer.onTick, runtime._pacer.targetFrameRate);
    };
    const update = proto._updateCallback;
    let attached = false;
    proto._updateCallback = function (): void {
        if (this !== game) return update.call(this);
        update.call(this);
        if (attached || !runtime._inited || !runtime._initTime) return;
        if (!runtime._pacer.adopt()) return;
        attached = true;
        native.setFrameStartTime(runtime._startTime);
        native.setDeltaTime(runtime._deltaTime);
        native.setFrameInterval(game.frameTime / 1000);
        native.setDeltaThreshold(Game.DEBUG_DT_THRESHOLD);
        Object.defineProperties(game, {
            _startTime: { configurable: true, get: () => native.getFrameStartTime(), set: v => native.setFrameStartTime(v) },
            _deltaTime: { configurable: true, get: () => native.getDeltaTime(), set: v => native.setDeltaTime(v) },
            _useFixedDeltaTime: { configurable: true, get: () => native.isFixedDeltaTime(), set: v => native.setFixedDeltaTime(v) },
            frameTime: { configurable: true, get: () => native.getFrameInterval() * 1000, set: v => native.setFrameInterval(v / 1000) },
        });
        Object.defineProperty(Game, 'DEBUG_DT_THRESHOLD', {
            configurable: true, get: () => native.getDeltaThreshold(), set: v => native.setDeltaThreshold(v),
        });
    };
}
