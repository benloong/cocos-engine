/*
 Copyright (c) 2026 Xiamen Yaji Software Co., Ltd.

 http://www.cocos.com

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in
 all copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 THE SOFTWARE.
*/

import { ccclass, displayOrder, executionOrder, help, menu, serializable, type } from 'cc.decorator';
import { DEBUG, EDITOR } from 'internal:constants';
import { ccenum, cclegacy, warnID } from '../../core';
import { SpriteAtlas } from '../assets/sprite-atlas';
import { Material } from '../../asset/assets';
import { BlendFactor } from '../../gfx';
import { NativeRenderEntity } from '../renderer/native-2d';
import { assertScriptComponentBase, installBoundState, nativeComponentAPI, nativeDestruction } from '../../scene-graph/component.jsb';
import { RenderEntity, RenderEntityType } from '../renderer/render-entity';
import { CACHE_KEY } from '../../core/data/decorators/utils';
import type { Sprite as TSSprite } from './sprite';
import { Vec2 } from '../../core/math/vec2';
import { SpriteFrame } from '../assets/sprite-frame';
import { UIRenderer } from '../framework/ui-renderer';
import { nativeBindingDescriptors } from '../framework/native-component-backend.jsb';
import { nativeColorView } from '../framework/native-ui-color.jsb';
import { bindNativeMaterialSlots, patchNativeMaterialAPIs, releaseNativeMaterialSlots, syncNativeMaterialSlots } from '../framework/native-ui-materials';

declare const n2d: any;
declare const jsb: any;

export enum SpriteType { SIMPLE = 0, SLICED = 1, TILED = 2, FILLED = 3 }
enum FillType { HORIZONTAL = 0, VERTICAL = 1, RADIAL = 2 }
enum SizeMode { CUSTOM = 0, TRIMMED = 1, RAW = 2 }
ccenum(SpriteType); ccenum(FillType); ccenum(SizeMode);
export enum SpriteEventType { SPRITE_FRAME_CHANGED = 'spriteframe-changed' }

/** Serialization and public API bridges; native owns geometry and materials. */
@help('i18n:cc.Sprite')
@executionOrder(110)
@menu('2D/Sprite')
class Sprite extends UIRenderer {
    public static FillType = FillType;
    public static Type = SpriteType;
    public static SizeMode = SizeMode;
    public static EventType = SpriteEventType;

    @serializable
    protected _spriteFrame: SpriteFrame | null = null;
    @serializable
    protected _type = 0;
    @serializable
    protected _fillType = 0;
    @serializable
    protected _sizeMode = 1;
    @serializable
    protected _fillCenter: Vec2 = new Vec2(0, 0);
    @serializable
    protected _fillStart = 0;
    @serializable
    protected _fillRange = 0;
    @serializable
    protected _isTrimmedMode = true;
    @serializable
    protected _useGrayscale = false;
    @serializable
    protected _atlas: SpriteAtlas | null = null;

    private _native: any = null;
    private _fillCenterView: Vec2 | null = null;

    get priority (): number { return super.priority; }
    set priority (value: number) {
        super.priority = value;
        this._native?.setPriority(value);
    }

    @type(SpriteAtlas)
    get spriteAtlas (): SpriteAtlas | null { return this._atlas; }
    set spriteAtlas (value: SpriteAtlas | null) { this._atlas = value; }

    get trim (): boolean { return this._isTrimmedMode; }
    set trim (value: boolean) { this._isTrimmedMode = value; this._native?.setTrim(value); }

    get grayscale (): boolean { return this._useGrayscale; }
    set grayscale (value: boolean) { this._useGrayscale = value; this._native?.setGrayscale(value); }

    public changeSpriteFrameFromAtlas (name: string): void {
        if (!this._atlas) { warnID(16377); return; }
        this.spriteFrame = this._atlas.getSpriteFrame(name);
    }

    /** @deprecated since v3.7.0. Native chooses the texture-dependent variant. */
    public changeMaterialForDefine (): void { this._native?.refreshMaterial(); }

    @type(SpriteFrame)
    @displayOrder(5)
    get spriteFrame (): SpriteFrame | null {
        return this._spriteFrame;
    }

