function installPublicClassQueriesFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('Public Native class queries'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('PUBLIC_QUERIES_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); };
        const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected), message + ': ' + JSON.stringify(actual));
        const native = mode === 'ON', observations = [], results = [], trace = [];
        const marker = jsb.fileUtils.getWritablePath() + 'public-queries-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        director.pause();
        class Receiver extends cc.Component {}
        cc._decorator.ccclass('PublicQueryReceiver')(Receiver);
        const host = new cc.Node('query receiver'); director.getScene().addChild(host); const receiver = host.addComponent(Receiver);
        const id = cc.js.getClassId(Receiver), driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { error, threw: true }; } } };
        check(cc.isValid === cc.cclegacy.isValid, 'public validity identity');
        for (const name of ['getClassById', 'getClassByName', 'getClassId', 'getClassName'])
            check(cc.js[name] === cc.cclegacy.js[name] && cc.js[name] === cc.js.js[name], 'public query identity ' + name);
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const call = (name, action) => { const value = attempt(name, action); if (value.threw) throw value.error; return value.value; };
        const encode = value => value === undefined ? 'undefined' : value === Receiver ? 'Receiver' : typeof value === 'symbol' ? 'symbol' : value;
        const values = [undefined, null, false, true, 0, '', 'text', Symbol('value'), 1n, {}, { _objFlags: 1 }, { _objFlags: 4 }, { _objFlags: 5 }, Object.assign(function () {}, { _objFlags: 1 })];
        for (let i = 0; i < values.length; ++i) {
            const result = call('valid-' + i, () => [cc.isValid(values[i]), cc.isValid(values[i], true), cc.cclegacy.isValid(values[i], true)]);
            results.push(result);
        }
        let flagReads = 0;
        const flags = { get _objFlags() { trace.push(['flags', ++flagReads]); return 4; } };
        equal(call('valid-getter', () => [cc.isValid(flags), cc.isValid(flags, true)]), [true, false], 'strict getter validity');
        check(flagReads === 2, 'flags read count');
        const failure = Symbol('query failure');
        const throwing = { get _objFlags() { throw failure; } };
        check(attempt('valid-throw', () => cc.isValid(throwing)).error === failure, 'validity raw exception');
        results.push(attempt('valid-bigint-flags', () => cc.isValid({ _objFlags: 1n })).error?.name);
        for (const [name, argument] of [['getClassById', id], ['getClassByName', 'PublicQueryReceiver'], ['getClassId', Receiver], ['getClassId', receiver], ['getClassName', Receiver], ['getClassName', receiver]])
            results.push(encode(call(name + '-' + results.length, () => cc.js[name](argument))));
        results.push(encode(call('missing-id', () => cc.js.getClassById('missing-public-query'))));
        const key = { [Symbol.toPrimitive](hint) { trace.push(['key', hint]); return id; } };
        check(call('object-key', () => cc.js.getClassById(key)) === Receiver, 'class key conversion');
        function Lookup() {}
        Object.defineProperty(Lookup.prototype, '__cid__', { configurable: true, get() { trace.push(['id']); return 'lookup-id'; } });
        const callable = new Proxy(Lookup, { get(owner, name, value) { if (name === 'prototype') trace.push(['prototype']); return Reflect.get(owner, name, value); } });
        results.push(call('proxy-id', () => cc.js.getClassId(callable)));
        Object.defineProperty(Lookup.prototype, '__classname__', { configurable: true, get() { trace.push(['class-name']); return 'LookupName'; } });
        results.push(call('proxy-name', () => cc.js.getClassName(callable)));
        let reads = 0;
        const chain = { get constructor() { trace.push(['constructor', ++reads]); return reads < 3 ? chain : Receiver; } };
        results.push(call('constructor-chain', () => cc.js.getClassName(chain))); check(reads === 4, 'constructor getter chain');
        function Anonymous() {}
        Object.defineProperty(Anonymous, 'name', { configurable: true, value: '' });
        Anonymous.toString = function () { trace.push(['toString']); return '[object FoundType]'; };
        results.push(call('name-regex-object', () => cc.js.getClassName(Anonymous)));
        Anonymous.toString = function () { trace.push(['toString-function']); return 'function NamedType () {}'; };
        results.push(call('name-regex-function', () => cc.js.getClassName(Anonymous)));
        const exec = RegExp.prototype.exec;
        try {
            RegExp.prototype.exec = function () { trace.push(['exec']); return ['match', 'OverriddenName']; };
            results.push(call('name-regex-override', () => cc.js.getClassName(Anonymous)));
        } finally { RegExp.prototype.exec = exec; }
        Object.defineProperty(Anonymous, 'toString', { configurable: true, get() { throw failure; } });
        check(attempt('name-throw', () => cc.js.getClassName(Anonymous)).error === failure, 'class name raw exception');
        const functions = {};
        for (const [name, fn, length] of [['getClassById', cc.js.getClassById, 1], ['getClassByName', cc.js.getClassByName, 1],
            ['getClassId', cc.js.getClassId, 2], ['getClassName', cc.js.getClassName, 1], ['isValid', cc.isValid, 2]]) {
            check(fn.name === name && fn.length === length, 'function signature ' + name);
            check(fn.prototype.constructor === fn, 'function prototype identity ' + name);
            functions[name] = Object.fromEntries(Reflect.ownKeys(fn).map(key => { const descriptor = Object.getOwnPropertyDescriptor(fn, key); return [String(key), { configurable: descriptor.configurable, enumerable: descriptor.enumerable, writable: descriptor.writable }]; }));
            if (name === 'getClassById') check(call('new-' + name, () => new fn(id)) === Receiver, 'constructor object result');
            else {
                const value = call('new-' + name, () => new fn(name === 'isValid' ? {} : Receiver));
                check(value instanceof fn && Object.getPrototypeOf(value) === fn.prototype, 'constructor primitive result ' + name);
            }
        }
        results.push({ functions, trace });
        call('destroy-request', () => host.destroy());
        equal(call('destroy-validity', () => [cc.isValid(host), cc.isValid(host, true)]), [true, false], 'deferred destroy flags');
        host._destroyImmediate();
        results.push(call('destroyed-validity', () => [cc.isValid(host), cc.isValid(host, true)]));
        const policy = [];
        if (native) {
            const queries = jsb.Node._installNativeShell(undefined, { classQueryExports: { ids: cc.js._idToClass, names: cc.js._nameToClass, filterTemp: true } });
            function Temporary() {}
            for (const value of ['TmpCId..12', 'stable-id', 13]) {
                Object.defineProperty(Temporary.prototype, '__cid__', { configurable: true, value });
                policy.push(call('temp-policy-' + policy.length, () => queries.getClassId(Temporary, false)));
            }
            equal(policy, ['', 'stable-id', ''], 'forced development temp id policy');
        }
        director.resume();
        console.log('PUBLIC_QUERIES ' + JSON.stringify({ native, restarted, observations, results, policy }));
        if (native && !restarted) { jsb.fileUtils.writeStringToFile('1', marker); director.once(E.END_FRAME, () => __restartVM()); }
        else cc.game.end();
    }
}
