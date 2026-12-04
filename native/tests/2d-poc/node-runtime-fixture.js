function installNodeRuntimeObserver(override, legacySnapshot, legacyCleanup, legacyAddQuery, legacyAddClass) {
    const state = globalThis.__nodeRuntimeState = { override, legacySnapshot, legacyCleanup, legacyAddQuery, legacyAddClass };
    const install = jsb.Node._installNativeShell;
    if (install?.length !== 5) return;
    const wrapped = function (...args) {
        const cleanup = args[1]?.componentCleanup;
        const classes = args[1]?.componentClasses;
        if (legacyAddClass && classes?.operations) {
            delete classes.operations;
            state.omittedClassOperations = true;
        }
        if (legacyCleanup && cleanup?.operations) {
            const { operations, ...legacy } = cleanup;
            args[1] = { ...args[1], componentCleanup: legacy };
            state.omittedCleanup = !!operations;
        }
        const views = args[1]?.nodeViews;
        if (legacyAddQuery && views?.addition?.queryIntrinsics) {
            delete views.addition.queryIntrinsics;
            state.omittedAdditionQuery = true;
        }
        if (legacySnapshot && views?.restore) {
            delete views.restore;
            const componentView = views.descriptors._components, original = componentView.get;
            componentView.get = function () {
                if (this === state.snapshotReceiver) return state.stagedResult;
                return original.call(this);
            };
            Object.defineProperty(views.type.prototype, '_components', componentView);
            state.omittedRestore = true;
        }
        const packet = Reflect.apply(install, this, args);
        if (classes && packet) state.classDispatch = packet;
        if (args[1]?.diagnosticsState && packet) state.diagnostics = packet.state;
        if (views?.restore && packet?.restore) {
            state.mount = packet.restore.mount;
            state.read = packet.restore.read;
            state.commit = packet.restore.commit;
        }
        return packet;
    };
    Object.defineProperty(wrapped, 'length', { value: install.length });
    jsb.Node._installNativeShell = wrapped;
}
function installNodeRuntimeFixture(cc, mode, override) {
    const { director, DirectorEvent: E } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (value, name) => { if (!value) throw Error(name); };
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load;
        director.runSceneImmediate(new cc.Scene('Native Node first access'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('NODE_RUNTIME_FAILED ' + error.stack); cc.game.end(); }), 250);
        return true;
    };
    async function run() {
        director.pause();
        const marker = jsb.fileUtils.getWritablePath() + 'node-runtime-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const observations = [], cases = {}, nodes = [], descriptor = Object.getOwnPropertyDescriptor, define = Object.defineProperty;
        const sentinel = Symbol('runtime error'), large = (1n << 219n) + 31n;
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const runtime = globalThis.__nodeRuntimeState;
        if (runtime.legacySnapshot) {
            check(runtime.omittedRestore, 'restore metadata was omitted');
            const snapshot = descriptor(cc.Node.prototype, '_components').get;
            check(Function.prototype.toString.call(snapshot).includes('[native code]'), 'legacy snapshot binding installed');
            const trace = [], originalList = Symbol('legacy list'), cached = {};
            let pending, version = sentinel, current = large;
            define(cached, 'version', { get() { trace.push('version'); if (version === null) throw sentinel; return version; } });
            const receiver = runtime.snapshotReceiver = {
                _shellState(key, value) {
                    check(this === receiver, 'legacy snapshot state receiver');
                    trace.push(`state ${key} ${arguments.length}`);
                    if (key === 0) return pending;
                    if (arguments.length === 2) { check(value === current, 'legacy raw list'); return; }
                    return cached;
                },
                _readComponents(value) {
                    check(this === receiver && value === version && arguments.length === 1, 'legacy raw version');
                    trace.push('read');
                    return current;
                },
            };
            runtime.stagedResult = originalList;
            check(call('legacySnapshotRefresh', () => snapshot.call(receiver)) === large, 'legacy raw snapshot result');
            check(trace.join(',') === 'state 0 1,state 1 1,version,read,state 1 2', 'legacy refresh order: ' + trace.splice(0).join(','));
            version = large;
            current = 0n;
            check(call('legacySnapshotCacheHit', () => snapshot.call(receiver)) === cached, 'legacy cached snapshot result');
            check(trace.splice(0).join(',') === 'state 0 1,state 1 1,version,read', 'legacy cache order');
            pending = sentinel;
            check(call('legacySnapshotStaged', () => snapshot.call(receiver)) === originalList, 'legacy original getter result');
            check(trace.splice(0).join(',') === 'state 0 1', 'legacy staged lookup order');
            pending = undefined;
            version = null;
            const failure = attempt('legacySnapshotVersionError', () => snapshot.call(receiver));
            check(failure.threw && failure.error === sentinel && trace.splice(0).join(',') === 'state 0 1,state 1 1,version', 'legacy version error identity');
            cases.legacySnapshot = true;
        }
        const mount = runtime.mount;
        if (mount) {
            const item = new cc.UIOpacity(), error = Symbol('borrowed mount error');
            for (const receiver of [Symbol('borrowed node'), (1n << 150n) + 1n]) {
                const prototype = Object.getPrototypeOf(Object(receiver));
                const oldMount = Object.getOwnPropertyDescriptor(prototype, '_mountComponent');
                let calls = 0, reject = false;
                try {
                    Object.defineProperty(prototype, '_mountComponent', { configurable: true, get() {
                        'use strict';
                        check(this === receiver, 'raw mount getter receiver');
                        return function (candidate, hooks) {
                            'use strict';
                            check(this === receiver && candidate === item && hooks === 0 && arguments.length === 2, 'raw mount invocation');
                            ++calls;
                            if (reject) throw error;
                            return true;
                        };
                    } });
                    check(mount(receiver, item) === undefined && item.node === null, 'borrowed mount result');
                    reject = true;
                    let thrown;
                    try { mount(receiver, item); } catch (value) { thrown = value; }
                    check(thrown === error && calls === 2, 'raw mount preserves original error');
                } finally {
                    if (oldMount) Object.defineProperty(prototype, '_mountComponent', oldMount);
                    else delete prototype._mountComponent;
                }
            }
            cases.borrowedMount = true;
        }
        const read = runtime.read;
        if (read) {
            check(read.prototype.constructor === read, 'restored read retains its prototype constructor');
            let invalidMethod;
            try { read({ _shellState: 0 }); } catch (value) { invalidMethod = value; }
            check(invalidMethod instanceof TypeError && invalidMethod.message === 'Node runtime method is not callable',
                'restore read rejects an invalid runtime method');
            const receivers = [Symbol('borrowed node'), (1n << 150n) + 7n];
            for (const [index, receiver] of receivers.entries()) {
                const prototype = Object.getPrototypeOf(Object(receiver));
                const methods = ['_shellState', '_readComponents'].map(name => [name, descriptor(prototype, name)]);
                const version = receivers[1 - index], cached = { version };
                const trace = [];
                let fresh = version;
                try {
                    define(prototype, '_shellState', { configurable: true, value(key, value) {
                        'use strict';
                        check(this === receiver && key === 1, 'raw snapshot state receiver');
                        trace.push(arguments.length);
                        if (arguments.length === 1) return cached;
                        check(value === fresh, 'borrowed read caches the raw result');
                    } });
                    define(prototype, '_readComponents', { configurable: true, get() {
                        'use strict';
                        check(this === receiver, 'borrowed read getter receiver');
                        return function (value) {
                            'use strict';
                            check(this === receiver && value === version && arguments.length === 1, 'borrowed read keeps the raw version');
                            trace.push('read');
                            return fresh;
                        };
                    } });
                    check(read(receiver) === version && trace.splice(0).join() === '1,read,2', 'borrowed read refresh');
                    function ReadTarget() {}
                    const target = new Proxy(ReadTarget, { get(fn, key, self) {
                        if (key === 'prototype') trace.push('prototype');
                        return Reflect.get(fn, key, self);
                    } });
                    check(Object.getPrototypeOf(Reflect.construct(read, [receiver], target)) === ReadTarget.prototype &&
                        trace.splice(0).join() === 'prototype,1,read,2', 'restore read constructs with the supplied newTarget');
                    fresh = undefined;
                    check(read(receiver) === cached && trace.splice(0).join() === '1,read', 'borrowed read preserves cached identity');
                    define(cached, 'version', { get() { throw sentinel; } });
                    let error;
                    try { read(receiver); } catch (value) { error = value; }
                    check(error === sentinel && trace.join() === '1', 'borrowed read preserves original exception');
                } finally {
                    for (const [name, property] of methods) {
                        if (property) define(prototype, name, property);
                        else delete prototype[name];
                    }
                }
            }
            cases.borrowedRead = true;
        }
        const commit = runtime.commit;
        if (commit) {
            for (const receiver of [Symbol('borrowed node'), (1n << 150n) + 9n]) {
                const prototype = Object.getPrototypeOf(Object(receiver));
                const initial = new cc.UIOpacity(), next = new cc.UIOpacity(), rejected = new cc.UIOpacity();
                define(initial, 'node', { configurable: true, value: receiver });
                const names = ['_shellState', '_readComponents', '_mountComponent', '_unmountComponent'];
                const previousMethods = names.map(name => [name, descriptor(prototype, name)]);
                let current = [initial], staged = [initial, next, rejected];
                const trace = [];
                const oldMap = globalThis.Map;
                const verifyReceiver = value => check(value === receiver, 'raw replacement receiver');
                try {
                    define(prototype, '_shellState', { configurable: true, value(key, value) {
                        'use strict';
                        verifyReceiver(this);
                        check(key === 0, 'raw replacement state key');
                        if (arguments.length === 1) return staged;
                        staged = value;
                    } });
                    define(prototype, '_readComponents', { configurable: true, value() {
                        'use strict';
                        verifyReceiver(this);
                        return current.slice();
                    } });
                    define(prototype, '_mountComponent', { configurable: true, value(component, hooks) {
                        'use strict';
                        verifyReceiver(this);
                        if (component === rejected) throw sentinel;
                        trace.push(component === initial ? hooks : 'add');
                        current.push(component);
                        return true;
                    } });
                    define(prototype, '_unmountComponent', { configurable: true, value(component) {
                        'use strict';
                        verifyReceiver(this);
                        trace.push(component === next ? 'remove' : 'remove-initial');
                        current.splice(current.indexOf(component), 1);
                    } });
                    let error;
                    try { commit(receiver); } catch (value) { error = value; }
                    check(error === sentinel && staged === undefined && current.length === 1 && current[0] === initial &&
                        trace.splice(0).join() === 'add,remove', 'raw replacement rolls back the suffix and rethrows');
                    staged = [initial, next];
                    check(commit(receiver) === undefined && current[1] === next && trace.splice(0).join() === 'add',
                        'raw replacement accepts existing ownership and commits');
                    globalThis.Map = new Proxy(oldMap, { construct() {
                        globalThis.Map = oldMap;
                        return new oldMap([[receiver, [initial]]]);
                    } });
                    error = undefined;
                    try { cc.Node._withComponentRestore(() => { throw sentinel; }); } catch (value) { error = value; }
                    check(error === sentinel && current.length === 1 && current[0] === initial &&
                        trace.join() === 'remove-initial,remove,-1', 'scope restores the raw receiver membership before rethrowing');
                } finally {
                    globalThis.Map = oldMap;
                    for (const [name, property] of previousMethods) {
                        if (property) define(prototype, name, property);
                        else delete prototype[name];
                    }
                    delete initial.node;
                }
            }
            cases.borrowedRestore = true;
        }
        const fresh = () => { const node = new cc.Node('fresh runtime'); nodes.push(node); return node; };
        if (runtime.legacyAddQuery) {
            check(runtime.omittedAdditionQuery, 'addition query metadata was omitted');
            const host = fresh(), type = cc.Sprite;
            const transform = host.addComponent(cc.UITransform);
            const unchanged = () => {
                const components = host._readComponents();
                return components.length === 1 && components[0] === transform;
            };
            const prior = descriptor(type, Symbol.hasInstance);
            let matches = false, calls = 0;
            try {
                define(type, Symbol.hasInstance, { configurable: true, value(candidate) {
                    check(this === type && candidate.constructor === type, 'fallback instance check receiver');
                    ++calls;
                    if (matches === sentinel) throw sentinel;
                    return matches;
                } });
                const rejected = attempt('legacy-addition-reject', () => host.addComponent(type));
                check(rejected.error instanceof TypeError && rejected.error.message === 'Component constructor returned a different type' &&
                    unchanged() && calls === 1, 'fallback rejects before mounting');
                matches = sentinel;
                const failed = attempt('legacy-addition-throw', () => host.addComponent(type));
                check(failed.threw && failed.error === sentinel && unchanged() && calls === 2,
                    'fallback preserves the instance check exception');
                matches = true;
                const sprite = call('legacy-addition-mount', () => host.addComponent(type));
                check(sprite.node === host && host._readComponents()[1] === sprite && calls === 3, 'fallback mounts the accepted Sprite');
            } finally {
                if (prior) define(type, Symbol.hasInstance, prior);
                else delete type[Symbol.hasInstance];
            }
            const directType = cc.UIOpacity, factory = '_createUIComponent', nativeNode = jsb.Node;
            const priorFactory = descriptor(nativeNode, factory), priorMatcher = descriptor(directType, Symbol.hasInstance);
            const add = cc.Node.prototype.addComponent;
            const trace = [];
            const receiver = {
                _shellState() {},
                _mountComponent(value, hooks) {
                    check(this === receiver && value === large && hooks === 0, 'raw factory value reaches mount');
                    trace.push('mount');
                    return true;
                },
                emit(event, value) {
                    check(this === receiver && event === 'component-added' && value === large, 'raw factory value reaches notification');
                    trace.push('emit');
                    throw sentinel;
                },
            };
            try {
                define(nativeNode, factory, { ...priorFactory, value(name) {
                    check(name === 'UIOpacity', 'raw factory type');
                    return large;
                } });
                define(directType, Symbol.hasInstance, { configurable: true, value(value) { return value === large; } });
                const rawFailure = attempt('legacy-addition-raw-notification', () => add.call(receiver, directType));
                check(rawFailure.threw && rawFailure.error === sentinel && trace.join() === 'mount,emit',
                    'raw factory result preserves notification order and error');
            } finally {
                define(nativeNode, factory, priorFactory);
                if (priorMatcher) define(directType, Symbol.hasInstance, priorMatcher);
                else delete directType[Symbol.hasInstance];
            }
            for (const receiver of [sentinel, large]) {
                const prototype = Object.getPrototypeOf(Object(receiver));
                const methods = {
                    getComponent(dependency) {
                        'use strict';
                        check(this === receiver && dependency === cc.UITransform, 'raw addition dependency receiver');
                        trace.push('dependency');
                        return transform;
                    },
                    _shellState() {
                        'use strict';
                        check(this === receiver, 'raw addition state receiver');
                    },
                    _mountComponent(candidate, hooks) {
                        'use strict';
                        check(this === receiver && candidate.constructor === type && hooks === 0, 'raw addition mount receiver');
                        trace.push('mount');
                        return true;
                    },
                    emit(event, candidate) {
                        'use strict';
                        check(this === receiver && event === 'component-added' && candidate.constructor === type, 'raw addition event receiver');
                        trace.push('emit');
                        if (reject) throw sentinel;
                    },
                };
                let reject = false;
                const prior = Object.keys(methods).map(key => [key, descriptor(prototype, key)]);
                try {
                    for (const [key, value] of Object.entries(methods)) define(prototype, key, { configurable: true, value });
                    trace.length = 0;
                    const component = call('legacy-addition-borrowed', () => add.call(receiver, type));
                    check(component.constructor === type && trace.splice(0).join() === 'dependency,mount,emit',
                        'raw addition preserves dependency and notification order');
                    reject = true;
                    const failure = attempt('legacy-addition-borrowed-error', () => add.call(receiver, type));
                    check(failure.threw && failure.error === sentinel && trace.join() === 'dependency,mount,emit',
                        'raw addition propagates the notification exception');
                } finally {
                    for (const [key, property] of prior) {
                        if (property) define(prototype, key, property);
                        else delete prototype[key];
                    }
                }
            }
            cases.legacyAdditionQuery = true;
        }
        if (runtime.legacyAddClass) {
            check(runtime.omittedClassOperations, 'class operations were omitted');
            const { direct, assert } = runtime.classDispatch;
            check(direct.length === 1 && assert.length === 1 && direct.name === 'directUIComponentName' &&
                assert.name === 'assertScriptComponentBase', 'component selector keeps the class wrapper shape');
            check(call('legacy-direct-class', () => direct(cc.UIOpacity, large)) === 'UIOpacity', 'direct selector returns the built-in name');
            check(call('legacy-assert-class', () => assert(cc.Sprite, large)) === undefined, 'Sprite is accepted by the native class guard');
            const target = function Target() {};
            const constructed = call('legacy-construct-class-selector', () => Reflect.construct(direct, [cc.UIOpacity], target));
            check(Object.getPrototypeOf(constructed) === target.prototype, 'selector construction keeps the requested prototype');
            const host = fresh();
            const opacity = call('legacy-addition-by-name', () => host.addComponent('cc.UIOpacity'));
            check(opacity.constructor === cc.UIOpacity && opacity.node === host, 'old SDK resolves and mounts a named built-in');
            cases.nullishAddition = [null, undefined].map(receiver => {
                const failure = attempt('legacy-addition-nullish', () => cc.Node.prototype.addComponent.call(receiver, cc.UIOpacity));
                check(failure.threw && failure.error instanceof TypeError, 'nullish receiver is rejected');
                return failure.error.message;
            });
            const missing = attempt('legacy-addition-missing-name', () => host.addComponent('cc.NotAComponent'));
            check(missing.threw && missing.error instanceof TypeError && host._readComponents().length === 1,
                'missing built-in name is rejected without changing membership');
            cases.missingAdditionMessage = missing.error.message;

            const sprite = new cc.Sprite();
            const diagnostics = runtime.diagnostics, originalWarn = diagnostics.ccWarn;
            let warning;
            try {
                diagnostics.ccWarn = function (message) {
                    'use strict';
                    check(this === undefined && arguments.length === 1, 'Sprite warning receiver');
                    warning = message;
                };
                call('sprite-missing-atlas-warning', () => sprite.changeSpriteFrameFromAtlas('missing'));
                check(warning?.startsWith('Warning 16377, please go to https://github.com/cocos/cocos-engine/blob/') &&
                    warning.endsWith('/EngineErrorMap.md#16377 to see details.'), 'Sprite release warning text');
                cases.spriteWarning = warning;
            } finally {
                diagnostics.ccWarn = originalWarn;
            }
            const math = descriptor(globalThis, 'Math');
            try {
                delete globalThis.Math;
                const failure = attempt('sprite-missing-math', () => { sprite.fillStart = 0.5; });
                check(failure.threw && failure.error instanceof ReferenceError && failure.error.message === 'Math is not defined',
                    'Sprite reports missing Math');
            } finally {
                define(globalThis, 'Math', math);
            }
            cases.spriteDiagnostics = true;
        }
        if (runtime.legacyCleanup) {
            check(runtime.omittedCleanup, 'cleanup operations were omitted');
            const host = fresh();
            host.active = false;
            const inner = host.addComponent(cc.UIOpacity);
            const outer = host.addComponent(cc.UITransform);
            const trace = [];
            let thrown = sentinel;
            inner._onPreDestroy = function () {
                check(this === inner, 'inner cleanup receiver');
                trace.push('inner');
                throw thrown;
            };
            outer._onPreDestroy = function () {
                check(this === outer, 'outer cleanup receiver');
                trace.push('outer');
                inner._destroyImmediate();
                trace.push('unreachable');
            };
            const result = attempt('legacy-builtin-nested-cleanup', () => outer._destroyImmediate());
            check(result.threw && result.error === sentinel && trace.join() === 'outer,inner', 'legacy built-in cleanup propagates the nested error');
            check(cc.isValid(outer) && cc.isValid(inner) && host._readComponents().includes(outer) &&
                host._readComponents().includes(inner), 'legacy built-in cleanup retains membership after failure');
            thrown = undefined;
            const undefinedResult = attempt('legacy-builtin-undefined-cleanup', () => outer._destroyImmediate());
            check(undefinedResult.threw && undefinedResult.error === undefined, 'legacy built-in cleanup propagates throw undefined');
            inner._onPreDestroy = 0;
            const invalid = attempt('legacy-builtin-noncallable-cleanup', () => inner._destroyImmediate());
            check(invalid.threw && invalid.error instanceof TypeError && invalid.error.message === 'Node runtime method is not callable',
                'legacy built-in cleanup rejects a non-callable override');
            delete inner._onPreDestroy;
            delete outer._onPreDestroy;
            call('legacy-builtin-cleanup-retry', () => {
                outer._destroyImmediate();
                inner._destroyImmediate();
            });
            check(!cc.isValid(outer) && !cc.isValid(inner) && host._readComponents().length === 0, 'legacy built-in cleanup can be retried');
            cases.legacyBuiltinCleanup = true;
        }
        if (commit) {
            const snapshot = descriptor(cc.Node.prototype, '_components');
            check(snapshot.get.length === 0 && snapshot.set.length === 1 && snapshot.configurable, 'component snapshot accessor shape');
            const receiver = { _shellState(key, value) {
                check(this === receiver && key === 0 && arguments.length === 2 && value === large,
                    'borrowed component snapshot setter keeps its receiver and raw value');
                ++this.writes;
            }, writes: 0 };
            snapshot.set.call(receiver, large);
            check(receiver.writes === 1, 'borrowed component snapshot registers once');
            const host = fresh();
            host.active = false;
            const layout = host.addComponent(cc.UITransform), opacity = new cc.UIOpacity();
            const view = host.getWritableComponents();
            check(view.length === 1 && view[0] === layout, 'writable component view reflects membership');
            check(view.push(opacity) === 2 && opacity.node === host && host._readComponents()[1] === opacity,
                'writable component view mounts a native component');
            check(view.splice(1, 1)[0] === opacity && opacity.node === null && host._readComponents().length === 1,
                'writable component view unmounts a native component');
            check(view.push(opacity) === 2 && opacity.node === host, 'writable view accepts the released component again');
            const raw = Reflect.apply(cc.Node.prototype.getWritableComponents, { _shellState() { return large; } }, []);
            check(raw === large, 'borrowed writable view preserves its staged value');
            cases.writableComponentView = true;
        }
        const warm = fresh(), ctor = warm._eventProcessor.constructor, shared = Object.getPrototypeOf(ctor);
        check(Function.prototype.toString.call(ctor).includes('[native code]') === native, 'native internal constructor');
        check(!Object.hasOwn(jsb, 'NodeEventProcessor') && ctor.name === 'NodeEventProcessor' && ctor.length === 1, 'private constructor shape');
        const classDescriptor = descriptor(ctor, 'prototype'); check(!classDescriptor.writable && !classDescriptor.enumerable && !classDescriptor.configurable, 'class prototype flags');
        const priority = descriptor(shared.prototype, 'cachedCameraPriority'); let writes = 0;
        if (override) define(shared.prototype, 'cachedCameraPriority', { configurable: true, get() { return this.__priority; }, set(value) { ++writes; this.__priority = value; } });
        call('newNode', fresh); const node = mode === 'OFF' ? fresh() : call('nativeNode', () => { const value = nativeNodeShellProbe(true); nodes.push(value); return value; }), lazy = descriptor(node, '_eventProcessor').get;
        check(!!lazy === (mode !== 'OFF'), 'lazy shell profile');
        if (native) {
            const scene = call('nativeScene', () => { const value = nativeNodeShellProbe('scene'); nodes.push(value); return value; });
            const runtime = ['_eventProcessor', '_uiProps', '_lpos', '_lrot', '_lscale', '_euler',
                '_sharedUint32Arr', '_sharedInt32Arr', '_sharedUint8Arr', '_sharedFloat32Arr'];
            for (const field of runtime) {
                const current = descriptor(node, field), sceneView = descriptor(scene, field);
                check(typeof current.get === 'function' && current.set === undefined &&
                    current.enumerable && current.configurable && sceneView.get === current.get, 'lazy descriptor ' + field);
            }
            const data = ['__nativeRefs', '__jsb_ref_id', '_iN$t', '__editorExtras__', '_prefab', '_originalSceneId', '_registeredNodeEventTypeMask'];
            for (const field of [...data, '_parentRef', '_scene']) {
                const current = descriptor(node, field);
                check(current && current.enumerable && current.writable && current.configurable &&
                    Object.hasOwn(current, 'value'), 'native Node data descriptor ' + field);
            }
            check(node.__nativeRefs !== scene.__nativeRefs && node.__editorExtras__ !== scene.__editorExtras__ &&
                node.__editorExtras__.editorOnly && scene.__editorExtras__.editorOnly, 'per-shell metadata');
            const child = scene.children[0];
            check(child._parentRef === scene && child._scene === scene && scene.children[0] === child &&
                node.children[0]._parentRef === node, 'wrapper graph references');
            cases.shellDescriptors = runtime.length + data.length + 2;

            const initialize = cc.Node.prototype._ctor;
            check(typeof initialize === 'function' && initialize.name === '' && initialize.length === 1 &&
                initialize.prototype.constructor === initialize, 'script shell constructor reflection');
            cases.scriptShellFunction = {
                source: Function.prototype.toString.call(initialize),
                properties: Reflect.ownKeys(initialize).map(key => {
                    const { writable, enumerable, configurable } = descriptor(initialize, key);
                    return [key, writable, enumerable, configurable];
                }),
            };
            const trace = [];
            const makeReceiver = () => ({
                _initAndReturnSharedBuffer() { trace.push('buffer'); return new ArrayBuffer(36); },
                get getScene() {
                    const receiver = this;
                    trace.push('scene-get');
                    return function () {
                        check(this === receiver && arguments.length === 0, 'scene getter method receiver');
                        trace.push('scene-call');
                        return large;
                    };
                },
            });
            const target = makeReceiver();
            const borrowed = new Proxy(target, {
                set(object, key, value, receiver) {
                    trace.push(String(key));
                    return Reflect.set(object, key, value, receiver);
                },
            });
            const cloning = cc.game._isCloning;
            try {
                cc.game._isCloning = true;
                check(call('borrowedNodeCtor', () => Reflect.apply(initialize, borrowed, [sentinel])) === undefined,
                    'ordinary shell call returns undefined');
            } finally { cc.game._isCloning = cloning; }
            check(target._scene === large && Array.isArray(target._components) && Array.isArray(target._children) &&
                target._sharedUint32Arr.buffer === target._sharedFloat32Arr.buffer, 'borrowed Node state');
            check(trace.slice(0, 6).join() === '__nativeRefs,_parentRef,__jsb_ref_id,_iN$t,__editorExtras__,_components' &&
                trace.slice(-7).join() === 'scene-get,scene-call,_scene,_prefab,_originalSceneId,_children,_registeredNodeEventTypeMask',
            'borrowed Node write order');
            cases.borrowedCtorWrites = trace.splice(0);

            const customBuffer = makeReceiver(), viewCalls = [];
            customBuffer._initAndReturnSharedBuffer = function () {
                check(this === customBuffer && arguments.length === 0, 'shared buffer hook receiver');
                return large;
            };
            const names = ['Uint32Array', 'Int32Array', 'Uint8Array', 'Float32Array'];
            const descriptors = names.map(name => descriptor(globalThis, name));
            const firstView = {};
            try {
                names.forEach((name, index) => {
                    function View(buffer, offset, length) {
                        check(new.target === View && buffer === large && arguments.length === 3, 'shared view arguments');
                        viewCalls.push([name, offset, length]);
                        if (index === 1) {
                            check(customBuffer._sharedUint32Arr === firstView, 'first view published before next constructor');
                            throw sentinel;
                        }
                        return firstView;
                    }
                    define(globalThis, name, {
                        configurable: true,
                        get() { viewCalls.push(name); return View; },
                    });
                });
                check(attempt('sharedViewConstructorError', () => Reflect.apply(initialize, customBuffer, [])).error === sentinel,
                    'shared view constructor exception retained');
            } finally {
                names.forEach((name, index) => define(globalThis, name, descriptors[index]));
            }
            check(!Object.hasOwn(customBuffer, '_sharedInt32Arr') && !Object.hasOwn(customBuffer, '_scene'),
                'shared view failure stops later publication');
            cases.sharedViewCalls = viewCalls;

            const transformReceiver = makeReceiver(), transformCalls = [];
            const savedFloat64 = descriptor(globalThis, 'Float64Array');
            const coordinates = new Float64Array(10);
            coordinates[0] = 12;
            const writes = [];
            const customCoordinates = new Proxy(coordinates, {
                get(target, key, receiver) {
                    if (key === '1') { check(receiver === customCoordinates, 'coordinate getter receiver'); return large; }
                    return Reflect.get(target, key, target);
                },
                set(target, key, value, receiver) {
                    check(receiver === customCoordinates, 'coordinate setter receiver');
                    if (key === '1') { writes.push(value); return true; }
                    if (key === '2') return false;
                    return Reflect.set(target, key, value, target);
                },
            });
            let bufferReads = 0;
            define(transformReceiver, '_getLocalTransformBuffer', {
                get() {
                    transformCalls.push('buffer:get');
                    if (++bufferReads === 1) return () => { throw Error('first buffer hook called'); };
                    return function () {
                        check(this === transformReceiver && arguments.length === 0, 'transform buffer hook receiver');
                        transformCalls.push('buffer:call');
                        return large;
                    };
                },
            });
            try {
                function TransformView(buffer) {
                    check(new.target === TransformView && arguments.length === 1 && buffer === large, 'transform view constructor');
                    transformCalls.push('view:construct');
                    return customCoordinates;
                }
                define(globalThis, 'Float64Array', {
                    configurable: true,
                    get() { transformCalls.push('view:get'); return TransformView; },
                });
                call('transformViewConstructor', () => Reflect.apply(initialize, transformReceiver, []));
            } finally { define(globalThis, 'Float64Array', savedFloat64); }
            check(transformCalls.join() === 'buffer:get,buffer:get,buffer:call,view:get,view:construct' &&
                transformReceiver._lpos.x === 12 && transformReceiver._euler.x === 0, 'transform view construction order');
            transformReceiver._lrot.w = 0.5;
            check(coordinates[6] === 0.5, 'custom transform view storage');
            cases.transformViewCalls = transformCalls;
            const { get: getY, set: setY, enumerable, configurable } = descriptor(transformReceiver._lpos, 'y');
            check(getY.name === 'get' && getY.length === 0 && setY.name === 'set' && setY.length === 1 &&
                enumerable && configurable, 'coordinate accessor descriptor');
            check(call('coordinateRawGetter', () => Reflect.apply(getY, sentinel, [large])) === large, 'raw coordinate result');
            call('coordinateRawSetter', () => Reflect.apply(setY, sentinel, [large, 1]));
            call('coordinateSetterWithoutArgument', () => Reflect.apply(setY, null, []));
            check(writes.length === 2 && writes[0] === large && writes[1] === undefined, 'raw coordinate arguments');
            const rejected = attempt('coordinateRejectedSetter', () => { transformReceiver._lpos.z = sentinel; }).error;
            check(rejected instanceof TypeError && rejected.message === 'Readonly Node runtime field', 'coordinate setter rejected');

            const vector = descriptor(transformReceiver, '_lpos'), vectorWrites = [];
            const iterateCoordinates = Array.prototype[Symbol.iterator];
            const vectorInput = {
                get x() { vectorWrites.push('read:x'); return 21; },
                get y() { vectorWrites.push('read:y'); throw sentinel; },
                get z() { throw Error('coordinate read after failure'); },
            };
            try {
                Array.prototype[Symbol.iterator] = function () {
                    if (this.length !== 3 || this[0] !== 'x') return iterateCoordinates.call(this);
                    let index = 0;
                    return {
                        next: () => ({ done: index === this.length, value: this[index++] }),
                        return() { vectorWrites.push('close'); throw large; },
                    };
                };
                check(attempt('vectorCopyIteratorClose', () => Reflect.apply(vector.set, sentinel, [vectorInput])).error === sentinel,
                    'vector copy keeps original exception when iterator close throws');
            } finally { Array.prototype[Symbol.iterator] = iterateCoordinates; }
            check(vectorWrites.join() === 'read:x,read:y,close' && coordinates[0] === 21,
                'vector copy keeps the earlier write and closes the iterator');

            const definitions = [];
            const descriptorReceiver = makeReceiver();
            descriptorReceiver._getLocalTransformBuffer = () => new ArrayBuffer(80);
            try {
                Object.defineProperty = function (target, name, property) {
                    if (typeof property.get === 'function' && typeof property.set === 'function' &&
                            ['x', 'y', 'z', 'w', '_lpos', '_lrot', '_lscale'].includes(name)) {
                        check(this === Object && arguments.length === 3 && property.configurable && property.enumerable &&
                            Object.getPrototypeOf(property) === Object.prototype, 'transform descriptor publication');
                        definitions.push(name);
                    }
                    return Reflect.apply(define, this, [target, name, property]);
                };
                call('transformDescriptorOverride', () => Reflect.apply(initialize, descriptorReceiver, []));
            } finally { Object.defineProperty = define; }
            check(definitions.join() === 'x,y,z,_lpos,x,y,z,w,_lrot,x,y,z,_lscale', 'transform descriptor publication order');
            cases.transformDescriptors = definitions;

            const lockedVector = makeReceiver();
            lockedVector._getLocalTransformBuffer = function () {
                define(this, '_lpos', { configurable: false });
                return new ArrayBuffer(80);
            };
            const lockedError = attempt('transformDescriptorRejected', () => Reflect.apply(initialize, lockedVector, [])).error;
            check(lockedError instanceof TypeError && lockedError.message === 'Cannot define Node runtime accessor' &&
                typeof descriptor(lockedVector._lpos, 'x').get === 'function' && !descriptor(lockedVector, '_lrot').get,
                'descriptor rejection retains earlier coordinate definitions');

            const failing = makeReceiver();
            define(failing, 'getScene', { configurable: true, get() { throw sentinel; } });
            check(attempt('nodeCtorSceneError', () => Reflect.apply(initialize, failing, [])).error === sentinel &&
                !Object.hasOwn(failing, '_scene') && !Object.hasOwn(failing, '_prefab'), 'failed scene lookup retains partial state');
            function NodeShellNewTarget() {}
            NodeShellNewTarget.prototype = makeReceiver();
            const constructed = call('nativeShellNewTarget', () => Reflect.construct(initialize, [], NodeShellNewTarget));
            check(Object.getPrototypeOf(constructed) === NodeShellNewTarget.prototype && constructed._scene === large,
                'constructor uses actual newTarget');
            let prototypeReads = 0;
            const failingNewTarget = new Proxy(NodeShellNewTarget, {
                get(object, key, receiver) {
                    if (key === 'prototype') { ++prototypeReads; throw sentinel; }
                    return Reflect.get(object, key, receiver);
                },
            });
            check(attempt('nativeShellNewTargetError', () => Reflect.construct(initialize, [], failingNewTarget)).error === sentinel &&
                prototypeReads === 1, 'constructor preserves the newTarget prototype error');
            trace.length = 0;

            const hookTarget = makeReceiver();
            const hooked = new Proxy(hookTarget, {
                get(object, key, receiver) {
                    if (key === '_eventProcessor') { trace.push('processor-read'); return large; }
                    return Reflect.get(object, key, receiver);
                },
            });
            define(hookTarget, '_rememberShellProcessor', { get() {
                check(this === hooked, 'processor hook getter receiver');
                trace.push('processor-get');
                return function (value) {
                    check(this === hooked && arguments.length === 1 && value === large, 'processor hook raw argument');
                    trace.push('processor-call');
                };
            } });
            define(hookTarget, '_rememberShellViews', { get() {
                check(this === hooked && this._sharedUint8Arr.buffer === this._sharedInt32Arr.buffer,
                    'view hook reads published shared views');
                trace.push('views-get');
                return function () {
                    check(this === hooked && arguments.length === 0, 'view hook receiver');
                    trace.push('views-call');
                };
            } });
            call('runtimeViewHooks', () => Reflect.apply(initialize, hooked, []));
            check(trace.join() === 'processor-get,processor-read,processor-call,buffer,views-get,views-call,scene-get,scene-call',
                'runtime view hook and write order');
            cases.runtimeViewHooks = trace.splice(0);

            const failedViews = makeReceiver();
            failedViews._rememberShellViews = function () { throw sentinel; };
            check(attempt('runtimeViewHookError', () => Reflect.apply(initialize, failedViews, [])).error === sentinel &&
                !!failedViews._sharedFloat32Arr && !Object.hasOwn(failedViews, '_scene'), 'view hook exception stops scene publication');
        }
        const processor = call('firstProcessor', () => node._eventProcessor);
        check(processor.node === node && processor instanceof ctor && processor.cachedCameraPriority === 0 && processor._isEnabled === false, 'initial processor state');
        const proto = Object.getPrototypeOf(processor), shapes = ['isEnabled', 'setEnabled', 'reattach', 'destroy'].map(name => {
            let current = proto, own; while (current && !(own = descriptor(current, name))) current = Object.getPrototypeOf(current); return Function.prototype.toString.call(own.get || own.value).includes('[native code]');
        });
        check(shapes.every(value => value === native), 'native processor adapters');
        const pos = call('position', () => node._lpos), rot = call('rotation', () => node._lrot), scale = call('scale', () => node._lscale), euler = call('euler', () => node._euler);
        check(pos instanceof cc.Vec3 && rot instanceof cc.Quat && scale instanceof cc.Vec3 && euler instanceof cc.Vec3, 'view prototypes');
        check(pos.x === 0 && pos.y === 0 && pos.z === 0 && rot.w === 1 && scale.x === 1 && scale.y === 1 && scale.z === 1, 'initial values');
        const ui = call('ui', () => node._uiProps); check(ui._node === node && ui._uiComp === null && ui._opacity === 1 && ui._localOpacity === 1 && ui.colorDirty, 'UI fields');
        const buffers = call('buffers', () => [node._sharedUint32Arr, node._sharedInt32Arr, node._sharedUint8Arr, node._sharedFloat32Arr]);
        check(buffers.map(array => array.byteOffset).join() === '0,12,16,20' && buffers.map(array => array.length).join() === '3,1,4,4' && buffers.every(array => array.buffer === buffers[0].buffer), 'shared view layout');
        if (mode === 'OFF') call('vectorData', () => { pos.x = 1.25; pos.y = -2.5; pos.z = 9; });
        else {
        call('vectorCopy', () => { node._lpos = { x: 1.25, y: -2.5, z: 9 }; }); check(node._lpos === pos && pos.x === 1.25 && pos.y === -2.5 && pos.z === 9, 'stable vector identity');
        call('nullVector', () => { node._lpos = null; }); check(node._lpos === pos && pos.x === 1.25, 'null vector copy');
        }
        if (mode !== 'OFF') check(attempt('bigCoordinate', () => { pos.x = large; }).error instanceof TypeError, 'typed numeric coordinate');
        call('enable', () => processor.setEnabled(true)); check(processor.isEnabled === true, 'enable state'); call('disable', () => processor.setEnabled(false)); check(!processor.isEnabled, 'disable state'); call('reattach', () => processor.reattach());
        const mask = descriptor(processor, 'maskList');
        if (mode !== 'OFF') {
            check(mask.enumerable && mask.configurable && mask.get.name === 'get' && mask.get.length === 0 &&
                mask.set.name === 'set' && mask.set.length === 1, 'mask accessor descriptors');
            const originalRevision = descriptor(jsb.Node, '_inputOrderRevision'), originalMasks = descriptor(jsb.Node, '_inputMasks'), trace = [];
            let revision = Symbol('revision'), currentMasks = Symbol('masks');
            let throwRevision = false;
            try {
                define(jsb.Node, '_inputOrderRevision', { configurable: true, get() { trace.push('revision:callee'); return function () { check(this === jsb.Node && arguments.length === 0, 'revision receiver'); trace.push('revision'); if (throwRevision) throw sentinel; return revision; }; } });
                define(jsb.Node, '_inputMasks', { configurable: true, value(owner) { check(this === jsb.Node && owner === node, 'mask owner'); trace.push('masks'); return currentMasks; } });
                check(call('maskGet', () => processor.maskList) === currentMasks, 'mask raw result');
                check(call('maskCached', () => processor.maskList) === currentMasks, 'cached masks');
                call('maskSet', () => { processor.maskList = large; }); check(call('maskSetRead', () => processor.maskList) === large, 'mask raw write');
                cases.masks = trace.splice(0); revision = Symbol('next'); currentMasks = sentinel;
                check(call('maskRefresh', () => processor.maskList) === sentinel, 'mask revision refresh');
                throwRevision = true;
                check(attempt('maskRevisionError', () => mask.set.call(large, large)).error === sentinel, 'setter keeps raw revision exception');
                throwRevision = false;
                check(call('maskAfterRevisionError', () => mask.get.call(sentinel)) === large, 'setter publishes raw value before revision lookup');
                trace.length = 0;
                revision = -0;
                currentMasks = 'zero';
                check(call('maskNegativeZero', () => processor.maskList) === 'zero', 'first zero refreshes masks');
                revision = 0;
                currentMasks = 'changed';
                check(call('maskPositiveZero', () => processor.maskList) === 'zero', 'signed zeros share a revision');
                revision = NaN;
                check(call('maskNaNFirst', () => processor.maskList) === 'changed', 'NaN refreshes masks');
                currentMasks = 'changed again';
                check(call('maskNaNAgain', () => processor.maskList) === 'changed again' &&
                    trace.filter(entry => entry === 'masks').length === 3, 'NaN always refreshes masks');
            } finally { define(jsb.Node, '_inputOrderRevision', originalRevision); define(jsb.Node, '_inputMasks', originalMasks); }
        }
        cases.fields = Object.keys(processor).filter(name => name !== '__priority' && name !== 'cachedCameraPriority').sort();
        cases.views = true;
        const direct = call('constructProcessor', () => new ctor(node)); check(direct.node === node && Object.getPrototypeOf(direct) === ctor.prototype, 'direct constructor');
        check(attempt('constructorCall', () => ctor(node)).error instanceof TypeError, 'class call rejected');
        if (native) {
            const directorProperty = descriptor(jsb, 'Director');
            const trace = [];
            let first, lookups = 0, failMouse = false;
            const mouse = { get _bindPointerMouseState() {
                trace.push('mouse-get');
                return function (processor) {
                    check(this === mouse && arguments.length === 1 && processor.node === node, 'mouse binding receiver');
                    trace.push('mouse-call');
                    first = processor;
                    if (failMouse) throw sentinel;
                };
            } };
            const touch = { get _bindPointerTouchState() {
                trace.push('touch-get');
                return function (processor) {
                    check(this === touch && arguments.length === 1 && processor === first, 'touch binding receiver and identity');
                    trace.push('touch-call');
                };
            } };
            try {
                define(jsb, 'Director', { configurable: true, get() {
                    trace.push('director');
                    return lookups++ === 0 ? mouse : touch;
                } });
                Object.defineProperty = function (target, key, entry) {
                    if (key === 'maskList') {
                        check(this === Object && target === first && entry.get.name === 'get' && entry.set.name === 'set',
                            'mask descriptor publication');
                        trace.push('define');
                    }
                    return Reflect.apply(define, this, [target, key, entry]);
                };
                const wired = call('processorPointerState', () => new ctor(node));
                check(wired === first && trace.join() === 'director,mouse-get,mouse-call,director,touch-get,touch-call,define',
                    'pointer state binding and descriptor order');
                cases.pointerStateOrder = trace.splice(0);
                lookups = 0;
                failMouse = true;
                check(attempt('processorPointerBindingError', () => new ctor(node)).error === sentinel &&
                    trace.join() === 'director,mouse-get,mouse-call' && !descriptor(first, 'maskList').get,
                    'mouse error stops touch binding and mask publication');
            } finally {
                Object.defineProperty = define;
                define(jsb, 'Director', directorProperty);
            }
        }
        function NewTarget() {}
        NewTarget.prototype = Object.create(ctor.prototype);
        let prototypeReads = 0;
        const target = new Proxy(NewTarget, { get(value, name, receiver) { if (name === 'prototype') ++prototypeReads; return Reflect.get(value, name, receiver); } });
        const derived = call('newTarget', () => Reflect.construct(ctor, [node, { [Symbol.iterator]() { throw sentinel; } }], target));
        check(Object.getPrototypeOf(derived) === NewTarget.prototype && prototypeReads === 1 && derived.node === node, 'newTarget and ignored argument');
        if (native) {
            cases.processorConstructorKeys = Reflect.ownKeys(ctor).map(String);
            cases.processorPrototypeKeys = Reflect.ownKeys(ctor.prototype).map(String);
            const declared = descriptor(ctor.prototype, 'constructor');
            check(declared.value === ctor && declared.writable && !declared.enumerable && declared.configurable &&
                Object.getPrototypeOf(ctor.prototype) === shared.prototype, 'processor constructor back-reference');
            let reads = 0;
            const nonObjectPrototype = new Proxy(function () {}, { get(value, property, receiver) {
                if (property === 'prototype') { ++reads; return null; }
                return Reflect.get(value, property, receiver);
            } });
            const ordinary = call('processorDefaultPrototype', () => Reflect.construct(ctor, [node], nonObjectPrototype));
            check(Object.getPrototypeOf(ordinary) === Object.prototype && ordinary._node === node &&
                ordinary.cachedCameraPriority === 0 && reads === 1, 'non-object newTarget prototype falls back to Object.prototype');
            const throwingTarget = new Proxy(function () {}, { get(value, property, receiver) {
                if (property === 'prototype') throw sentinel;
                return Reflect.get(value, property, receiver);
            } });
            check(attempt('processorNewTargetError', () => Reflect.construct(ctor, [node], throwingTarget)).error === sentinel,
                'newTarget lookup throws original error');
        }
        const oldClaim = descriptor(ctor.prototype, 'claimedTouchIdList');
        try { define(ctor.prototype, 'claimedTouchIdList', { configurable: true, set() { throw sentinel; } }); check(attempt('fieldSetterError', () => new ctor(node)).error === sentinel, 'raw field setter error'); }
        finally { if (oldClaim) define(ctor.prototype, 'claimedTouchIdList', oldClaim); else delete ctor.prototype.claimedTouchIdList; }
        const parent = Object.getPrototypeOf(ctor);
        const parentTrace = [];
        function UserParent(owner) { check(owner === node && arguments.length === 1, 'super arguments'); parentTrace.push(new.target); this._node = owner; }
        try { Object.setPrototypeOf(ctor, UserParent); const value = call('actualSuper', () => new ctor(node)); check(parentTrace[0] === ctor && value.node === node, 'actual super and newTarget'); }
        finally { Object.setPrototypeOf(ctor, parent); }
        if (native) {
            function RawParent(owner) {
                check(new.target === ctor && arguments.length === 1 && owner === large, 'actual super receives wide argument');
                this._node = node;
            }
            try {
                Object.setPrototypeOf(ctor, RawParent);
                check(call('processorRawSuper', () => new ctor(large)).node === node, 'result of actual super constructor');
            } finally { Object.setPrototypeOf(ctor, parent); }
        }
        cases.constructor = true;
        const vectorParent = Object.getPrototypeOf(cc.Vec3); let vectorParents = 0;
        function VectorParent() { ++vectorParents; check(new.target === cc.Vec3 && arguments.length === 0, 'math parent newTarget'); }
        try { Object.setPrototypeOf(cc.Vec3, VectorParent); const custom = fresh(); call('mathSuper', () => custom._lpos); check(vectorParents === 3, 'actual Vec3 parent'); }
        finally { Object.setPrototypeOf(cc.Vec3, vectorParent); }
        if (mode !== 'OFF') {
            const broken = nativeNodeShellProbe(true); nodes.push(broken); const remember = descriptor(cc.Node.prototype, '_rememberShellProcessor');
            try { define(cc.Node.prototype, '_rememberShellProcessor', { configurable: true, get() { throw sentinel; } }); check(attempt('initializationError', () => broken._eventProcessor).error === sentinel, 'raw initialization error'); }
            finally { define(cc.Node.prototype, '_rememberShellProcessor', remember); }
            check(broken._eventProcessor && broken._uiProps === null && broken._lpos === null, 'partial initialization ordering');
            const defined = Object.defineProperty, defineTrace = [];
            try {
                Object.defineProperty = function (target, name, desc) { defineTrace.push(name); return Reflect.apply(defined, this, [target, name, desc]); };
                const value = nativeNodeShellProbe(true); nodes.push(value);
                call('actualDefine', () => value._eventProcessor);
                check(defineTrace.slice(0, 10).join() === '_eventProcessor,_uiProps,_lpos,_lrot,_lscale,_euler,_sharedUint32Arr,_sharedInt32Arr,_sharedUint8Arr,_sharedFloat32Arr' && defineTrace.includes('maskList') && defineTrace.includes('uiTransformComp'), 'actual descriptor callee/order');
            } finally { Object.defineProperty = defined; }
            const axis = descriptor(cc.Vec3.prototype, 'x');
            try {
                define(cc.Vec3.prototype, 'x', { configurable: true, set() { throw sentinel; } });
                const value = nativeNodeShellProbe(true); nodes.push(value);
                check(attempt('mathFieldError', () => value._lpos).error === sentinel, 'raw math setter exception');
            } finally { if (axis) define(cc.Vec3.prototype, 'x', axis); else delete cc.Vec3.prototype.x; }
            const iterate = Array.prototype[Symbol.iterator], iteratorTrace = [];
            try {
                Array.prototype[Symbol.iterator] = function () {
                    if (this.length !== 3 || this[0] !== '_lpos' || !Array.isArray(this[1])) return Reflect.apply(iterate, this, []);
                    const tuple = this; let index = 0;
                    return { next() { return { done: index === 3, value: tuple[index++] }; }, return() { iteratorTrace.push('return'); throw sentinel; } };
                };
                const value = nativeNodeShellProbe(true); nodes.push(value);
                check(attempt('tupleCloseError', () => value._lpos).error === sentinel && iteratorTrace.join() === 'return', 'raw tuple IteratorClose exception');
            } finally { Array.prototype[Symbol.iterator] = iterate; }
            for (const field of ['next', 'done']) {
                try {
                    Array.prototype[Symbol.iterator] = function () {
                        if (this[0] !== '_eventProcessor') return Reflect.apply(iterate, this, []);
                        if (field === 'next') return { get next() { throw sentinel; } };
                        return { next() { return { get done() { throw sentinel; } }; } };
                    };
                    const value = nativeNodeShellProbe(true); nodes.push(value);
                    check(attempt('iteratorGetter:' + field, () => value._eventProcessor).error === sentinel, 'raw iterator getter exception');
                } finally { Array.prototype[Symbol.iterator] = iterate; }
            }
            const forEach = Array.prototype.forEach, indexTrace = []; let coordinate = 1;
            const index = { [Symbol.toPrimitive](hint) { indexTrace.push(hint); return coordinate; } };
            let indexed;
            try {
                Array.prototype.forEach = function (callback, receiver) {
                    if (this.length !== 3 || this[0] !== 'x' || this[1] !== 'y' || this[2] !== 'z') return Reflect.apply(forEach, this, [callback, receiver]);
                    callback(this[0], index); callback(this[1], 1); callback(this[2], 2);
                };
                indexed = nativeNodeShellProbe(true); nodes.push(indexed);
                call('actualForEach', () => indexed._lpos);
            } finally { Array.prototype.forEach = forEach; }
            mutateNativeNodeTransform(indexed);
            check(call('coordinateIndex', () => indexed._lpos.x) === 8, 'captured dynamic coordinate index');
            coordinate = 2; check(call('coordinateIndexNext', () => indexed._lpos.x) === 9 && indexTrace.join() === 'default,default', 'coordinate addition hint/order');
            cases.adapters = true;
        }
        call('destroyProcessor', () => processor.destroy());
        nodes.forEach(value => value._destroyImmediate());
        check(pos.x === 1.25 && rot.w === 1, 'retained transform storage');
        driver.action = driver.result = null;
        let weakNode, weakProcessor, weakView;
        (() => { const value = new cc.Node('runtime cycle'), p = value._eventProcessor, view = value._lpos; weakNode = new WeakRef(value); weakProcessor = new WeakRef(p); weakView = new WeakRef(view); })();
        for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
        const collected = !weakNode.deref() && !weakProcessor.deref() && !weakView.deref(); if (mode !== 'OFF') check(collected, 'runtime cycle collection');
        if (override) check(writes > 0, 'prototype setter observed');
        if (priority) define(shared.prototype, 'cachedCameraPriority', priority); else if (override) delete shared.prototype.cachedCameraPriority;
        const id = restarted ? 1 : 0;
        jsb.fileUtils.writeStringToFile(JSON.stringify({ mode, override, cases, constructorNative: native, shapes, collected, observations, lazy: !!lazy, portable: mode === 'OFF' }), marker + '.' + id + '.json');
        console.log('NODE_RUNTIME ' + JSON.stringify({ id }));
        if (restart && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
