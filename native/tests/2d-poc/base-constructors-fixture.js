function installBaseConstructorsObserver(override) {
    const original = jsb.Node._installNativeShell, state = globalThis.__baseConstructors = { reads: 0, probed: false };
    if (original?.length !== 5) return;
    const wrapped = function (...args) {
        const setup = args[1]?.baseConstructor;
        if (setup && !setup.idGenerator && override) {
            const values = new WeakMap();
            Object.defineProperty(setup.type.prototype, '_priority', { configurable: true,
                get() { ++state.reads; return values.get(this); }, set(value) { values.set(this, value); },
            });
        }
        const reads = state.reads, result = Reflect.apply(original, this, args); state.probed ||= reads !== state.reads; return result;
    };
    Object.defineProperty(wrapped, 'length', { value: original.length }); jsb.Node._installNativeShell = wrapped;
}
function installBaseConstructorsFixture(cc, mode, override) {
    const { director, DirectorEvent: E, System } = cc, ID = cc.js.IDGenerator, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Base constructors'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('BASE_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        director.pause();
        const check = (value, message) => { if (!value) throw Error(message); }, equal = (a, b, message) => check(JSON.stringify(a) === JSON.stringify(b), message + ' actual=' + JSON.stringify(a));
        const source = value => Function.prototype.toString.call(value).includes('[native code]'), state = globalThis.__baseConstructors;
        const observations = [], cases = {}, weak = [], sentinel = Symbol('constructor error'), order = [];
        cases.native = source(System); check(cases.native === (mode === 'ON') && source(ID) === cases.native, 'native public constructors');
        check(System.name === 'System' && System.length === 0 && ID.name === 'IDGenerator' && ID.length === 1, 'constructor names and lengths');
        check(System.prototype.constructor === System && ID.prototype.constructor === ID && ID.global instanceof ID, 'public prototype and global identity');
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { driver.action = action; observations.push(name); check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const result = attempt(name, action); if (result.threw) throw result.error; return result.value; };
        const replace = (owner, name, descriptor, action) => { const old = Object.getOwnPropertyDescriptor(owner, name); Object.defineProperty(owner, name, { configurable: true, ...descriptor }); try { return action(); } finally { if (old) Object.defineProperty(owner, name, old); else delete owner[name]; } };
        const systemDefaults = value => check(value._id === '' && value._priority === 0 && value._executeInEditMode === false, 'system defaults');
        let value = call('systemDefault', () => new System('ignored')); systemDefaults(value); check(value instanceof System, 'system prototype'); weak.push(new WeakRef(value)); value = null;
        let failed = attempt('systemCall', () => System()); check(failed.threw && failed.error instanceof TypeError, 'system requires new');
        class DerivedSystem extends System { constructor() { super(); this.user = true; } }
        value = call('systemDerived', () => new DerivedSystem()); systemDefaults(value); check(value.user && value.constructor === DerivedSystem && value instanceof System, 'system derived identity'); weak.push(new WeakRef(value), new WeakRef(DerivedSystem)); value = null;
        const prototype = { marker: true }, newTarget = new Proxy(function () {}, { get(target, key, receiver) { if (key === 'prototype') { order.push('prototype'); return prototype; } return Reflect.get(target, key, receiver); } });
        value = call('systemNewTarget', () => Reflect.construct(System, [], newTarget)); check(Object.getPrototypeOf(value) === prototype, 'system custom prototype'); systemDefaults(value); equal(order.splice(0), ['prototype'], 'prototype read once'); weak.push(new WeakRef(value)); value = null;
        const bound = (function () {}).bind(null); value = call('systemFallbackPrototype', () => Reflect.construct(System, [], bound)); check(Object.getPrototypeOf(value) === Object.prototype, 'realm fallback prototype'); systemDefaults(value); weak.push(new WeakRef(value)); value = null;
        const brokenTarget = new Proxy(function () {}, { get(target, key, receiver) { if (key === 'prototype') throw sentinel; return Reflect.get(target, key, receiver); } });
        failed = attempt('systemPrototypeError', () => Reflect.construct(System, [], brokenTarget)); check(failed.threw && failed.error === sentinel, 'raw prototype getter error');
        const parent = Object.getPrototypeOf(System); Object.setPrototypeOf(System, function () { throw sentinel; });
        try { value = call('systemForeignParent', () => new System()); systemDefaults(value); weak.push(new WeakRef(value)); value = null; } finally { Object.setPrototypeOf(System, parent); }
        let escaped;
        replace(System.prototype, '_id', { set(id) { escaped = this; order.push('id:' + id); } }, () => replace(System.prototype, '_priority', { value: 7, writable: false }, () => {
            failed = attempt('systemPartialWrite', () => new System()); check(failed.threw && failed.error instanceof TypeError && escaped && !Object.hasOwn(escaped, '_executeInEditMode'), 'system partial write'); equal(order.splice(0), ['id:'], 'system write order'); weak.push(new WeakRef(escaped)); escaped = null;
        }));
        replace(System.prototype, '_id', { set() { throw sentinel; } }, () => { failed = attempt('systemSetterError', () => new System()); check(failed.threw && failed.error === sentinel, 'raw system setter error'); });
        replace(Math, 'random', { value() { check(this === Math && arguments.length === 0, 'random receiver and arity'); return 0.5; } }, () => {
            value = call('idDefault', () => new ID()); check(value.id === 499 && value.prefix === '', 'id default'); weak.push(new WeakRef(value)); value = null;
            value = call('idCategory', () => new ID('Node')); check(value.id === 499 && value.prefix === 'Node.' && value.getNewId() === 'Node.500', 'id category and native next id'); weak.push(new WeakRef(value)); value = null;
            failed = attempt('idCall', () => ID('ignored')); check(failed.threw && failed.error instanceof TypeError, 'id requires new');
            class DerivedID extends ID { constructor() { super('User'); this.user = true; } }
            value = call('idDerived', () => new DerivedID()); check(value.id === 499 && value.prefix === 'User.' && value.user && value instanceof ID && value.constructor === DerivedID, 'id derived'); weak.push(new WeakRef(value), new WeakRef(DerivedID)); value = null;
            value = call('idNewTarget', () => Reflect.construct(ID, ['Other'], newTarget)); check(Object.getPrototypeOf(value) === prototype && value.id === 499 && value.prefix === 'Other.', 'id newTarget'); equal(order.splice(0), ['prototype'], 'id prototype once'); weak.push(new WeakRef(value)); value = null;
            let reads = 0;
            replace(Array.prototype, '0', { get() { ++reads; return 'poison'; } }, () => { value = call('idMissingArgument', () => new ID()); }); check(value.prefix === '' && reads === 0, 'missing argument must not read array prototype'); weak.push(new WeakRef(value)); value = null;
            for (const category of [false, 0, 0n, null, undefined, '', 12, 3n]) {
                value = call('idCategoryCorpus' + observations.length, () => new ID(category)); check(value.prefix === (category ? category + '.' : ''), 'category primitive corpus'); weak.push(new WeakRef(value)); value = null;
            }
            failed = attempt('idSymbolCategory', () => new ID(sentinel)); check(failed.threw && failed.error instanceof TypeError, 'symbol category error');
            const parent = Object.getPrototypeOf(ID); Object.setPrototypeOf(ID, function () { throw sentinel; });
            try { value = call('idForeignParent', () => new ID('base')); check(value.prefix === 'base.' && value.id === 499, 'id base ignores replacement parent'); weak.push(new WeakRef(value)); value = null; } finally { Object.setPrototypeOf(ID, parent); }
            replace(ID.prototype, 'id', { set(id) { escaped = this; order.push('id:' + id); } }, () => {
                const category = { [Symbol.toPrimitive](hint) { check(hint === 'default', 'category conversion hint'); order.push('category'); throw sentinel; } };
                failed = attempt('idPartialWrite', () => new ID(category)); check(failed.threw && failed.error === sentinel && escaped && !Object.hasOwn(escaped, 'prefix'), 'id partial category error'); equal(order.splice(0), ['id:499', 'category'], 'id before category'); weak.push(new WeakRef(escaped)); escaped = null;
            });
        });
        for (const random of [0, -0, -0.5, 1, NaN, Infinity, -Infinity, 4294967296]) replace(Math, 'random', { value: () => random }, () => {
            value = call('idRandomCorpus' + observations.length, () => new ID()); check(value.id === (0 | (random * 998)) && value.prefix === '', 'random conversion corpus'); weak.push(new WeakRef(value)); value = null;
        });
        for (const random of [sentinel, 1n]) replace(Math, 'random', { value: () => random }, () => { failed = attempt('idRandomTypeError' + observations.length, () => new ID()); check(failed.threw && failed.error instanceof TypeError, 'random ToNumeric failure'); });
        replace(Math, 'random', { value() { throw sentinel; } }, () => { failed = attempt('idRandomError', () => new ID()); check(failed.threw && failed.error === sentinel, 'raw random error'); });
        let randomReads = 0;
        const randomValue = { [Symbol.toPrimitive](hint) { check(hint === 'number', 'numeric hint'); order.push('numeric'); return 0.5; } };
        replace(Math, 'random', { get() { ++randomReads; order.push('random-get'); return function () { check(this === Math, 'actual random receiver'); order.push('random-call'); return randomValue; }; } }, () => {
            const category = { [Symbol.toPrimitive](hint) { check(hint === 'default', 'prefix hint'); order.push('prefix'); return 'custom'; } };
            value = call('idActualRandomGetter', () => new ID(category)); check(value.id === 499 && value.prefix === 'custom.' && randomReads === 1, 'actual random getter'); equal(order.splice(0), ['random-get', 'random-call', 'numeric', 'prefix'], 'getter and coercion order'); weak.push(new WeakRef(value)); value = null;
        });
        check(!state.probed, 'no eager prototype getter'); if (override && mode !== 'OLD') check(state.reads > 0, 'actual system field getter');
        cases.behavior = true; driver.action = driver.result = null; escaped = value = failed = null; director.resume();
        const marker = jsb.fileUtils.getWritablePath() + 'base-constructors-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        finish({ mode, override, cases, observations }, weak, marker, restarted);
    }
    function finish(result, weak, marker, restarted) {
        setTimeout(async () => {
            try {
                for (let i = 0; i < 5; ++i) { await new Promise(resolve => director.once(E.END_FRAME, resolve)); jsb.garbageCollect(); }
                const retained = weak.flatMap((value, index) => value.deref() ? [index] : []); if (retained.length) throw Error('constructor collection indexes=' + retained.join());
                result.collected = true; const id = restarted ? 1 : 0;
                jsb.fileUtils.writeStringToFile(JSON.stringify(result), marker + '.' + id + '.json'); console.log('BASE_CONSTRUCTORS ' + JSON.stringify({ id }));
                if (mode === 'ON' && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
            } catch (error) { console.error('BASE_CONSTRUCTORS_FAILED ' + error.stack); cc.game.end(); }
        }, 0);
    }
}
