/*
 Copyright (c) 2017-2023 Xiamen Yaji Software Co., Ltd.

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

import { EDITOR } from 'internal:constants';
import { disallowMultiple, displayOrder, executeInEditMode, executionOrder, help, menu, tooltip } from 'cc.decorator';
import { Component } from '../../scene-graph/component';
import { nativeProperty, registerBoundComponent } from '../../scene-graph/native-component.jsb';
import { Rect, Size, Vec2, Vec3, geometry, Mat4, visibleRect, warnID } from '../../core';
import { director } from '../../game/director';
import { NodeEventType } from '../../scene-graph/node-event';
import { queueUITransformSiblingOrder } from './ui-transform-sibling-order';

declare const n2d: any;
declare const jsb: any;

const _isHitWorld = new Vec2();
const _isHitMat4 = new Mat4();

@help('i18n:cc.UITransform')
@executionOrder(110)
@menu('UI/UITransform')
@disallowMultiple
@executeInEditMode
class UITransform extends Component {
    public static EventType = NodeEventType;

    protected _contentSize = new Size(100, 100);

    protected _anchorPoint = new Vec2(0.5, 0.5);

    protected _priority = 0;

    private _native: any = null;

    @displayOrder(0)
    @tooltip('i18n:ui_transform.content_size')
    get contentSize (): Readonly<Size> {
        return this._contentSize;
    }

    set contentSize (value: Readonly<Size>) {
        if (this._contentSize.equals(value)) {
            return;
        }
        if (this._native) {
            this._native.setContentSizeXY(value.width, value.height);
        } else {
            const previous = EDITOR ? this._contentSize.clone() : undefined;
            this._contentSize.set(value);
            this.node.emit(NodeEventType.SIZE_CHANGED, previous);
        }
    }

    get width (): number {
        return this._contentSize.width;
    }

    set width (value: number) {
        this.setContentSize(value, this._contentSize.height);
    }

    get height (): number {
        return this._contentSize.height;
    }

    set height (value: number) {
        this.setContentSize(this._contentSize.width, value);
    }

    get anchorPoint (): Readonly<Vec2> {
        return this._anchorPoint;
    }

    set anchorPoint (value: Readonly<Vec2>) {
        if (this._anchorPoint.equals(value)) {
            return;
        }
        this._native.setAnchorPointXY(value.x, value.y);
        this.node?.emit(NodeEventType.ANCHOR_CHANGED, this._anchorPoint);
    }

    get anchorX (): number {
        return this._anchorPoint.x;
    }

    set anchorX (value: number) {
        this.setAnchorPoint(value, this._anchorPoint.y);
    }

    get anchorY (): number {
        return this._anchorPoint.y;
    }

    set anchorY (value: number) {
        this.setAnchorPoint(this._anchorPoint.x, value);
    }

    get priority (): number {
        return this._priority;
    }

    set priority (value: number) {
        if (this._priority === value) {
            return;
        }
        if (this.node?.getComponent('cc.RenderRoot2D')) {
            warnID(6706);
            return;
        }
        this._priority = value;
        queueUITransformSiblingOrder(this.node?.parent);
    }

    get visibility (): number {
        const camera = director.root!.batcher2D.getFirstRenderCamera(this.node);
        return camera ? camera.visibility : 0;
    }

    get cameraPriority (): number {
        const camera = director.root!.batcher2D.getFirstRenderCamera(this.node);
        return camera ? camera.priority : 0;
    }

    public setContentSize (size: Size): void;
    public setContentSize (width: number, height: number): void;
    public setContentSize (size: Size | number, height?: number): void {
        if (typeof size === 'number') {
            this.contentSize = new Size(size, height!);
        } else {
            this.contentSize = size;
        }
    }

    public setAnchorPoint (point: Vec2 | Readonly<Vec2> | number, y?: number): void {
        if (typeof point === 'number') {
            this.anchorPoint = new Vec2(point, y!);
        } else {
            this.anchorPoint = point;
        }
    }

    public isHit (uiPoint: Vec2): boolean {
        if (!this._native) {
            return false;
        }
        const cameras = this._getRenderScene().cameras;
        for (let i = 0; i < cameras.length; i++) {
            const camera = cameras[i];
            if (!(camera.visibility & this.node.layer)) {
                continue;
            }

            camera.node.getWorldRT(_isHitMat4);
            const m12 = _isHitMat4.m12;
            const m13 = _isHitMat4.m13;
            const center = visibleRect.center;
            _isHitMat4.m12 = center.x - (_isHitMat4.m00 * m12 + _isHitMat4.m04 * m13);
            _isHitMat4.m13 = center.y - (_isHitMat4.m01 * m12 + _isHitMat4.m05 * m13);
            Mat4.invert(_isHitMat4, _isHitMat4);
            Vec2.transformMat4(_isHitWorld, uiPoint, _isHitMat4);
            if (this._native.containsWorldPointXY(_isHitWorld.x, _isHitWorld.y)) {
                return true;
            }
        }
        return false;
    }

    public hitTest (screenPoint: Vec2, windowId = 0, worldPoint?: Vec2): boolean {
        if (!this._native) return false;
        if (!worldPoint) return this._native.hitTestXY(screenPoint.x, screenPoint.y, windowId);
        const hit = this._native.getHitTestWorldPointXY(screenPoint.x, screenPoint.y, windowId);
        if (!Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return false;
        worldPoint.set(hit);
        return true;
    }

    public convertToNodeSpaceAR (worldPoint: Vec3, out?: Vec3): Vec3 {
        out = out || new Vec3();
        if (this._native) {
            const point = this._native.convertToNodeSpaceARXYZ(worldPoint.x, worldPoint.y, worldPoint.z);
            out.set(point.x, point.y, point.z);
        } else {
            out.set(worldPoint);
        }
        return out;
    }

    public convertToWorldSpaceAR (nodePoint: Vec3, out?: Vec3): Vec3 {
        out = out || new Vec3();
        if (this._native) {
            const point = this._native.convertToWorldSpaceARXYZ(nodePoint.x, nodePoint.y, nodePoint.z);
            out.set(point.x, point.y, point.z);
        } else {
            out.set(nodePoint);
        }
        return out;
    }

    public getBoundingBox (): Rect {
        if (this._native) {
            return new Rect(
                this._native.getBoundingBoxX(),
                this._native.getBoundingBoxY(),
                this._native.getBoundingBoxWidth(),
                this._native.getBoundingBoxHeight(),
            );
        }
        return new Rect(0, 0, 0, 0);
    }

    public getBoundingBoxToWorld (): Rect {
        if (this._native) {
            return new Rect(
                this._native.getBoundingBoxToWorldX(),
                this._native.getBoundingBoxToWorldY(),
                this._native.getBoundingBoxToWorldWidth(),
                this._native.getBoundingBoxToWorldHeight(),
            );
        }
        return new Rect(0, 0, 0, 0);
    }

    public getBoundingBoxTo (targetMat: any): Rect {
        if (!this._native) {
            return new Rect(0, 0, 0, 0);
        }
        return new Rect(
            this._native.getBoundingBoxToX(targetMat),
            this._native.getBoundingBoxToY(targetMat),
            this._native.getBoundingBoxToWidth(targetMat),
            this._native.getBoundingBoxToHeight(targetMat),
        );
    }

    public getComputeAABB (out?: geometry.AABB): geometry.AABB {
        const box = this._native ? this._native.getSelfBoundingBoxToWorld()
            : this._selfBoundingBox(new Rect()).transformMat4(this.node.worldMatrix);
        out = out || new geometry.AABB();
        geometry.AABB.set(out, box.x + box.width / 2, box.y + box.height / 2, this.node.worldPosition.z, box.width / 2, box.height / 2, 0.001);
        return out;
    }

    protected _selfBoundingBox (out: Rect): Rect {
        const width = this._contentSize.width;
        const height = this._contentSize.height;
        out.set(-this._anchorPoint.x * width, -this._anchorPoint.y * height, width, height);
        return out;
    }

    protected _parentChanged (): void {
    }

    private _markRenderDataDirty (): void {
    }

    public static _sortSiblings (): void {
    }

    public static _cleanChangeMap (): void {
    }
}

type BoundUITransform = UITransform;
const BoundUITransform: typeof UITransform = n2d.UITransform;
const bound = n2d.UITransform.prototype;
const properties = Object.getOwnPropertyDescriptors(UITransform.prototype);
for (const key of ['constructor', 'cameraPriority', 'hitTest']) Reflect.deleteProperty(properties, key);
Object.defineProperties(bound, properties);
Object.defineProperties(bound, {
    _native: { get () { return this; } },
    _priority: nativeProperty(function () { return this.getPriority(); }, function (value: number) { this.setPriority(value); }),
});
Object.assign(BoundUITransform, { EventType: NodeEventType, _sortSiblings: UITransform._sortSiblings, _cleanChangeMap: UITransform._cleanChangeMap });
function emitSizeChanged (this: UITransform): void {
    this.node?.emit(NodeEventType.SIZE_CHANGED);
}
registerBoundComponent('cc.UITransform', BoundUITransform, { _contentSize: new Size(100, 100), _anchorPoint: new Vec2(0.5, 0.5) }, (instance) => {
    const size = new Size();
    const anchor = new Vec2();
    Object.defineProperties(size, {
        width: nativeProperty(() => instance.getWidth(), (width: number) => instance.setWidth(width)),
        height: nativeProperty(() => instance.getHeight(), (height: number) => instance.setHeight(height)),
    });
    Object.defineProperties(anchor, {
        x: nativeProperty(() => instance.getAnchorX(), (x: number) => instance.setAnchorX(x)),
        y: nativeProperty(() => instance.getAnchorY(), (y: number) => instance.setAnchorY(y)),
    });
    Object.defineProperties(instance, {
        _contentSize: nativeProperty(() => size, (value: Size) => instance.setContentSizeXY(value.width, value.height)),
        _anchorPoint: nativeProperty(() => anchor, (value: Vec2) => instance.setAnchorPointXY(value.x, value.y)),
    });
    instance.setSizeChangedCallback(emitSizeChanged);
});
export { BoundUITransform as UITransform };