    set spriteFrame (value: SpriteFrame | null) {
        if (this._spriteFrame === value) {
            return;
        }
        this._spriteFrame = value;
        if (!nativeComponentAPI) this._syncFrame();
        if (EDITOR) this.node.emit(SpriteEventType.SPRITE_FRAME_CHANGED, this);
    }

    @type(SpriteType)
    @displayOrder(6)
    get type (): number {
        return this._type;
    }

    set type (value: number) {
        this._type = value;
        this._native?.setType(value);
    }

    @type(FillType)
    get fillType (): number {
        return this._fillType;
    }

    set fillType (value: number) {
        this._fillType = value;
        this._native?.setFillType(value);
    }

    get fillStart (): number {
        return this._fillStart;
    }

    set fillStart (value: number) {
        this._fillStart = Math.min(1, Math.max(0, value));
        this._native?.setFillStart(this._fillStart);
    }

    get fillRange (): number {
        return this._fillRange;
    }

    set fillRange (value: number) {
        this._fillRange = Math.min(1, Math.max(-1, value));
        this._native?.setFillRange(this._fillRange);
    }

    @type(SizeMode)
    get sizeMode (): number {
        return this._sizeMode;
    }

    set sizeMode (value: number) {
        this._sizeMode = value;
        this._native?.setSizeMode(value);
    }

    get srcBlendFactor (): BlendFactor {
        return this._srcBlendFactor;
    }

    set srcBlendFactor (value: BlendFactor) {
        this._srcBlendFactor = value;
        this._native?.setSrcBlendFactor(value);
    }

    get dstBlendFactor (): BlendFactor {
        return this._dstBlendFactor;
    }

    set dstBlendFactor (value: BlendFactor) {
        this._dstBlendFactor = value;
        this._native?.setDstBlendFactor(value);
    }

    get fillCenter (): Vec2 {
        return this._bindFillCenter();
    }

    set fillCenter (value: Vec2) {
        if (this._native) this._native.setFillCenter(value.x, value.y);
        else this._fillCenter.set(value);
    }

    get customMaterial (): Material | null {
        return this._customMaterial;
    }

    set customMaterial (value: Material | null) {
        this._customMaterial = value;
        this._syncMaterial();
    }

    private _mask: { setType (type: number): void } | null = null;

    /** @engineInternal */
    public _setMask (mask: { setType (type: number): void } | null): void {
        if (this._mask === mask) return;
        this._mask = mask;
        if (this._native) this._mask?.setType(3);
    }

    public __preload (): void {
        // Native lifecycle owns the render entity; avoid the JS assembler path.
        if (!nativeComponentAPI) this.node._uiProps.uiComp = this;
    }

    public onLoad (): void {
        if (nativeComponentAPI) {
            n2d.Component.prototype.onAttach.call(this);
        } else {
            // A pre-load fillCenter view still points at the serialized coordinates.
            const { x, y } = this._fillCenter;
            this._native = new n2d.Sprite();
            this._native.setNode(this.node);
            this._restoreNativeProperties(x, y);
        }
        if (nativeComponentAPI) this._renderEntity.enabled = this.enabledInHierarchy;
        else this._native.setEnabled(this.enabledInHierarchy);
        this._mask?.setType(3);
    }

    /** @engineInternal Apply serialized fields before activation can observe the component. */
    public _restoreNativeProperties (centerX = this._fillCenter.x, centerY = this._fillCenter.y): void {
        this._updateColor();
        bindNativeMaterialSlots(this);
        this._native.setTrim(this._isTrimmedMode);
        this._native.setGrayscale(this._useGrayscale);
        this._native.setType(this._type);
        this._native.setFillType(this._fillType);
        this._native.setFillStart(this._fillStart);
        this._native.setFillRange(this._fillRange);
        this._native.setFillCenter(centerX, centerY);
        this._bindFillCenter();
        this._native.setSizeMode(this._sizeMode);
        this._native.setSrcBlendFactor(this._srcBlendFactor);
        this._native.setDstBlendFactor(this._dstBlendFactor);
        this._native.setPriority(this.priority);
        this._syncFrame();
    }

