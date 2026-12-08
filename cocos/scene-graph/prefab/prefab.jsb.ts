/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Prefab } from './prefab.legacy';
import { Asset } from '../../asset/assets/asset';
import { legacyCC } from '../../core/global-exports';
import { js } from '../../core';
import { CCObjectFlags } from '../../core/data/object';
import { SUPPORT_JIT } from 'internal:constants';
import { warnID } from '../../core/platform/debug';
import * as utils from './utils';
import { Node } from '../node';
import { commitNativeNodeAssembly } from '../node.jsb';
import { Component } from '../component';
import { recordPrefabUndo, withPrefabAssembly } from './assembly-transaction.native';
import { updateChildrenForDeserialize } from '../../core/utils/jsb-utils';

export { Prefab };

type PrefabAssemblyState = Pick<Prefab, 'data' | 'compileCreateFunction'> & {
    _createFunction: ((root?: Node) => Node) | null;
};

function assemblePrefabGraph (root: unknown): void {
    if (root instanceof Node) commitNativeNodeAssembly(root);
}

const enum PrefabObjectKind {
    Construct,
    Object,
    NullPrototype,
    Array,
    TypedArray,
    ValueType,
}

const enum PrefabValueKind {
    Constant,
    Reference,
    Module,
}

type CachedValue = [PrefabValueKind, any];
type CachedAssignment = [PropertyKey, CachedValue];
type CachedField = [0, PropertyKey, CachedValue] | [1, PropertyKey, CachedAssignment[]];
type CachedObject = [PrefabObjectKind, CachedValue, unknown[], CachedField[]];

