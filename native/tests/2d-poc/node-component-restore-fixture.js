function observeNodeComponentRestore() {
    const setup = jsb.Node._installNativeShell;
    globalThis.__nodeRestoreClasses = null;
    if (setup?.length !== 5) return;
    const wrapped = function (...args) {
        const result = Reflect.apply(setup, this, args);
        if (args[1]?.componentClasses) globalThis.__nodeRestoreClasses = result || args[1].componentClasses;
        return result;
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Node._installNativeShell = wrapped;
}
function installNodeComponentRestoreFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Node component restore'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_RESTORE_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [], trace = [], nodes = [], spare = [];
        const marker = jsb.fileUtils.getWritablePath() + 'node-restore-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause(); const game = cc.cclegacy.game;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const node = name => { const value = new cc.Node(name); value.active = false; nodes.push(value); return value; };
        const component = Type => { const value = new Type(); spare.push(value); return value; };
        const scope = cc.Node._withComponentRestore;
        check(typeof scope === 'function', 'native component API required');
        const host = node('restore'), a = host.addComponent(cc.UITransform), b = component(cc.UIOpacity);
        check(call('snapshot', () => host._components === host._components), 'snapshot cache identity');
        call('stage', () => { host._components = [a, b]; });
        game._isCloning = true;
        const staged = call('staged-view', () => host._components);
        check(staged[0] === a && staged[1] === b && b.node === null, 'cloning observes staged list');
        game._isCloning = false;
        const mounted = call('commit', () => host._components);
        check(mounted[1] === b && b.node === host, 'mount restored component');
        results.push({ order: mounted.map(value => value.constructor.name), stable: mounted === host._components });
        call('reorder', () => { host._components = [b, a]; return host._components; });
        check(host._components[0] === b && a.node === host && b.node === host, 'reorder mounted receivers');
        call('remove', () => { host._components = [a]; return host._components; });
        check(b.node === null && a.node === host, 'removed owner');
        const duplicate = attempt('duplicate', () => { host._components = [a, a]; return host._components; });
        check(duplicate.error?.message === 'Invalid restored components on restore' && host._components[0] === a, 'duplicate reject/recover');
        const foreign = node('foreign'), foreignComponent = foreign.addComponent(cc.UIOpacity);
        const foreignError = attempt('foreign-owner', () => { host._components = [foreignComponent]; return host._components; });
        check(foreignError.error?.message === duplicate.error.message && foreignComponent.node === foreign && a.node === host, 'foreign owner rejection');
        const invalid = attempt('invalid-type', () => { host._components = [1]; return host._components; });
        check(invalid.error?.message === duplicate.error.message, 'invalid component rejection');
        results.push({ duplicate: duplicate.error.message, foreign: foreignError.error.message, invalid: invalid.error.message });
        const sentinel = Symbol('restore failure');
        const originalError = globalThis.Error;
        const diagnostic = {};
        const errorConstructor = new Proxy(originalError, {
            construct(_target, args, newTarget) {
                trace.push(['construct', args[0], args.length, newTarget === errorConstructor]);
                return diagnostic;
            },
        });
        const ownName = Object.getOwnPropertyDescriptor(host, 'name');
        const originalMount = host._mountComponent;
        Object.defineProperty(host, 'name', { configurable: true, get() {
            trace.push('name');
            return { [Symbol.toPrimitive](hint) { trace.push(hint); return 'raw\0name'; } };
        } });
        try {
            globalThis.Error = errorConstructor;
            const invalidDiagnostic = attempt('invalid-diagnostic-construction', () => { host._components = [a, a]; return host._components; });
            check(invalidDiagnostic.error === diagnostic && host._components[0] === a, 'invalid diagnostic clears staged state');
            host._mountComponent = function (value, hooks) { return value === b ? false : originalMount.call(this, value, hooks); };
            const mountDiagnostic = attempt('mount-diagnostic-construction', () => { host._components = [b]; return host._components; });
            check(mountDiagnostic.error === diagnostic && a.node === host && b.node === null, 'mount diagnostic rolls back');
            Object.defineProperty(host, 'name', { configurable: true, get() { trace.push('throw name'); throw sentinel; } });
            const nameError = attempt('restore-diagnostic-name-error', () => { host._components = [a, a]; return host._components; });
            check(nameError.error === sentinel && host._components[0] === a, 'name error precedes diagnostic construction');
        } finally {
            globalThis.Error = originalError;
            delete host._mountComponent;
            if (ownName) Object.defineProperty(host, 'name', ownName);
            else delete host.name;
        }
        equal(trace, ['name', 'default', ['construct', 'Invalid restored components on raw\0name', 1, true],
            'name', 'default', ['construct', 'Cannot mount component on raw\0name', 1, true], 'throw name'], 'restore diagnostic order');
        results.push({ diagnostic: trace.splice(0) });
        const list = [a]; Object.defineProperty(list, 'some', { configurable: true, get() { trace.push('some'); throw sentinel; } });
        const someError = attempt('some-error', () => { host._components = list; return host._components; });
        check(someError.error === sentinel, 'raw some error');
        host._components = [a]; call('recover-validation', () => host._components);
        results.push({ trace: trace.splice(0), pendingCleared: host._components[0] === a });
        class Script extends cc.Component {}
        const script = component(Script);
        Object.defineProperty(script, 'onLoad', { configurable: true, get() { trace.push('onLoad'); throw sentinel; } });
        const mountError = attempt('mount-hook-error', () => { host._components = [b, script]; return host._components; });
        check(mountError.error === sentinel && host._components.length === 1 && host._components[0] === a && b.node === null, 'mount rollback');
        results.push({ trace: trace.splice(0), previousOwner: a.node === host, newOwner: b.node === null });
        delete script.onLoad;
        const nativeMount = host._mountComponent;
        host._mountComponent = function (value, hooks) { trace.push([value === b ? 'new' : 'old', hooks]); return value === b ? false : nativeMount.call(this, value, hooks); };
        const falseError = attempt('mount-false', () => { host._components = [b]; return host._components; });
        delete host._mountComponent;
        check(falseError.error?.message === 'Cannot mount component on restore' && a.node === host, 'false mount rollback');
        results.push({ message: falseError.error.message, trace: trace.splice(0) });
        const replacement = Symbol('rollback failure');
        Object.defineProperty(script, 'onLoad', { configurable: true, get() { throw sentinel; } });
        host._mountComponent = function (value, hooks) { if (hooks === -1) throw replacement; return nativeMount.call(this, value, hooks); };
        const rollbackError = attempt('rollback-error-replaces-original', () => { host._components = [script]; return host._components; });
        delete host._mountComponent; delete script.onLoad;
        check(rollbackError.error === replacement && a.node === null, 'rollback error precedence');
        nativeMount.call(host, a, -1);
        results.push({ replacementIdentity: true, restored: a.node === host });
        const hooks = ['__preload', 'onLoad', 'onEnable', 'start', 'update', 'lateUpdate', 'onDisable', 'onDestroy'];
        for (const name of hooks) Object.defineProperty(script, name, { configurable: true, get() { trace.push(name); return function () {}; } });
        call('script-hooks', () => scope(() => { host._components = [a, script]; check(host._components[1] === script, 'scope staged identity'); }));
        check(script.node === host, 'script mounted'); results.push({ trace: trace.splice(0), mounted: true });
        for (const name of hooks) delete script[name];
        const before = host._components.slice();
        const callbackError = attempt('scope-callback-error', () => scope(() => { host._components = [b]; game._isCloning = true; throw sentinel; }));
        check(callbackError.error === sentinel && game._isCloning === false && host._components.every((value, index) => value === before[index]), 'scope callback rollback/finally');
        const other = node('second'), c = other.addComponent(cc.UITransform), d = component(cc.UIOpacity);
        const scopeError = attempt('scope-commit-error', () => scope(() => { host._components = [a, b]; other._components = [c, c]; }));
        check(scopeError.error?.message === 'Invalid restored components on second' && host._components.every((value, index) => value === before[index]) && c.node === other && b.node === null, 'multi-node rollback');
        call('nested-scopes', () => scope(() => {
            host._components = [a, b];
            scope(() => { other._components = [c, d]; });
            check(d.node === other && b.node === null, 'nested commit independently');
        }));
        check(b.node === host && d.node === other, 'outer scope committed');
        results.push({ callbackIdentity: callbackError.error === sentinel, commitError: scopeError.error.message, cloning: game._isCloning, nested: true });

        const wide = (1n << 200n) + 11n;
        function replaceWithPreviousLength(name, length, comparedIndex) {
            const target = node(name), replacement = component(cc.UIOpacity);
            target._readComponents = function () {
                delete this._readComponents;
                return {
                    get length() { trace.push('length'); return length; },
                    get 0() { trace.push('index'); return null; },
                    slice(index) { check(index === 0, 'replacement prefix'); trace.push('slice'); return []; },
                };
            };
            const outcome = attempt(name, () => { target._components = [replacement]; return target._components; });
            if (comparedIndex === undefined) {
                check(outcome.error?.message === 'Pointer method is not callable' && replacement.node === null, 'noncallable length conversion');
                results.push({ name, error: outcome.error.message, trace: trace.splice(0) });
                return;
            }
            check(outcome.value?.[0] === replacement && replacement.node === target && trace.includes('index') === comparedIndex,
                'numeric comparison preserves the index boundary and mounting');
            results.push({ name, trace: trace.splice(0) });
        }
        replaceWithPreviousLength('replacement-wide-positive-length', wide, true);
        replaceWithPreviousLength('replacement-wide-negative-length', -wide, false);
        const numericLength = { get [Symbol.toPrimitive]() {
            trace.push('get-primitive');
            return function (hint) { check(this === numericLength && hint === 'number', 'length conversion uses number hint'); trace.push(hint); return wide; };
        } };
        replaceWithPreviousLength('replacement-object-length', numericLength, true);
        check(results.at(-1).trace.join() === 'length,get-primitive,number,index,slice', 'length conversion and list access order');
        replaceWithPreviousLength('replacement-noncallable-length', { [Symbol.toPrimitive]: 1 });

        const primitiveHost = node('primitive restore');
        const primitiveList = [wide];
        primitiveList.some = () => false;
        const loadDescriptor = Object.getOwnPropertyDescriptor(BigInt.prototype, 'onLoad');
        Object.defineProperty(BigInt.prototype, 'onLoad', { configurable: true, get() {
            'use strict';
            check(this === wide, 'primitive hook lookup uses the raw receiver');
            trace.push('load');
            return function () {};
        } });
        primitiveHost._mountComponent = function (value, hooks) {
            check(this === primitiveHost && value === wide && hooks !== 0 && arguments.length === 2, 'mount receives the original primitive and hook mask');
            trace.push('mount');
            throw sentinel;
        };
        try {
            const failure = attempt('replacement-raw-mount', () => { primitiveHost._components = primitiveList; return primitiveHost._components; });
            check(failure.error === sentinel && primitiveHost._components.length === 0 && trace.join() === 'load,mount',
                'raw mounting preserves the user failure and restores ownership');
            results.push({ primitiveMount: trace.splice(0) });
        } finally {
            if (loadDescriptor) Object.defineProperty(BigInt.prototype, 'onLoad', loadDescriptor);
            else Reflect.deleteProperty(BigInt.prototype, 'onLoad');
            delete primitiveHost._mountComponent;
        }
        const property = Symbol('previous component index');
        const oldList = host._components.slice();
        const currentList = oldList.slice();
        oldList[property] = wide;
        currentList.every = function (compare) {
            check(this === currentList && compare.length === 2 && compare.name === '', 'scope comparator shape');
            check(compare(wide, property) && !compare(wide + (1n << 128n), property), 'scope comparator retains raw values and keys');
            trace.push('every');
            return true;
        };
        let snapshots = 0;
        host._readComponents = () => ++snapshots === 1 ? oldList : currentList;
        let rawScopeError;
        try {
            rawScopeError = attempt('scope-rollback-comparator', () => scope(() => { host._components = [a]; throw sentinel; }));
        } finally {
            delete host._readComponents;
        }
        check(rawScopeError.error === sentinel && snapshots === 2 && host._components[1] === b && trace.join() === 'every', 'same list skips remount and rethrows');
        results.push({ comparator: trace.splice(0), snapshots });

        const originalCloning = game._isCloning;
        try {
            game._isCloning = wide;
            check(call('scope-wide-return', () => scope(() => { game._isCloning = false; return wide; })) === wide && game._isCloning === wide,
                'scope retains the raw return and original cloning state');
        } finally {
            game._isCloning = originalCloning;
        }
        const cloningDescriptor = Object.getOwnPropertyDescriptor(game, '_isCloning');
        const cloningWriteError = Symbol('cloning write failure');
        try {
            Object.defineProperty(game, '_isCloning', { configurable: true, get() { return wide; }, set(value) {
                check(this === game && value === wide, 'cloning write retains its receiver and original value');
                trace.push('write');
                throw cloningWriteError;
            } });
            const failure = attempt('scope-cloning-write-error', () => scope(() => { throw sentinel; }));
            check(failure.error === cloningWriteError && trace.join() === 'write', 'cloning write error replaces the callback failure');
            results.push({ cloningWrite: trace.splice(0) });
            Object.defineProperty(game, '_isCloning', { configurable: true, writable: false, value: originalCloning });
            const readonly = attempt('scope-cloning-readonly', () => scope(() => true));
            check(readonly.error instanceof TypeError, 'readonly cloning state prevents returning a scope result');
            results.push({ cloningReadonly: readonly.error.message });
        } finally {
            if (cloningDescriptor) Object.defineProperty(game, '_isCloning', cloningDescriptor);
            else Reflect.deleteProperty(game, '_isCloning');
        }

        const scopeDescriptor = Object.getOwnPropertyDescriptor(cc.Node, '_withComponentRestore');
        results.push({ scopeSurface: [scopeDescriptor.enumerable, scopeDescriptor.configurable, scopeDescriptor.writable,
            scope.name, scope.length, Reflect.ownKeys(scope).map(String), Function.prototype.toString.call(scope)] });
        const scopeValue = {};
        check(call('scope-borrowed-entry', () => Reflect.apply(scope.prototype.constructor, wide, [function () {
            'use strict';
            check(this === undefined, 'restore callback receives undefined');
            return sentinel;
        }])) === sentinel, 'borrowed scope entry returns the original symbol');
        function ScopeTarget() {}
        const scopePrototype = {};
        const scopeNewTarget = new Proxy(ScopeTarget, { get(target, key, receiver) {
            if (key === 'prototype') { trace.push('prototype'); return scopePrototype; }
            return Reflect.get(target, key, receiver);
        } });
        check(call('scope-construct-object', () => Reflect.construct(scope, [() => { trace.push('callback'); return scopeValue; }], scopeNewTarget)) === scopeValue &&
            trace.join() === 'prototype,callback', 'constructor uses the callback object return and resolves newTarget first');
        trace.length = 0;
        const scopeInstance = call('scope-construct-primitive', () => Reflect.construct(scope, [() => { trace.push('callback'); return wide; }], scopeNewTarget));
        check(Object.getPrototypeOf(scopeInstance) === scopePrototype && trace.join() === 'prototype,callback',
            'constructor keeps the instance when the callback returns a primitive');
        trace.length = 0;
        const missingCallback = attempt('scope-missing-callback', () => scope());
        check(missingCallback.error instanceof TypeError && game._isCloning === originalCloning, 'missing callback and cloning state');
        const OriginalMap = globalThis.Map;
        try {
            globalThis.Map = class extends OriginalMap {
                constructor() { super(); trace.push('map'); }
                [Symbol.iterator]() { trace.push('rollback'); return super[Symbol.iterator](); }
            };
            const invalidCallback = attempt('scope-primitive-callback', () => scope(wide));
            check(invalidCallback.error instanceof TypeError && invalidCallback.error.message === missingCallback.error.message &&
                trace.join() === 'map,rollback' && game._isCloning === originalCloning, 'primitive callback still enters scope and rolls back');
        } finally {
            globalThis.Map = OriginalMap;
        }
        results.push({ scopeInvalidCallback: missingCallback.error.message, sequence: trace.splice(0) });

        const shellState = host._shellState;
        const cached = [];
        Object.defineProperty(cached, 'version', { get () { trace.push('version'); return property; } });
        const fresh = [];
        let snapshot = cached;
        host._shellState = function (slot, value) {
            if (slot !== 1) return Reflect.apply(shellState, this, arguments);
            check(this === host, 'snapshot cache receiver');
            trace.push(arguments.length === 1 ? 'cache-read' : 'cache-write');
            if (arguments.length === 1) return snapshot;
            check(value === fresh, 'the exact fresh list is cached');
            snapshot = value;
        };
        host._readComponents = function (version) {
            check(this === host && arguments.length === 1 && version === property, 'read receives the raw snapshot version');
            trace.push('read');
            return 0n;
        };
        try {
            check(call('snapshot-raw-version', () => host._components) === cached && trace.join() === 'cache-read,version,read', 'falsy fresh result reuses the cached snapshot');
            results.push({ cachedSnapshot: trace.splice(0) });
            fresh.filter = function (predicate) {
                check(this === fresh && predicate.name === '' && predicate.length === 1, 'snapshot filter receiver and shape');
                const renderRoot = { constructor: cc.RenderRoot2D, _native: { isCanvasDependency () { return wide; } } };
                check(!predicate(renderRoot) && predicate(a), 'filter excludes only the Canvas-dependent root');
                trace.push('filter');
                return wide;
            };
            host._readComponents = () => fresh;
            game._isCloning = true;
            check(call('snapshot-raw-filter-result', () => host._components) === wide &&
                trace.join() === 'cache-read,version,cache-write,filter', 'cache is published before filtering and result remains raw');
            results.push({ filteredSnapshot: trace.splice(0) });
        } finally {
            delete host._shellState;
            delete host._readComponents;
            game._isCloning = originalCloning;
        }

        const existingSnapshot = host._components;
        const generatedRead = host._readComponents;
        Object.defineProperty(host, '_shellState', { configurable: true, get () { trace.push('shell'); return shellState; } });
        Object.defineProperty(host, '_readComponents', { configurable: true, get () { trace.push('read'); return generatedRead; } });
        try {
            check(call('snapshot-native-method-getters', () => host._components) === existingSnapshot && trace.join() === 'shell,shell,shell,read',
                'native methods still observe each property lookup and reuse the same snapshot');
            results.push({ nativeSnapshotGetters: trace.splice(0) });
        } finally {
            delete host._shellState;
            delete host._readComponents;
        }

        const delayedHost = node('delayed stage');
        const delayedComponent = component(cc.UIOpacity);
        let stateReads = 0, stateClears = 0;
        delayedHost._shellState = function (slot, value) {
            if (slot !== 0) return Reflect.apply(shellState, this, arguments);
            if (arguments.length === 1) return ++stateReads === 2 ? [delayedComponent] : undefined;
            check(value === undefined, 'commit consumes the second probe');
            ++stateClears;
        };
        check(call('snapshot-second-stage-probe', () => delayedHost._components)[0] === delayedComponent &&
            delayedComponent.node === delayedHost && stateReads === 2 && stateClears === 1,
            'a replacement supplied only by the commit probe is applied once');
        stateReads = 0;
        delayedHost._shellState = function (slot) {
            if (slot !== 0) return Reflect.apply(shellState, this, arguments);
            if (++stateReads === 2) throw sentinel;
        };
        check(attempt('snapshot-second-stage-error', () => delayedHost._components).error === sentinel && stateReads === 2 && delayedComponent.node === delayedHost,
            'a failing commit probe preserves the raw error and the attached component');
        delete delayedHost._shellState;

        const stagedHost = node('raw staging');
        let rawStaged;
        stagedHost._shellState = function (slot, value) {
            if (slot !== 0) return Reflect.apply(shellState, this, arguments);
            if (arguments.length === 1) return rawStaged;
            rawStaged = value;
        };
        const stagedFailure = attempt('scope-raw-staged-value', () => scope(() => {
            stagedHost._components = wide;
            check(stagedHost._components === wide, 'registered staging preserves the raw value');
            throw sentinel;
        }));
        check(stagedFailure.error === sentinel && rawStaged === undefined, 'rollback clears raw staging and retains the exception');
        const writable = call('writable-view', () => host.getWritableComponents());
        const writableDescriptor = Object.getOwnPropertyDescriptor(cc.Node.prototype, 'getWritableComponents');
        const readWritable = writableDescriptor.value;
        results.push({ writableGetter: [writableDescriptor.enumerable, writableDescriptor.configurable, writableDescriptor.writable,
            readWritable.name, readWritable.length, Reflect.ownKeys(readWritable).map(String), Function.prototype.toString.call(readWritable)] });
        check(call('writable-borrowed-view', () => Reflect.apply(readWritable, { _shellState(slot) {
            check(slot === 0, 'borrowed writable view probes the staged slot');
            return wide;
        } }, [])) === wide, 'borrowed writable view retains the raw staged value');
        check(attempt('writable-view-raw-error', () => Reflect.apply(readWritable, { _shellState() { throw sentinel; } }, [])).error === sentinel,
            'writable view propagates the original staged getter exception');
        const previousNumberState = Object.getOwnPropertyDescriptor(Number.prototype, '_shellState');
        Object.defineProperty(Number.prototype, '_shellState', { configurable: true, value(slot) {
            'use strict';
            check(this === 42 && slot === 0, 'borrowed writable view uses the primitive receiver');
            return sentinel;
        } });
        try {
            check(call('writable-primitive-view', () => Reflect.apply(readWritable, 42, [])) === sentinel, 'primitive receiver returns the raw staged symbol');
        } finally {
            if (previousNumberState) Object.defineProperty(Number.prototype, '_shellState', previousNumberState);
            else Reflect.deleteProperty(Number.prototype, '_shellState');
        }
        const nullReceiver = attempt('writable-null-receiver', () => Reflect.apply(readWritable, null, []));
        check(nullReceiver.error instanceof TypeError, 'null receiver still fails ToObject');
        results.push({ writableNullReceiver: nullReceiver.error.message });
        function ViewTarget() {}
        const constructed = {};
        ViewTarget.prototype._shellState = function (slot) {
            check(slot === 0 && Object.getPrototypeOf(this) === ViewTarget.prototype, 'writable view uses the supplied newTarget');
            return constructed;
        };
        check(call('writable-construct-view', () => Reflect.construct(readWritable, [], ViewTarget)) === constructed,
            'constructible writable view returns the staged object');
        let targetReads = 0;
        const primitiveTarget = new Proxy(ViewTarget, { get(target, key, receiver) {
            if (key === 'prototype') { ++targetReads; return primitivePrototype; }
            return Reflect.get(target, key, receiver);
        } });
        const primitivePrototype = { _shellState() { return wide; } };
        const primitiveResult = call('writable-construct-primitive-result', () => Reflect.construct(readWritable, [], primitiveTarget));
        check(Object.getPrototypeOf(primitiveResult) === primitivePrototype && targetReads === 1,
            'construction reads newTarget.prototype once and keeps the instance when the staged result is primitive');
        const prototypeConstructor = readWritable.prototype.constructor;
        check(prototypeConstructor !== readWritable && prototypeConstructor.prototype === readWritable.prototype &&
            call('writable-prototype-constructor', () => Reflect.apply(prototypeConstructor, { _shellState() { return constructed; } }, [])) === constructed,
            'the prototype constructor exposes the same view behavior');
        const descriptors = ['push', 'splice'].map(name => { const value = Object.getOwnPropertyDescriptor(writable, name); return [value.enumerable, value.writable, value.configurable, value.value.length, value.value.name]; });
        for (const method of [writable.push, writable.splice]) {
            check(Object.getPrototypeOf(method) === Function.prototype && !Object.hasOwn(method, 'prototype'), 'writable edits retain their function shape');
            let failure;
            try { Reflect.construct(Object, [], method); } catch (error) { failure = error; }
            check(failure instanceof TypeError, 'writable edits are nonconstructible');
        }
        check(call('writable-remove', () => writable.splice(1, 1))[0] === b && b.node === null && writable.length === 1, 'writable splice');
        check(call('writable-push', () => writable.push(b)) === 2 && b.node === host && writable[1] === b, 'writable push');
        results.push({ descriptors, length: writable.length });
        const editApply = Reflect.apply;
        const editReceiver = {};
        let rawEditCalls = 0;
        try {
            Reflect.apply = function (method, receiver, args) {
                if (method === Array.prototype.splice && args[0] === wide) {
                    check(this === Reflect && receiver !== writable && args[1] === sentinel, 'edit uses the live apply with raw arguments');
                    ++rawEditCalls;
                    return wide;
                }
                return editApply(method, receiver, args);
            };
            check(call('writable-borrowed-raw-edit', () => editApply(writable.splice, editReceiver, [wide, sentinel])) === wide &&
                rawEditCalls === 1 && writable.length === 2 && writable[1] === b && b.node === host,
                'borrowed edit retains its captured Node and returns the raw result');
        } finally {
            Reflect.apply = editApply;
        }
        const invalidIndex = attempt('writable-bigint-index', () => writable.splice(wide, 1));
        check(invalidIndex.error instanceof TypeError && writable[1] === b && b.node === host,
            'Array splice rejects a BigInt index before changing the Node');
        try {
            Reflect.apply = function (method, receiver, args) {
                if (method === Array.prototype.splice && args[0] === sentinel) throw sentinel;
                return editApply(method, receiver, args);
            };
            check(attempt('writable-edit-raw-error', () => editApply(writable.splice, null, [sentinel])).error === sentinel &&
                writable.length === 2 && b.node === host, 'edit throws the original value before publishing state');
        } finally {
            Reflect.apply = editApply;
        }
        const savedNode = Object.getOwnPropertyDescriptor(d, 'node');
        let nodeReads = 0;
        Object.defineProperty(d, 'node', { configurable: true, get() { trace.push(++nodeReads); return nodeReads === 1 ? host : null; } });
        const ownerError = attempt('owner-getter-order', () => { host._components = [d]; return host._components; });
        Object.defineProperty(d, 'node', savedNode);
        check(ownerError.error?.message === duplicate.error.message && nodeReads === 2, 'owner getter evaluated twice');
        results.push({ reads: trace.splice(0), error: ownerError.error.message });
        const MapType = globalThis.Map;
        class RestoreMap extends MapType {
            [Symbol.iterator]() {
                const entries = super[Symbol.iterator]();
                return { next() {
                    const step = entries.next(); if (step.done) return step;
                    const values = step.value;
                    return { done: false, value: { [Symbol.iterator]() {
                        let index = 0;
                        return { next() { trace.push(['entry', index]); return { done: false, value: values[index++] }; }, return() { trace.push(['entry-close']); return {}; } };
                    } } };
                } };
            }
        }
        globalThis.Map = RestoreMap;
        const mapError = attempt('scope-entry-iterator', () => scope(() => { host._components = [a]; throw sentinel; }));
        globalThis.Map = MapType;
        check(mapError.error === sentinel && host._components[1] === b, 'scope entry iterator rollback');
        results.push({ trace: trace.splice(0) });

        const closeFailure = Symbol('iterator close failure');
        let failNext = false;
        class ScopeKeys extends MapType {
            keys() {
                const keys = super.keys();
                const iterator = {
                    get next() {
                        trace.push('get-next');
                        return function () {
                            check(this === iterator && arguments.length === 0, 'keys iterator next receiver');
                            trace.push('next');
                            if (failNext) throw sentinel;
                            return keys.next();
                        };
                    },
                    get return() {
                        trace.push('get-return');
                        return function () {
                            check(this === iterator && arguments.length === 0, 'keys iterator return receiver');
                            trace.push('return');
                            throw closeFailure;
                        };
                    },
                };
                return { [Symbol.iterator]() { trace.push('iterator'); return iterator; } };
            }
        }
        try {
            globalThis.Map = ScopeKeys;
            const close = attempt('scope-keys-close-on-commit-error', () => scope(() => { host._components = [a, a]; }));
            check(close.error?.message === duplicate.error.message && host._components[1] === b &&
                trace.join() === 'iterator,get-next,next,get-return,return', 'commit error closes keys and wins over the close exception');
            results.push({ keysClose: trace.splice(0) });
            failNext = true;
            const next = attempt('scope-keys-next-error', () => scope(() => { host._components = [a]; }));
            check(next.error === sentinel && host._components[1] === b && trace.join() === 'iterator,get-next,next',
                'next error rolls back without closing the keys iterator');
            results.push({ keysNext: trace.splice(0) });
        } finally {
            globalThis.Map = MapType;
        }
        const root = node('clone-root'), child = node('clone-child'); root.addChild(child); root.addComponent(cc.UITransform);
        const cloned = call('node-clone', () => cc.instantiate(root)); nodes.push(cloned);
        check(cloned !== root && cloned.children.length === 1 && cloned.getComponent(cc.UITransform), 'actual Native node clone');
        const deepRoot = node('deep-root');
        let deepest = deepRoot;
        for (let depth = 0; depth < 12; ++depth) { const next = node('deep-' + depth); deepest.addChild(next); next.addComponent(cc.UITransform); deepest = next; }
        const deepClone = call('nested-node-clone', () => cc.instantiate(deepRoot)); nodes.push(deepClone);
        let depth = 0, cursor = deepClone;
        while (cursor.children.length) { cursor = cursor.children[0]; check(cursor.getComponent(cc.UITransform), 'nested cloned component'); ++depth; }
        check(depth === 12, 'nested cloned hierarchy'); results.push({ depth });
        const cameraRoot = node('canvas-clone');
        cameraRoot.addComponent(cc.Camera); cameraRoot.addComponent(cc.Canvas);
        const cameraClone = call('canvas-camera-clone', () => cc.instantiate(cameraRoot)); nodes.push(cameraClone);
        check(cameraClone.getComponent(cc.Camera) && cameraClone.getComponent(cc.Canvas), 'Canvas and Camera clone');
        results.push({ canvas: cameraClone.getComponent(cc.Canvas) instanceof cc.Canvas, camera: cameraClone.getComponent(cc.Camera) instanceof cc.Camera,
            roots: cameraClone.getComponents(cc.RenderRoot2D).length });
        const values = [new cc.Vec3(), new cc.Quat(), new cc.Size()];
        for (const [index, value] of values.entries()) {
            const fields = index === 2 ? ['width', 'height'] : index === 1 ? ['x', 'y', 'z', 'w'] : ['x', 'y', 'z'];
            results.push({ set: { keys: Reflect.ownKeys(value.set).map(String), name: value.set.name, length: value.set.length,
                nameDescriptor: Object.getOwnPropertyDescriptor(value.set, 'name'), lengthDescriptor: Object.getOwnPropertyDescriptor(value.set, 'length') } });
            const input = {}; for (const [coordinate, name] of fields.entries()) Object.defineProperty(input, name, { get() { trace.push(name); return coordinate + 3; } });
            check(call('value-set-object-' + index, () => value.set(input)) === value, 'value set return');
            results.push({ fields: fields.map(name => value[name]), trace: trace.splice(0) });
            call('value-set-scalar-' + index, () => value.set(-0, NaN, undefined, null));
            results.push({ fields: fields.map(name => value[name]), negativeZero: fields.map(name => Object.is(value[name], -0)) });
        }
        const raw = Symbol('value getter');
        const input = { get x() { throw raw; } };
        check(attempt('value-set-error', () => values[0].set(input)).error === raw, 'value getter identity');
        driver.action = driver.result = null;
        for (const value of nodes.reverse()) if (cc.isValid(value)) value._destroyImmediate();
        for (const value of spare) if (cc.isValid(value) && !value.node) value._destroyImmediate();
        const classResults = [];
        const classes = globalThis.__nodeRestoreClasses;
        if (classes) {
            const names = ['Sprite', 'UITransform', 'UIOpacity', 'Label', 'Graphics', 'Mask', 'RichText', 'RenderRoot2D', 'Camera', 'Canvas', 'UIRenderer', 'Widget', 'Button', 'Toggle', 'ToggleContainer'];
            call('direct-class-names', () => { for (const name of names) { classes.assert(cc[name]); classResults.push([name, classes.direct(cc[name]) ?? null]); } });
            class Derived extends cc.UITransform {}
            const inherited = attempt('native-base-guard', () => classes.assert(Derived));
            check(inherited.error instanceof TypeError && inherited.error.message.includes('cannot extend native cc.UITransform'), 'native base guard');
            const descriptor = Object.getOwnPropertyDescriptor(Derived, 'name');
            Object.defineProperty(Derived, 'name', { configurable: true, get() { throw raw; } });
            check(attempt('native-base-name-error', () => classes.assert(Derived)).error === raw, 'guard name getter');
            Object.defineProperty(Derived, 'name', descriptor);
            const widgets = Object.getOwnPropertyDescriptor(jsb.Director, '_installNativeWidgets');
            Object.defineProperty(jsb.Director, '_installNativeWidgets', { configurable: true, get() { trace.push('widgets'); return widgets.value; } });
            try { call('class-capability-getter', () => classes.direct(function Unknown() {})); }
            finally { Object.defineProperty(jsb.Director, '_installNativeWidgets', widgets); }
            classResults.push({ error: inherited.error.message, trace: trace.splice(0) });
        }
        let weak;
        call('scope-releases-node', () => {
            let temporary = new cc.Node('temporary-restore'); temporary.active = false;
            scope(() => { temporary._components = [new cc.UIOpacity()]; });
            temporary._destroyImmediate(); weak = new WeakRef(temporary); temporary = null;
        });
        driver.action = driver.result = null;
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        check(!weak.deref(), 'restore scope releases receiver'); results.push({ scopeCollected: true });
        director.resume();
        const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restore-sample-2.json' : 'restore-sample-1.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ native, restarted, observations, results, classResults }), sampleFile);
        console.log('NODE_RESTORE ' + JSON.stringify({ sampleFile }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
