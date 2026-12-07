import { legacyCC } from '../core/global-exports';
import { getClassById } from '../core/utils/js-typed';
import { isUnsupportedNativeComponent } from '../core/utils/component-class.jsb';
import { CCON } from './ccon';
import { Details, deserialize as deserializeObjects, isCompiledJson } from './deserialize';

type ClassFinder = deserializeObjects.ClassFinder;
declare const jsb: any;

// The compiled and packed formats share the class table at index 3.
const sharedClasses = 3;
const graphClasses = new Set(['cc.Node', 'cc.Scene', 'cc.SceneAsset', 'cc.Prefab']);

function isGraph (data: any): boolean {
    if (isCompiledJson(data)) {
        return data[sharedClasses].some((layout) => graphClasses.has(Array.isArray(layout) ? layout[0] : layout));
    }
    const root = Array.isArray(data) ? data[0] : data;
    return graphClasses.has(root?.__type__);
}

function unsupportedType (id: string): never {
    throw new TypeError('Cannot deserialize an unsupported component or class on this native runtime: ' + id);
}

function guardClassFinder (find: ClassFinder, rejectMissing: boolean): ClassFinder {
    const guard: ClassFinder = (id, data, owner, prop) => {
        const ctor = find(id, data, owner, prop);
        if (ctor ? isUnsupportedNativeComponent(ctor) : rejectMissing) {
            unsupportedType(id);
        }
        return ctor;
    };
    guard.onDereferenced = find.onDereferenced;
    return guard;
}

function checkDynamicGraph (data: unknown): void {
    const pending = [data];
    const seen = new Set<object>();
    while (pending.length) {
        const value = pending.pop();
        if (!value || typeof value !== 'object' || seen.has(value)) continue;
        seen.add(value);
        const id = (value as { __type__?: string }).__type__;
        if (typeof id === 'string' && id !== 'TypedArray' && id !== 'TypedArrayRef') {
            const ctor = getClassById(id);
            if (!ctor || isUnsupportedNativeComponent(ctor)) unsupportedType(id);
        }
        for (const child of Object.values(value)) pending.push(child);
    }
}

export function prepareNativeSerializedGraph (input: unknown): void {
    const document = input instanceof CCON ? input.document : input;
    if (!isGraph(document)) return;
    if (isCompiledJson(document)) {
        for (const layout of (document as any[])[sharedClasses]) {
            const id = Array.isArray(layout) ? layout[0] : layout;
            if (typeof id === 'string') {
                const ctor = getClassById(id);
                if (!ctor || isUnsupportedNativeComponent(ctor)) unsupportedType(id);
            }
        }
    } else {
        checkDynamicGraph(document);
    }
}

export const deserialize: typeof deserializeObjects = Object.assign((
    data: Parameters<typeof deserializeObjects>[0], details?: Details, options?: Parameters<typeof deserializeObjects>[2],
) => {
    if (typeof jsb.Node._createScriptComponent !== 'function') return deserializeObjects(data, details, options);
    const input = typeof data === 'string' ? JSON.parse(data) : data;
    const document = input instanceof CCON ? input.document : input;
    const graph = isGraph(document);
    const find = options?.classFinder;
    if (!find || find === legacyCC._MissingScript?.safeFindClass) prepareNativeSerializedGraph(input);
    const classFinder = guardClassFinder(find ?? getClassById, graph);
    const borrowed = details ?? Details.pool.get();
    try {
        const restore = () => deserializeObjects(input, borrowed, { ...options, classFinder });
        return legacyCC.Node._withComponentRestore(restore);
    } finally {
        if (!details && borrowed) Details.pool.put(borrowed);
    }
}, deserializeObjects);