function capturePrefabPlan (source: any): CachedObject[] {
    const objects: CachedObject[] = [];
    const identities = new Map<object, number>();
    const constructors = new Map<string, CachedValue>();
    const template = source instanceof Node ? source : undefined;
    const constant = (value: unknown): CachedValue => [PrefabValueKind.Constant, value];
    const reference = (index: number): CachedValue => [PrefabValueKind.Reference, index];
    const moduleValue = (name: string): CachedValue => [PrefabValueKind.Module, name];
    const isObject = (value: any): boolean => value !== null && (typeof value === 'object' || typeof value === 'function');
    const classValues = (kind: any): boolean => !!(kind?.hasOwnProperty?.('__values__') && kind.__values__);
    const anyEnumerable = (value: object): boolean => {
        for (const key in value) return true;
        return false;
    };
    function constructorValue (ctor: Function): CachedValue {
        const name = js.getClassName(ctor);
        const saved = constructors.get(name);
        if (saved) return saved;
        let current: any;
        if (name.includes('.') && name !== 'cc.ClickEvent' && name !== 'cc.PrefabInfo') {
            try {
                current = name.split('.').reduce((owner, key) => owner[key], globalThis as any);
            } catch {
                // The constructor can still be retained by direct identity.
            }
        }
        const value = current === ctor ? moduleValue(name) : constant(ctor);
        constructors.set(name, value);
        return value;
    }
    function equalsDefault (definition: any, value: any): boolean {
        let resolved = definition;
        if (typeof definition === 'function') {
            try { resolved = definition(); } catch { return false; }
        }
        if (resolved === value) return true;
        if (!isObject(resolved) || !isObject(value)) return false;
        const ctor = resolved.constructor;
        if (ctor !== value.constructor) return false;
        if (resolved instanceof legacyCC.ValueType) return !!resolved.equals(value);
        if (Array.isArray(resolved)) return resolved.length === 0 && value.length === 0;
        return ctor === Object && !anyEnumerable(resolved) && !anyEnumerable(value);
    }
    function expression (value: any): CachedValue {
        if (typeof value === 'function') return constructorValue(value);
        if (!isObject(value)) {
            if (typeof value === 'symbol') throw new TypeError('Cannot convert a Symbol value to a string');
            if (typeof value === 'bigint') return constant(Number(value));
            return constant(value === 0 ? 0 : value);
        }
        const previous = identities.get(value);
        if (previous !== undefined) return reference(previous);
        const kind = ArrayBuffer.isView(value) ? PrefabObjectKind.TypedArray
            : Array.isArray(value) ? PrefabObjectKind.Array : PrefabObjectKind.Construct;
        return capture(value, kind);
    }
    function capture (value: any, kind: PrefabObjectKind, root = false): CachedValue {
        if (kind === PrefabObjectKind.Construct && !root) {
            if (value instanceof legacyCC.ValueType) kind = PrefabObjectKind.ValueType;
            else if (value instanceof Asset) return constant(value);
            else if (value._objFlags & CCObjectFlags.Destroyed) return constant(null);
        }
        const ctor = kind === PrefabObjectKind.Array ? undefined : value.constructor;
        if (!root && kind === PrefabObjectKind.Construct) {
            if (classValues(ctor)) {
                if (template && (value instanceof Node || value instanceof Component)) {
                    const owner = value instanceof Component ? value.node : value;
                    if (!owner || !owner.isChildOf(template)) return constant(value);
                }
            } else if (ctor === Object) kind = PrefabObjectKind.Object;
            else if (!ctor) kind = PrefabObjectKind.NullPrototype;
            else return constant(value);
        }
        const args: unknown[] = [];
        let constructor = constant(undefined);
        let empty = false;
        const array = kind === PrefabObjectKind.Array || kind === PrefabObjectKind.TypedArray;
        if (array) {
            constructor = moduleValue(kind === PrefabObjectKind.Array ? 'Array' : ctor.name);
            empty = value.length === 0;
            if (!empty) args.push(value.length);
        } else if (kind === PrefabObjectKind.ValueType) {
            constructor = moduleValue(js.getClassName(value));
            const props = ctor.__props__;
            for (let i = 0; i < props.length; ++i) args.push(value[props[i]]);
        } else if (kind === PrefabObjectKind.Construct) {
            constructor = constructorValue(ctor);
        }
        const index = objects.length;
        const fields: CachedField[] = [];
        objects.push([kind, constructor, args, fields]);
        if (!empty && kind !== PrefabObjectKind.ValueType) identities.set(value, index);
        function field (name: PropertyKey, data: any): void {
            if (name === '_objFlags' && value instanceof legacyCC.Object) data &= CCObjectFlags.PersistentMask;
            fields.push([0, name, expression(data)]);
        }
        if (kind === PrefabObjectKind.ValueType || empty) return reference(index);
        if (array) {
            for (let i = 0; i < value.length; ++i) {
                const item = value[i];
                if (kind !== PrefabObjectKind.TypedArray || item !== 0) field(i, item);
            }
        } else if (classValues(value.constructor)) {
            const type = value.constructor;
            const props = type.__values__;
            const attrs = legacyCC.Class.Attr.getClassAttrs(type);
            for (let i = 0; i < props.length; ++i) {
                const name = props[i];
                const item = value[name];
                const definition = attrs[`${name}$_$default`];
                if (equalsDefault(definition, item)) continue;
                if (isObject(item) && item instanceof legacyCC.ValueType) {
                    const resolved = typeof definition === 'function' ? definition() : definition;
                    if (resolved && resolved.constructor === item.constructor) {
                        const names = resolved.constructor.__props__ || Object.keys(resolved);
                        const patch: CachedAssignment[] = [];
                        for (let k = 0; k < names.length; ++k) {
                            const key = names[k];
                            const member = item[key];
                            if (resolved[key] !== member) patch.push([key, expression(member)]);
                        }
                        if (patch.length) fields.push([1, name, patch]);
                        continue;
                    }
                }
                field(name, item);
            }
        } else {
            for (const name in value) {
                if (Object.prototype.hasOwnProperty.call(value, name) && (!name.startsWith('__') || name === '__type__')) {
                    field(name, value[name]);
                }
            }
        }
        return reference(index);
    }
    if (!isObject(source)) throw new TypeError('Cannot compile non-object Prefab data');
    capture(source, PrefabObjectKind.Construct, true);
    return objects;
}