    public onEnable (): void {
        if (nativeComponentAPI) {
            this._renderEntity.enabled = true;
            n2d.Component.prototype.onEnable.call(this);
        } else this._native?.setEnabled(true);
    }

    public onDisable (): void {
        if (nativeComponentAPI) {
            this._renderEntity.enabled = false;
            n2d.Component.prototype.onDisable.call(this);
        } else this._native?.setEnabled(false);
    }

    public onDestroy (): void {
        if (!nativeComponentAPI && this.node._uiProps.uiComp === this) this.node._uiProps.uiComp = null;
        this._mask = null;
        releaseNativeMaterialSlots(this);
        this._releaseFillCenterView();
        if (this._native) {
            if (nativeComponentAPI) n2d.Component.prototype.onDetach.call(this);
            else {
                this._native.setEnabled(false);
                this._native.setNode(null);
            }
            this._native = null;
        }
    }

    public _onPreDestroy (): void {
        try {
            super._onPreDestroy();
            if (nativeDestruction) releaseNativeMaterialSlots(this);
        } finally {
            this._releaseFillCenterView();
        }
    }

    private _releaseFillCenterView (): void {
        const center = this._fillCenterView;
        if (center) {
            Object.defineProperties(center, { x: { value: center.x, writable: true }, y: { value: center.y, writable: true } });
            this._fillCenterView = null;
        }
    }

    private _bindFillCenter (): Vec2 {
        const center = this._fillCenter;
        if (this._fillCenterView !== center) {
            this._releaseFillCenterView();
            let x = center.x, y = center.y;
            Object.defineProperties(center, {
                x: { configurable: true, enumerable: true,
                    get: () => this._native ? this._native.getFillCenterX() : x,
                    set: (value: number) => { x = value; this._native?.setFillCenter(value, center.y); } },
                y: { configurable: true, enumerable: true,
                    get: () => this._native ? this._native.getFillCenterY() : y,
                    set: (value: number) => { y = value; this._native?.setFillCenter(center.x, value); } },
            });
            this._fillCenterView = center;
        }
        return center;
    }

    protected _updateColor (): void {
        if (this._native) {
            this._native.setColorRGBA(this._color.r, this._color.g, this._color.b, this._color.a);
        }
    }

    private _syncMaterial (): void {
        if (this._native) {
            this._native.setMaterial(this._customMaterial);
            if (!this._customMaterial) this._mask?.setType(3);
            syncNativeMaterialSlots(this);
        }
    }

    private _syncFrame (): void {
        if (!this._native) {
            return;
        }
        const frame = this._spriteFrame;
        if (!frame) {
            this._native.clearFrame();
            return;
        }
        this._native.setFrame(frame);
    }
}

patchNativeMaterialAPIs(Sprite);

