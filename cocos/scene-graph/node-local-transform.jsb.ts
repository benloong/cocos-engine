/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
// Native updates the local cache without entering the VM. Keep ordinary
// Vec3/Quat instances so serialization and the public readonly views retain
// their existing types and identities. The buffer owns its native storage.
export function installNodeTransformViews (node: any): void {
    const values = new Float64Array(node._getLocalTransformBuffer());
    const fields: [string, string[], number][] = [
        ['_lpos', ['x', 'y', 'z'], 0],
        ['_lrot', ['x', 'y', 'z', 'w'], 3],
        ['_lscale', ['x', 'y', 'z'], 7],
    ];
    for (const [field, coordinates, offset] of fields) {
        const view = node[field];
        coordinates.forEach((coordinate, index) => {
            Object.defineProperty(view, coordinate, {
                enumerable: true, configurable: true,
                get: () => values[offset + index],
                set: (value: number) => { values[offset + index] = value; },
            });
        });
        Object.defineProperty(node, field, {
            enumerable: true, configurable: true,
            get: () => view,
            set: (value) => {
                if (value) for (const coordinate of coordinates) view[coordinate] = value[coordinate];
            },
        });
    }
}
