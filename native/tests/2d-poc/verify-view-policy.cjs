'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '6c6b38e518', predecessorFile = 'docs/acceptance/native-2d-20261127/native-view-adapt.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'view-policy-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'view-policy-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'view-policy-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'view-adapt-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'view-adapt-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}





const source=fs.readFileSync(path.join(directory,'view-policy-data/src/cocos-js/cc.js'),'utf8');
const observedSource=source.replace('const screenAdapter = new ScreenAdapter();','const screenAdapter = new ScreenAdapter();\n globalThis.__policyAdapter = screenAdapter;').replace('legacyCC.screen = screen;','legacyCC.screen = screen;\n globalThis.__policyLegacy = legacyCC;');
const observedHash=crypto.createHash('sha256').update(observedSource).digest('hex');
const engineFunctions=record=>record.scripts.filter(script=>script.url==='src/cocos-js/cc.js').flatMap(script=>script.functions);
const normalize=functions=>functions.map(fn=>({name:fn.functionName,body:observedSource.slice(fn.ranges[0].startOffset,fn.ranges[0].endOffset).replace(/\s/g,''),count:fn.ranges[0].count}));
const direct={},residualBodies={},residualEngineFunctions={};
for(const name of ['ON','before','OFF','components-only','old','getter']) {
    const native=['ON','getter'].includes(name),override=name==='getter';
    const value=checked(name,'view-policy',name==='before'?previousPlayer:players[['OFF','components-only'].includes(name)?name:'ON'],name==='old'?oldEngineJS:engineJS);direct[name]=value;
    assert.equal(value.getterOverride,override);assert.equal(value.samples.length,native||name==='old'?2:1);
    if(name!=='old')assert.equal(value.observedEngineJS,observedHash);
    else {const old=fs.readFileSync(path.join(directory,'view-adapt-data/src/cocos-js/cc.js'),'utf8').replace('const screenAdapter = new ScreenAdapter();','const screenAdapter = new ScreenAdapter();\n globalThis.__policyAdapter = screenAdapter;').replace('legacyCC.screen = screen;','legacyCC.screen = screen;\n globalThis.__policyLegacy = legacyCC;');assert.equal(value.observedEngineJS,crypto.createHash('sha256').update(old).digest('hex'));}
    for(const sample of value.samples) {
        assert.deepEqual(sample.cases,direct.ON.samples[0].cases,name);
        assert.deepEqual(sample.signatures,Array.from({length:24},(_,index)=>native&&!(override&&index===4)));
        assert.equal(sample.early,native||name==='before'?1:0);assert.equal(sample.getterNotProbed,true);if(native)assert.equal(sample.hidden,true);
        assert.equal(sample.observations.length,override?90:91);
    }
    if(value.samples.length===2)assert.deepEqual(value.samples[0],value.samples[1]);
    assert.equal(value.records.length,value.samples.length*(override?90:91));
}
for(const name of ['before','OFF','components-only','old'])for(const [operation,method]of [['build','_buildResult'],['visible','init']])assert.ok(engineFunctions(direct[name].records.find(record=>record.operation===operation)).some(fn=>fn.functionName===method),name+':calibration');
const migrated=new Set(['ValueType','Rect','init','_setupCanvas','preApply','postApply','_buildResult','apply']);
for(const operation of ['realDesign','realAdapt']) {
    const previous=normalize(engineFunctions(direct.before.records.find(record=>record.operation===operation)));
    assert.deepEqual(previous,predecessor.residualBodies[operation],operation+':same baseline work');
    residualBodies[operation]=previous.filter(fn=>!migrated.has(fn.name));
    assert.equal(residualBodies[operation].length,operation==='realDesign'?6:7);
}
for(const name of ['ON','getter'])for(const record of direct[name].records) {
    const functions=engineFunctions(record);
    if(['realDesign','realAdapt'].includes(record.operation))assert.deepEqual(normalize(functions),residualBodies[record.operation],name+':'+record.operation);
    else if(name==='getter'&&record.operation==='strategy') {assert.equal(functions.length,1);assert.deepEqual(normalize(functions),normalize(engineFunctions(direct.before.records.find(value=>value.operation==='strategy'))));}
    else assert.equal(functions.length,0,name+':'+record.operation);
    if(name==='ON')residualEngineFunctions[record.operation]=[...new Set(functions.map(fn=>fn.functionName))];
}
const coordination={};
for(const name of ['coordination','coordination-getter']) {
    const value=checked(name,'view-adapt');coordination[name]=value;
    for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.direct.ON.samples[0].cases);
    for(const record of value.records)if(['realDesign','realAdapt'].includes(record.operation))assert.equal(engineFunctions(record).length,record.operation==='realDesign'?6:7);
}
const palProfiles={},facadeProfiles={},sourceMethodProfiles={};
for(const name of ['pal','pal-getter']){const value=checked(name,'screen-services');palProfiles[name]=value;for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.palProfiles.pal.samples[0].cases);}
for(const name of ['facade','facade-getter']){const value=checked(name,'screen-facade');facadeProfiles[name]=value;for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.facadeProfiles.facade.samples[0].cases);}
for(const name of ['normal','override','getter']){const value=checked('methods-'+name,'source-methods');sourceMethodProfiles[name]=value;for(const record of value.records)assert.ok(record.scripts.every(script=>script.url!=='src/cocos-js/cc.js'));for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.sourceMethodProfiles.normal.samples[0].cases);}
const sourceDispatch=checked('source-dispatch','source-dispatch');for(const record of sourceDispatch.records)assert.ok(record.scripts.every(script=>script.url!=='src/cocos-js/cc.js'));
const fixtureNames = ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback', 'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance'];
const fixtures = Object.fromEntries(fixtureNames.map(name => [name, name]));
Object.assign(fixtures, { 'storage-preinit': 'callback-storage', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'event-target': 'event-target', 'target-touch': 'event-target', 'target-alias': 'event-target', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget' });
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture, players.ON, engineJS, ['native-frame-sample', 'native-scheduler', 'native-systems', 'native-node-events', 'native-component-timers', 'native-widget'].includes(fixture) ? 'frame-baseline' : fixture)]));
assert.equal(Object.keys(regressions).length, 35); assert.equal(regressions['storage-preinit'].preinitPush, true);
for (const name of ['callback-storage', 'storage-preinit', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'mouse-role', 'touch-role'])
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
const execution = regressions['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
for (const count of regressions['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of regressions['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, 'component-destruction', players[name], engineJS, 'frame-baseline');
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'view-policy-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}





const logs={};
for(const [name,markers]of Object.entries({format:['clang-format version 12.0.1','NATIVE_FORMAT_OK files=3'],engine:['M6_GPU_ENGINE_READY'],tsc:['TSC_OK'],jest:['15 passed','115 passed'],web:['M6_GPU_ENGINE_READY']})) {const file=path.join(directory,'view-policy-'+name+'.log'),content=fs.readFileSync(file,'utf8');for(const marker of markers)assert.ok(content.includes(marker),name+':'+marker);logs[name]=hash(file);}
const inheritedCoreChecks={evidence:hash(predecessorFile),rerun:false,reason:'No-VM core unchanged; migrated services are V8-private kernels',logs:{}};
for(const name of ['core','node-core']){const file=path.join(directory,'callback-storage-'+name+'.log');assert.equal(hash(file),predecessor.inheritedCoreChecks.logs[name]);inheritedCoreChecks.logs[name]=hash(file);}
assert.equal(git('diff','--name-only',parent,'--','cc.config.json','native/cocos/core','exports','native/CMakeLists.txt','native/cocos/bindings/manual/jsb_pointer_source.cpp','cocos/ui/view.ts','cocos/ui/view.legacy.ts','cocos/core/platform/screen.ts','cocos/core/platform/visible-rect.ts'),'');
for(const file of git('diff','--name-only',parent,'--','cocos','pal').split(/\r?\n/).filter(Boolean))assert.equal(file,'cocos/ui/view.jsb.ts');
const thin=fs.readFileSync('cocos/ui/view.jsb.ts','utf8');assert.doesNotMatch(thin,/\bfor\s*\(|\bwhile\s*\(|\bclass\s|querySettings\(|\.apply\(/);assert.ok(thin.includes('setup?.length === 7'));
const cppFiles=['NativeScreenAdapter.cpp','NativePointerMethods.cpp','NativePointerMethods.h'].map(file=>'native/cocos/bindings/manual/'+file);
const registrations=text=>[...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match=>match[1]);
for(const file of cppFiles){const value=fs.readFileSync(file,'utf8');assert.doesNotMatch(value,/unique_ptr|shared_ptr|evalString|compileScript/);assert.deepEqual(registrations(value),registrations(git('show',parent+':'+file)));}
const webFile='native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js',web=fs.readFileSync(webFile,'utf8');assert.ok(web.includes('class View '));assert.ok(!web.includes('policies: {')&&!web.includes('localWinSize: cclegacy.winSize'));
const sourceFiles=[...cppFiles,'cc.config.json','native/.clang-format','native/CMakeLists.txt',probeFile,'cocos/ui/view.jsb.ts','cocos/ui/view.legacy.ts',...['view-policy-fixture.js','run-view-policy.cjs','verify-view-policy.cjs'].map(file=>'native/tests/2d-poc/'+file)];
const report={date:'2026-11-27',parent,platform:'Windows MSVC x64 / V8 / Release',status:'Resolution/container/content policy methods and visibleRect.init execute in private C++; default policy Rect construction bypasses empty ValueType while preserving dynamic super and raw fields',
    policyPrototypeBodiesGate:true,visibleRectBodyGate:true,defaultPolicyRectConstructionGate:true,rawAdditionGate:true,rawDelegationGate:true,vmRestartGate:true,oldBundleGate:true,oldPlayerGate:true,noNewPlayerTypesGate:true,noNewInternalEntryPointsGate:true,noJSBAlgorithmAddedGate:true,webUnchangedGate:true,nativeCPPFormatGate:true,
    nativeViewGate:false,nativeViewConstructorGate:false,policyConstructorGate:false,publicRectConstructorGate:false,nativeWindowIntegrationGate:false,settingsServiceGate:false,fullScreenServicesGate:false,
    sourceConstructorGate:false,nativeInputOwnershipGate:false,allInternalBindingsHiddenGate:false,fullInputGate:false,fullW3Gate:false,wholeFrameGate:false,defaultDirectorEnabled:false,
    diagnosticOnly:true,performanceComparable:false,publicPlayerAPIDelta:[],bindingDelta:[],bootstrapProtocol:'Length-7 view metadata gains optional own policies descriptor/reference data; old players ignore it and old packages keep their legacy methods; no new endpoint or protocol length is introduced',
    players,previousPlayer,engineJS,observedEngineJS:observedHash,oldEngineJS,probe,webEngineJS:hash(webFile),sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(file)])),direct,residualBodies,residualEngineFunctions,coordination,palProfiles,facadeProfiles,sourceMethodProfiles,sourceDispatch,regressions,cameras,rollback,logs,inheritedCoreChecks,inheritedStartupRisk:predecessor.inheritedStartupRisk,
    limitations:['24 policy/visible methods are migrated; View and strategy constructors, remaining View methods and public Rect constructor still require migration',
        'Real design/adapt paths retain 6/7 exact engine functions from Eventify validity/emission, Widget dispatch/metrics/notification and Director.root getter; full window integration is not signed off',
        'The policy helper executes default Rect/empty ValueType construction in C++; dynamic parent, object/null overload, actual Math, raw setters and user exceptions remain observable',
        'Addition preserves default-hint ToPrimitive, string concatenation, Symbol errors, signed arbitrary-precision BigInt and mixed numeric errors; no JS operator thunk is compiled',
        'Observed coverage bodies use the copied bundle including both fixture reference insertions and its own fingerprint',
        'Settings, diagnostics/clock, window.resize/DOM, constructors and Native Input ownership remain pending; EventDispatcher is retained',
        'No-VM core evidence is inherited; native builds, type checks, 115 Jest tests, HTML5, drawing and Release rollback are fresh',
        'Prior unexplained 0xC0000008 diagnostic startup failure remains open; no CPU/allocation/GC improvement, physical touch, other platforms or whole-frame promotion is claimed']};
fs.writeFileSync(output,JSON.stringify(report,(name,value)=>name==='scripts'?value.map(script=>({url:script.url,functions:script.functions.map(fn=>({name:fn.functionName,count:fn.ranges[0].count}))})):value,2)+'\n');
console.log('NATIVE_VIEW_POLICY_VERIFIED',output);
