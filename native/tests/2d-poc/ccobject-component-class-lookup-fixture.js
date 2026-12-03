ccObjectLifecycleCaseNames = () => ['component-class-lookup'];

runCCObjectLifecycleCase = function (cc, name) {
    class Parent extends cc.Component {}
    class Leaf extends Parent {}
    cc._decorator.ccclass('R3LookupParent')(Parent);
    cc._decorator.ccclass('R3LookupLeaf')(Leaf);
    const node = new cc.Node(name);
    node.active = false;
    const alias = 'R3Lookup\0\uD800';
    const wide = 1n << 200n;
    const token = Symbol('class parent');
    const getParent = Object.getPrototypeOf;
    const object = Object;
    const typeError = TypeError;
    const invalid = {};
    invalid.prototype = invalid;
    const constructor = Object.getOwnPropertyDescriptor(BigInt.prototype, 'constructor');
    const states = {}, trace = [];
    function errorKind (type) {
        try { node.addComponent(type); } catch (error) { return [error.name, error.message]; }
    }
    try {
        cc.js.setClassAlias(Leaf, alias);
        states.registered = cc.js.getClassByName(alias) === Leaf;
        const instance = node.addComponent(alias);
        states.named = instance instanceof Leaf && instance.node === node;
        states.prefix = errorKind('R3Lookup');
        cc.js.setClassAlias(invalid, 'R3InvalidLookup');
        states.invalid = errorKind('R3InvalidLookup');
        states.missing = errorKind('R3EmptyLookup');
        let fail = true, clearObject = false, replaceMethod = false;
        Object.defineProperty(BigInt.prototype, 'constructor', { configurable: true, get () {
            'use strict';
            trace.push(this === wide ? 'raw' : 'changed');
            if (fail) throw token;
            if (clearObject) globalThis.Object = null;
            if (replaceMethod) {
                object.getPrototypeOf = 0;
                globalThis.TypeError = function () { return token; };
            }
            return Parent;
        } });
        Object.getPrototypeOf = function (value) {
            if (value === Leaf.prototype) {
                trace.push(['parent', this === Object, arguments.length]);
                return wide;
            }
            return Reflect.apply(getParent, this, arguments);
        };
        try { node.addComponent(Leaf); } catch (error) { states.error = error === token; }
        states.afterFailure = node.getComponents(Leaf).length;
        fail = false;
        const last = node.addComponent(Leaf);
        states.retry = last !== instance && last.node === node && node.getComponents(Parent).includes(last);
        clearObject = true;
        try { node.addComponent(Leaf); } catch (error) { states.nullNamespace = [error.name, error.message]; }
        globalThis.Object = object;
        clearObject = false;
        replaceMethod = true;
        try { node.addComponent(Leaf); } catch (error) { states.invalidMethod = [error instanceof typeError, error.message]; }
    } finally {
        globalThis.Object = object;
        globalThis.TypeError = typeError;
        Object.getPrototypeOf = getParent;
        Object.defineProperty(BigInt.prototype, 'constructor', constructor);
        cc.js.unregisterClass(Leaf, Parent, invalid);
    }
    return { case: name, status: 'observed', states, trace };
};