// Save the generated entry points before adapting colliding public material methods.
// Each call still uses the bound Sprite itself as its receiver.
function installBoundSprite (): typeof TSSprite {
    const binding = n2d.Sprite;
    const proto = binding.prototype;
    const calls = Object.create(null);
    const nativeMethods = Object.create(null);
    const backend = nativeBindingDescriptors(binding);
    for (const name of Object.keys(backend)) {
        const desc = backend[name];
        if (name !== 'constructor' && typeof desc.value === 'function' && !(name in calls)) {
            const method = desc.value;
            calls[name] = method;
            nativeMethods[name] = function (...args) { return method.apply(this.receiver, args); };
        }
    }

    Object.setPrototypeOf(proto, UIRenderer.prototype);
    Object.setPrototypeOf(binding, UIRenderer);
    const descriptors = Object.getOwnPropertyDescriptors(Sprite.prototype);
    Reflect.deleteProperty(descriptors, 'constructor');
    Object.defineProperties(proto, descriptors);
    Object.assign(binding, { Type: SpriteType, FillType, SizeMode, EventType: SpriteEventType });
    binding[CACHE_KEY] = (Sprite as any)[CACHE_KEY];
    proto.getNode = calls.getNode;
    const initialized = new WeakSet<object>();
    proto._ctor = function () {
        if (initialized.has(this)) return;
        const info = jsb.Node._componentBindingInfo(this);
        if (!info) {
            // Borrowed RichText segments keep the generated backend API.
            Object.assign(this, calls);
            return;
        }
        initialized.add(this);
        this._native = Object.create(nativeMethods);
        this._native.receiver = this;
        this._id = info.id;
        this._objFlags = 0;
        this._name = '';
        this.__prefab = this._sceneGetter = null;
        this._materials = [];
        this._materialInstances = [];
        this._customMaterial = this._atlas = this._mask = null;
        this._internalId = this._dirtyVersion = this._instanceMaterialType = this._flagChangedVersion = -1;
        this._renderData = this._assembler = this._postAssembler = this._lastParent = null;
        this._renderFlag = true;
        Object.defineProperty(this, '_spriteFrame', {
            configurable: true, enumerable: true,
            get () { return this._native?.getFrame() ?? null; },
            set (frame: SpriteFrame | null) { this._native?.setFrame(frame); },
        });
        this._color = nativeColorView(this);
        this._srcBlendFactor = BlendFactor.SRC_ALPHA;
        this._dstBlendFactor = BlendFactor.ONE_MINUS_SRC_ALPHA;
        this._priority = info.priority;
        this._type = info.type;
        this._fillType = info.fillType;
        this._fillStart = info.fillStart;
        this._fillRange = info.fillRange;
        this._sizeMode = info.sizeMode;
        this._isTrimmedMode = true;
        this._useGrayscale = false;
        this._fillCenter = new Vec2();
        this._fillCenterView = null;
        // Reuse RenderEntity's normal initialization with the already-owned C++ entity.
        function BoundRenderEntity () {}
        BoundRenderEntity.prototype = Object.create(RenderEntity.prototype, { _nativeObj: { value: info.entity } });
        this._renderEntity = Reflect.construct(RenderEntity, [RenderEntityType.STATIC], BoundRenderEntity);
        this._bindFillCenter();
        installBoundState(this);
    };
    if (jsb.Node._installNativeShell?.length === 5) {
        jsb.Node._installNativeShell(undefined, { backendFacade: { calls: nativeMethods, backend }, sprite: {
            prototype: proto, descriptors: Object.getOwnPropertyDescriptors(proto), home: Sprite.prototype, initialized, calls, methods: nativeMethods,
            entity: RenderEntity, nativeEntity: NativeRenderEntity, type: RenderEntityType.STATIC,
            entityDescriptors: Object.getOwnPropertyDescriptors(RenderEntity.prototype), vec2: Vec2,
            src: BlendFactor.SRC_ALPHA, dst: BlendFactor.ONE_MINUS_SRC_ALPHA,
            operations: {
                get: Reflect.get, set: Reflect.set, apply: Reflect.apply, bind: Function.prototype.bind, box: Object, create: Object.create,
                capture: Array.prototype.map.bind(Object.freeze({ 0: 0, length: 1 })), boolean: Boolean,
            },
            api: { editor: EDITOR, debug: DEBUG, events: SpriteEventType, warn: warnID },
        } });
    }
    return binding;
}

type PublicSprite = TSSprite;
/** @final On native component builds, access Sprite with node.getComponent(Sprite). */
const PublicSprite: typeof TSSprite = nativeComponentAPI ? installBoundSprite() : Sprite as unknown as typeof TSSprite;
export { PublicSprite as Sprite };
ccclass('cc.Sprite')(PublicSprite);
if (nativeComponentAPI) {
    // CCClass assigns $super before publishing the name or class ID.
    Object.defineProperty(PublicSprite, '$super', {
        configurable: true,
        get () { return UIRenderer; },
        set () { assertScriptComponentBase(this); },
    });
}
cclegacy.Sprite = PublicSprite;

if (jsb.Node._installNativeShell?.length === 5) {
    jsb.Node._installNativeShell(undefined, { spriteCleanup: {
        prototype: PublicSprite.prototype, descriptors: Object.getOwnPropertyDescriptors(PublicSprite.prototype),
        home: Sprite.prototype, release: releaseNativeMaterialSlots, nativeDestruction,
        defaults: { type: PublicSprite, fields: [['_fillCenter', 'vec2', Vec2, [0, 0]]] },
    } });
}
