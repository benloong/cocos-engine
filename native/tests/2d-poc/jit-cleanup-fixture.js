function installJitCleanupFixture(cc, mode) {
    const { director, DirectorEvent: E } = cc, load = director.loadScene;
    director.loadScene = function (_name, launched, unloaded) {
        director.loadScene = load; director.runSceneImmediate(new cc.Scene('JIT exception cleanup'), unloaded, launched);
        setTimeout(() => run().catch(error => { console.error('JIT_CLEANUP_FAILED ' + error.stack); cc.game.end(); }), 250); return true;
    };
    async function run() {
        const check = (value, message) => { if (!value) throw Error(message); }, failure = Symbol('compile failure');
        const observations = [], cases = [], mark = jsb.fileUtils.getWritablePath() + 'jit-cleanup-restarted', restarted = jsb.fileUtils.isFileExist(mark); director.pause();
        const driver = { invoke() { try { this.result = { value: this.action() }; } catch (error) { this.result = { threw: true, error }; } } };
        const attempt = (name, action) => { observations.push(name); driver.action = action; check(runNativePointerCallback(driver, 'invoke', [], driver), name); return driver.result; };
        const asset = new cc.Prefab(), shared = { value: 17 }; shared.self = shared;
        const root = { first: shared, second: shared, get failure() { throw failure; } }; asset.data = root;
        const first = attempt('first-compile-fails', () => asset.compileCreateFunction()); check(first.threw && first.error === failure, 'original compile exception');
        cases.push({ name: 'first-cleanup', rootClean: !root._iN$t, sharedClean: !shared._iN$t });
        delete root.failure;
        const second = attempt('compile-after-failure', () => { asset.compileCreateFunction(); return asset._doInstantiate(); });
        cases.push({ name: 'recovery', error: second.threw ? second.error.name + ': ' + second.error.message : null,
            aliases: !second.threw && second.value.first === second.value.second, cycle: !second.threw && second.value.first.self === second.value.first,
            detached: !second.threw && second.value !== root && second.value.first !== shared, value: !second.threw && second.value.first.value === 17 });
        // Remove stale baseline markers before independent scenarios.
        root._iN$t = shared._iN$t = null;
        for (let index = 0; index < 4; ++index) {
            Object.defineProperty(root, 'failure', { configurable: true, enumerable: true, get() { throw failure; } });
            const result = attempt('repeat-failure-' + index, () => asset.compileCreateFunction()); check(result.error === failure, 'repeat raw exception');
            cases.push({ name: 'repeat-cleanup-' + index, clean: !root._iN$t && !shared._iN$t });
            delete root.failure;
            if (root._iN$t || shared._iN$t) root._iN$t = shared._iN$t = null;
            const copied = attempt('independent-copy-' + index, () => { asset.compileCreateFunction(); return asset._doInstantiate(); });
            check(!copied.threw && copied.value.first === copied.value.second && copied.value.first.self === copied.value.first, 'independent topology');
        }
        if (mode === 'OFF') {
            const original = globalThis.Function;
            globalThis.Function = new Proxy(original, { apply(target, receiver, args) { if (args[0] === 'O' && args[1] === 'F') throw failure; return Reflect.apply(target, receiver, args); } });
            try { check(attempt('code-generation-fails', () => asset.compileCreateFunction()).error === failure, 'raw code generation error');
                cases.push({ name: 'code-generation-cleanup', clean: !root._iN$t && !shared._iN$t });
            } finally { globalThis.Function = original; }
            const retried = attempt('copy-after-code-generation-error', () => { asset.compileCreateFunction(); return asset._doInstantiate(); });
            cases.push({ name: 'code-generation-recovery', copied: !retried.threw && retried.value.first.self === retried.value.first });
            root._iN$t = shared._iN$t = null;
        }
        const coordinate = () => { throw failure; }, vector = new cc.Vec3(1, 2, 3); vector.x = coordinate;
        asset.data = { vector };
        const functionCopy = attempt('function-coordinate', () => { asset.compileCreateFunction(); return asset._doInstantiate(); });
        cases.push({ name: 'function-coordinate', copied: !functionCopy.threw, identity: !functionCopy.threw && functionCopy.value.vector.x === coordinate,
            coordinates: !functionCopy.threw && functionCopy.value.vector.y === 2 && functionCopy.value.vector.z === 3 });
        if (mode === 'OFF') {
            const original = cc.cclegacy.Class.getNewValueTypeCode, trace = [];
            cc.cclegacy.Class.getNewValueTypeCode = function (value) { trace.push(this === cc.cclegacy.Class && value === vector); return 'new cc.Vec3(91,92,93)'; };
            try { const value = attempt('value-type-helper-override', () => { asset.compileCreateFunction(); return asset._doInstantiate(); });
                check(!value.threw && value.value.vector.x === 91 && trace[0], 'custom value type helper');
            } finally { cc.cclegacy.Class.getNewValueTypeCode = original; }
        }
        asset.data = root; attempt('restore-root', () => asset.compileCreateFunction());
        jsb.garbageCollect(); const afterGC = attempt('after-gc', () => asset._doInstantiate()); check(!afterGC.threw && afterGC.value.first.value === 17, 'copy after GC');
        asset.destroy(); director.resume(); const sampleFile = jsb.fileUtils.getWritablePath() + (restarted ? 'restarted.json' : 'first.json');
        jsb.fileUtils.writeStringToFile(JSON.stringify({ restarted, observations, cases }), sampleFile); console.log('JIT_CLEANUP ' + JSON.stringify({ sampleFile }));
        if (!restarted) { jsb.fileUtils.writeStringToFile('1', mark); director.once(E.END_FRAME, () => __restartVM()); } else cc.game.end();
    }
}
