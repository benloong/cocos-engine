// Save generated entry points before adapting a native base prototype. Derived
// bindings must call those entry points, rather than recurse into API thin shells.
const preserved = new WeakMap<object, PropertyDescriptorMap>();

export function nativeBindingDescriptors (binding: any): PropertyDescriptorMap {
    const descriptors: PropertyDescriptorMap = Object.create(null);
    for (let base = binding.prototype; base && base !== Object.prototype; base = Object.getPrototypeOf(base)) {
        const saved = preserved.get(base);
        const own = saved || Object.getOwnPropertyDescriptors(base);
        for (const name of Object.keys(own)) {
            if (!(name in descriptors)) descriptors[name] = own[name];
        }
        if (saved) break;
    }
    return descriptors;
}

export function preserveNativeBinding (binding: any): void {
    if (!preserved.has(binding.prototype)) preserved.set(binding.prototype, nativeBindingDescriptors(binding));
}
