/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Color } from '../../core/math/color';
import { ValueType } from '../../core/value-types/value-type';

declare const jsb: any;

type Binding = { owner: any; bytes: Uint8ClampedArray };
const bindings = new WeakMap<Color, Binding>();
const writes = new Set(['set', 'fill', 'copyWithin', 'reverse', 'sort']);
function sync (binding: Binding): void {
    if (!binding.owner?._native) return;
    const bits = binding.owner._native.getColorBits();
    for (let i = 0; i < 4; ++i) binding.bytes[i] = (bits >>> (8 * i)) & 255;
}
function publish (binding: Binding): void {
    const bytes = binding.bytes;
    binding.owner?._native?.setColorRGBA(bytes[0], bytes[1], bytes[2], bytes[3]);
}

export function nativeColorView (owner: any): Color {
    const view = new Color();
    const binding: Binding = { owner, bytes: new Uint8ClampedArray(4) };
    // Color's scalar/vector accessors and several static methods use _data.
    // Keep its clamping and bulk operations, while C++ remains authoritative.
    let proxy: Uint8ClampedArray;
    proxy = new Proxy(binding.bytes, {
        get (target, key) {
            sync(binding);
            const value = Reflect.get(target, key, target);
            if (typeof value !== 'function' || key === 'constructor') return value;
            return (...args: unknown[]) => {
                sync(binding);
                const result = Reflect.apply(value, target, args);
                if (writes.has(String(key))) publish(binding);
                return result === target ? proxy : result;
            };
        },
        set (target, key, value) {
            sync(binding);
            const ok = Reflect.set(target, key, value, target);
            if (ok) publish(binding);
            return ok;
        },
    });
    Object.defineProperty(view, '_data', { configurable: true, writable: true, value: proxy });
    bindings.set(view, binding);
    return view;
}

export function writeNativeColor (view: Color, value: Readonly<Color>): void {
    const binding = bindings.get(view)!;
    binding.bytes.set([value.r, value.g, value.b, value.a]);
    publish(binding);
}

export function detachNativeColor (view: Color): void {
    const binding = bindings.get(view);
    if (!binding) return;
    sync(binding);
    binding.owner = null;
    Object.defineProperty(view, '_data', { configurable: true, writable: true, value: binding.bytes });
    bindings.delete(view);
}

if (jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { colorView: {
        functions: { create: nativeColorView, write: writeNativeColor, detach: detachNativeColor },
        bindings, writes, valueTypes: { color: Color, base: ValueType,
            colorDescriptors: Object.getOwnPropertyDescriptors(Color.prototype), colorStatics: Object.getOwnPropertyDescriptors(Color) },
    } });
    if (native) {
        nativeColorView = native.create;
        writeNativeColor = native.write;
        detachNativeColor = native.detach;
    }
}
