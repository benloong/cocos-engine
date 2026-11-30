'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const record = JSON.parse(fs.readFileSync(path.join(root, 'docs/acceptance/native-2d-20261130/native-prefab-transform-members-checkpoint.json')));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for (const entry of [...record.sources, ...record.evidence]) assert.equal(hash(path.resolve(root, entry.path)), entry.sha256, entry.path);
const phase = path.join(root, record.directory), report = name => JSON.parse(fs.readFileSync(path.join(phase, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const tests = ['cc2d_prefab_core', 'cc2d_node_clone_core', 'cc2d_component_model', 'cc2d_node_lifetime'];
for (const mode of ['OFF', 'ON']) {
    const folder = path.join(phase, 'core-' + mode), read = name => fs.readFileSync(path.join(folder, name), 'utf8');
    const build = JSON.parse(read('build-result.json').replace(/^\uFEFF/, ''));
    assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    for (const source of build.sources) assert.equal(hash(path.join(root, source.path)), source.sha256);
    for (const flag of ['CC_NATIVE_COMPONENT_API', 'CC_NATIVE_DIRECTOR']) assert.match(read('CMakeCache.txt'), new RegExp('^' + flag + ':BOOL=' + mode + '$', 'm'));
    const units = [...read('build.ninja').matchAll(/^build ([^\r\n]+): CXX_COMPILER[^\r\n]*\r?\n((?:[ \t]+[^\r\n]*\r?\n)*)/gm)];
    let engine = 0, consumers = 0, directorUnits = 0;
    for (const [, name, block] of units) {
        const target = name.replaceAll('\\', '/'), consumer = tests.some(test => target.includes('CMakeFiles/' + test + '.dir/'));
        if (!consumer && !target.includes('CMakeFiles/cocos_engine.dir/')) continue;
        const definitions = /^  DEFINES = (.*)$/m.exec(block)?.[1] || '';
        assert.equal(/(?:^|\s)-DCC_NATIVE_COMPONENT_API=1(?:\s|$)/.test(definitions), mode === 'ON', target);
        if (/(?:^|\/)(?:NativeNodeRuntime|jsb_scene_manual|EventDispatcher)\.cpp\.obj$/.test(target)) {
            assert.equal(/(?:^|\s)-DCC_NATIVE_DIRECTOR=1(?:\s|$)/.test(definitions), mode === 'ON', target); ++directorUnits;
        }
        if (consumer) ++consumers; else ++engine;
    }
    assert.equal(consumers, tests.length); assert.ok(engine > 400); assert.equal(directorUnits, 3);
    const results = JSON.parse(read('results.json').replace(/^\uFEFF/, '')); assert.equal(results.length, tests.length);
    for (const test of tests) assert.equal(results.find(row => row.test === test)?.exitCode, 0, mode + ' ' + test);
    assert.match(read('cc2d_prefab_core.log'), /PREFAB_CORE_VERIFIED cycles=50 vm=false cachePolicies=3 cacheCycles=150 scriptCacheCycles=50 defaultPatches=2 redirectCycles=50 orderedCycles=50 nativeFieldCycles=50 componentFieldCycles=50 cacheBackendCycles=50 transformMemberCycles=50/);
    assert.match(read('cc2d_node_clone_core.log'), /NODE_CLONE_CORE_VERIFIED cycles=50 vm=false/);
    assert.match(read('cc2d_component_model.log'), new RegExp('COMPONENT_MODEL_VERIFIED cycles=100 mode=' + mode + ' vm=false'));
    assert.match(read('cc2d_node_lifetime.log'), /NODE_LIFETIME_VERIFIED cycles=100 vm=false/);
}
const order = report('order-ON'), beforeOrder = report('order-before');
assert.deepEqual(order.samples, beforeOrder.samples); assert.equal(order.records.length, 16); assert.equal(order.samples.length, 2);
assert.deepEqual(report('order-release-ON').samples, order.samples);
for (const sample of order.samples) {
    assert.deepEqual(sample.results.map(row => row.test), ['normal', 'gc', 'construct', 'assign', 'recover', 'reentrant']);
    for (const row of sample.results.slice(0, 5)) assert.equal(row.created, 1);
    assert.equal(sample.results.at(-1).success, true);
}
const fields = report('fields-ON'), beforeFields = report('fields-before');
assert.deepEqual(fields.samples, beforeFields.samples); assert.equal(fields.records.length, 28); assert.equal(fields.samples.length, 2);
assert.deepEqual(report('fields-release-ON').samples, fields.samples);
assert.equal(fields.records.reduce((count, row) => count + row.nativeWrites.length, 0), 112);
for (const row of fields.records) {
    const expected = row.operation === 'compile' ? [] : row.operation.endsWith('-error') ? [1] : row.operation === 'data-skew' ? [1,2,3,4,6] : ['normal','gc','recover'].includes(row.operation) ? [1,2,3,4,5,6] : [1,2,4,5,6];
    assert.deepEqual(row.nativeWrites.slice().sort((a,b)=>a-b), expected, row.operation);
}
const components = report('components-ON'), beforeComponents = report('components-before');
assert.deepEqual(components.samples, beforeComponents.samples); assert.equal(components.records.length, 38); assert.equal(components.samples.length, 2);
assert.deepEqual(report('components-release-ON').samples, components.samples);
assert.equal(components.records.reduce((count,row)=>count+row.nativeWrites.length,0),98);
for (const row of components.records) {
    const expected = ['compile','constructor-error','flags-error'].includes(row.operation) ? [] : row.operation === 'native-types' ? Array(14).fill([7,8]).flat().sort((a,b)=>a-b) : ['normal','gc','recover','mounted','mounted-error','mounted-report'].includes(row.operation) ? [7,8] : row.operation === 'own-flags' ? [7] : [8];
    assert.deepEqual(row.nativeWrites.slice().sort((a,b)=>a-b),expected,row.operation);
}
for (const sample of components.samples) {
    assert.equal(sample.results.at(-1).types.length,14);
    assert.deepEqual(sample.results.find(row=>row.mode==='mounted').trace,['ctor','load','enable','disable']);
    assert.deepEqual(sample.results.find(row=>row.mode==='mounted-error').trace,['ctor','load','enable','disable','report']);
    assert.deepEqual(sample.results.find(row=>row.mode==='mounted-report').trace,['ctor','load','enable','disable','report']);
    assert.equal(sample.results.find(row=>row.mode==='mounted-report').failed,false);
}
const executed = row => row.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.filter(fn => fn.ranges.some(range => range.count > 0)));
for (const [name, count, residual] of [['cache-ON', 64, 6], ['prefab-script-ON', 50, 0], ['clone-ON', 36, 0], ['root-owner-ON', 20, 0]]) {
    const current = report(name), before = JSON.parse(fs.readFileSync(path.join(root, record.previousDirectory, name + '.json')));
    assert.deepEqual(current.samples, before.samples); assert.equal(current.records.length, count);
    assert.equal(current.records.filter(row => executed(row).length).length, residual);
    assert.equal(current.engineJS, before.engineJS); assert.equal(current.player, hash(path.join(phase, 'signed-ON/native-2d-m6-gpu.exe')));
}
assert.deepEqual(report('cache-release-ON').samples, report('cache-ON').samples);
assert.deepEqual(report('reference-ON').samples, report('reference-release-ON').samples);
assert.deepEqual(report('reference-ON').samples, JSON.parse(fs.readFileSync(path.join(root, record.previousDirectory, 'reference-ON.json'))).samples);
assert.equal(report('reference-ON').records.length, 14);
const ownership = report('component-ownership-ON'); assert.equal(ownership.samples.length, 2); assert.ok(ownership.samples.every(sample => sample.results.length === 11));
for (const name of ['plan-ownership-ON', 'plan-ownership-release-ON']) {
    const samples = report(name).samples; assert.equal(samples.length, 2);
    for (const sample of samples) assert.deepEqual(sample.results, ['cycle', 'native-retain', 'exception-and-reentrant-gc', 'native-release']);
    assert.equal(samples[1].previousVMExpired, true);
}
let intervals = 0;
for (const name of record.regressions) { const rows = report(name).records; intervals += rows.length; for (const row of rows) assert.equal(executed(row).length, 0, name); }
assert.equal(intervals, 1570); assert.equal(report('input-ON').packetRecords.length, 8);
const stack = report('stack'); assert.equal(stack.frames.current.bytes, 64); assert.equal(stack.frames.body.bytes, 27496);
assert.equal(stack.frames.prefabCoreExecute.bytes, record.validation.coreScheduleStackBytes); assert.equal(stack.frames.prefabExecuteBody.bytes, record.validation.v8AdapterBodyStackBytes);
for (const obj of [stack.prefabCore, stack.prefabPlan]) assert.equal(obj.object, hash(obj.frozen));
for (const folder of ['signed-ON', 'release-ON']) {
    const build = JSON.parse(fs.readFileSync(path.join(phase, folder, 'build-result.json'))); assert.equal(build.exitCode, 0); assert.ok(build.terminalChunk);
    assert.equal(build.player, hash(path.join(phase, folder, 'native-2d-m6-gpu.exe')));
    for (const source of build.sources) assert.equal(hash(path.join(root, source.path)), source.sha256);
}
assert.doesNotMatch(fs.readFileSync(path.join(phase,'generated-assets.cpp'),'utf8'), /\bjs_cc_Prefab_(?:executeCache|createCache|instantiateCache|getCache|setCache|getCacheOwnerCount|getCacheOwner|getCacheExternalReferenceCount|clearCacheOwners|setCacheAccessCallback)\b/);
assert.doesNotMatch(fs.readFileSync(path.join(phase,'generated-2d.cpp'),'utf8'), /\bjs_cc_Component_setObjectFlags\b/);
assert.equal(record.gates.coreCachedInstructionOrder, true); assert.equal(record.gates.actualBindingUsesCoreSchedule, true);
assert.equal(record.gates.coreNativeInstanceMap, true); assert.equal(record.gates.nativeNodeSharedScalarWrites, true); assert.equal(record.gates.nativeAccessorExceptionBoundary, true);
assert.equal(record.gates.componentRuntimeFlagsInCore,true); assert.equal(record.gates.nativeComponentStateWrites,true); assert.equal(record.gates.activeComponentStateWrites,true); assert.equal(record.gates.nativeCallbackExceptionStop,true);
for (const gate of ['scriptCacheAdapter','automaticScriptCapture','nativeCoreRootRedirection','bindingCoreCacheUnified','graphKernelUnified','allBuiltinCacheGraphs','nativePrefabComplete','wholeFrameComplete','sevenConfigurationRollback','fullCurrentWindowsCohort','startupStability','performance','otherPlatforms']) assert.equal(record.gates[gate], false, gate);
for (const name of ['owner-ON','owner-release-ON']) {
    const value=report(name);
    assert.equal(value.samples.length,2);
    for(const sample of value.samples) assert.deepEqual(sample.results,['cpp-entry','shared-and-detached','descriptor-override','native-asset-owner','cycle']);
    assert.equal(value.samples[1].restarted,true);
    assert.equal(value.fixture,hash(path.join(root,'native/tests/2d-poc/prefab-cache-owner-fixture.js')));
    assert.equal(value.runner,hash(path.join(root,'native/tests/2d-poc/run-prefab-cache-owner.cjs')));
}
assert.deepEqual(report('owner-ON').samples,report('owner-release-ON').samples);
assert.equal(record.gates.bindingCacheOwnership,true);
assert.equal(record.gates.cppCachedBackend,true);
const transform=report('transform-ON');
assert.deepEqual(transform.samples,report('transform-before').samples);
assert.deepEqual(transform.samples,report('transform-release-ON').samples);
assert.equal(transform.samples.length,2);assert.equal(transform.records.length,30);
const all=[9,10,11,12,13,14,15,16,17,18];
for(const row of transform.records){
 const omit=row.operation==='own-coordinate'||row.operation==='foreign-coordinate'?[9]:row.operation==='data-coordinate'?[10]:row.operation==='late-coordinate'?[9,10]:row.operation==='proxy-vector'?[9,10,11]:row.operation==='defaults'?[10,15,16]:[];
 const expected=row.operation.startsWith('compile')||row.operation.endsWith('-error')?[]:all.filter(value=>!omit.includes(value));
 assert.deepEqual(row.nativeWrites.filter(value=>value>=9).sort((a,b)=>a-b),expected,row.operation);
}
assert.equal(transform.records.reduce((count,row)=>count+row.nativeWrites.filter(value=>value>=9).length,0),178);
for(const row of transform.records)assert.equal(executed(row).length,0,row.operation);
assert.equal(transform.fixture,hash(path.join(root,'native/tests/2d-poc/prefab-transform-members-fixture.js')));
assert.equal(transform.runner,hash(path.join(root,'native/tests/2d-poc/run-prefab-transform-members.cjs')));
assert.equal(report('transform-before').fixture,transform.fixture);
assert.equal(record.gates.nativeTransformMemberWrites,true);
assert.equal(record.gates.runtimeStability,false);
assert.equal(record.gates.cacheGCMissingContextGuard,true);
for(const name of ['debug-before-1','debug-current']){
    const log=fs.readFileSync(path.join(phase,name+'.log'),'utf8');
    assert.match(log,/SECOND_CHANCE code=c0000005/);assert.match(log,/offset=928f24 .*v8\.dll/);
}
for(let i=1;i<=5;++i){
    const log=fs.readFileSync(path.join(phase,'debug-fixed-'+i+'.log'),'utf8');
    assert.match(log,/PROCESS_EXIT 0/);assert.doesNotMatch(log,/SECOND_CHANCE|TIMEOUT|DUMP_FAILED/);
}
for(let i=1;i<=3;++i)assert.deepEqual(report('cache-repeat-current-'+i).samples,report('cache-ON').samples);
console.log('NATIVE_PREFAB_TRANSFORM_MEMBERS_CHECKPOINT_VERIFIED');