function createPrefabFactory (plan: CachedObject[]): (redirect?: Node) => any {
    return (redirect?: Node): any => withPrefabAssembly(() => {
        const objects: any[] = new Array(plan.length);
        const constructed = new Set<number>();
        type Frame = { object: number; field: number; member: number; owner: any; assignments?: CachedAssignment[] };
        const frames: Frame[] = [];

        function valueOf ([kind, value]: CachedValue): any {
            if (kind === PrefabValueKind.Reference) return objects[value];
            if (kind === PrefabValueKind.Module) {
                return (value as string).split('.').reduce((owner, name) => owner[name], globalThis as any);
            }
            return value;
        }

        function create (index: number): void {
            const [kind, constructor, args] = plan[index];
            const reused = index === 0 && redirect;
            let object: any;
            if (reused) object = redirect;
            else if (kind === PrefabObjectKind.Object) object = {};
            else if (kind === PrefabObjectKind.NullPrototype) object = Object.create(null);
            else if (kind === PrefabObjectKind.Array && !args.length) object = [];
            else object = Reflect.construct(valueOf(constructor), args);
            if (!reused && (object instanceof Node || object instanceof Component)) {
                recordPrefabUndo(() => {
                    if (legacyCC.isValid(object)) object._destroyImmediate();
                });
            }
            objects[index] = object;
            constructed.add(index);
            frames.push({ object: index, field: 0, member: 0, owner: object });
        }

        create(0);
        while (frames.length) {
            const frame = frames[frames.length - 1];
            const fields = plan[frame.object][3];
            if (frame.field === fields.length) {
                frames.pop();
                continue;
            }
            if (!frame.assignments) {
                const field = fields[frame.field];
                const object = objects[frame.object];
                frame.owner = field[0] === 0 ? object : object[field[1]];
                frame.assignments = field[0] === 0 ? [[field[1], field[2]]] : field[2];
            }
            const [key, expression] = frame.assignments[frame.member];
            if (expression[0] === PrefabValueKind.Reference && !constructed.has(expression[1])) {
                create(expression[1]);
                continue;
            }
            const owner = frame.owner;
            Reflect.set(owner == null ? owner : Object(owner), key, valueOf(expression));
            if (++frame.member === frame.assignments.length) {
                ++frame.field;
                frame.member = 0;
                frame.assignments = undefined;
            }
        }
        return objects[0];
    });
}

Object.defineProperties(Prefab.prototype, {
    compileCreateFunction: {
        value (this: PrefabAssemblyState): void {
            if (SUPPORT_JIT && legacyCC.isValid(this)) {
                withPrefabAssembly(() => {
                    const source = this.data;
                    assemblePrefabGraph(source);
                    this._createFunction = createPrefabFactory(capturePrefabPlan(source));
                });
            }
        },
    },
    _doInstantiate: {
        value (this: PrefabAssemblyState, rootToRedirect?: Node): Node {
            if (!this.data._prefab) {
                warnID(3700);
            }
            if (!this._createFunction) {
                this.compileCreateFunction();
            }
            return withPrefabAssembly(() => {
                const root = this._createFunction!(rootToRedirect);
                // The caller expands nested instances and applies overrides to a redirected root.
                if (!rootToRedirect && root instanceof Node) {
                    recordPrefabUndo(() => root._destroyImmediate());
                    assemblePrefabGraph(root);
                }
                return root;
            });
        },
    },
});

Prefab.prototype.onLoaded = function onLoaded (): void {
    withPrefabAssembly(() => {
        const root = this.data;
        utils.expandNestedPrefabInstanceNode(root);
        utils.applyTargetOverrides(root);
        assemblePrefabGraph(root);
        updateChildrenForDeserialize(root);
        root.walk((node: Node) => { void node.components; });
    });
};
