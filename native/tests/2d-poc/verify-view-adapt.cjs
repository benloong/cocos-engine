'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '08a9d93481', predecessorFile = 'docs/acceptance/native-2d-20261127/native-screen-facade.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'view-adapt-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'view-adapt-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'view-adapt-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'screen-facade-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'screen-facade-signed-ON/native-2d-m6-gpu.exe'));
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




const source = fs.readFileSync(path.join(directory, 'view-adapt-data/src/cocos-js/cc.js'), 'utf8');
const observedSource = source.replace('const screenAdapter = new ScreenAdapter();', 'const screenAdapter = new ScreenAdapter();\n globalThis.__viewAdapter = screenAdapter;')
    .replace('legacyCC.screen = screen;', 'legacyCC.screen = screen;\n globalThis.__viewLegacy = legacyCC;');
const observedHash = crypto.createHash('sha256').update(observedSource).digest('hex');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const body = fn => { const range = fn.ranges[0], value = observedSource.slice(range.startOffset, range.endOffset).replace(/\s/g, ''); assert.ok(value.length > 0); return value; };
const normalize = functions => functions.map(fn => ({ name: fn.functionName, body: body(fn), count: fn.ranges[0].count }));
const methodNames = ['init','resizeWithBrowserSize','setResizeCallback','_updateResolutionPolicy','setResolutionPolicy','setDesignResolutionSize','getDesignResolutionSize','setRealPixelResolution','getViewportRect','getScaleX','getScaleY','getDevicePixelRatio','_convertToUISpace','_updateAdaptResult'];
const direct = {}, residualEngineFunctions = {}, residualBodies = {};
for (const name of ['ON','before','OFF','components-only','old','getter']) {
    const native = ['ON','getter'].includes(name), override = name === 'getter';
    const value = checked(name, 'view-adapt', name === 'before' ? previousPlayer : players[['OFF','components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    if (name !== 'old') assert.equal(value.observedEngineJS, observedHash);
    else {
        const old = fs.readFileSync(path.join(directory,'screen-facade-data/src/cocos-js/cc.js'),'utf8').replace('const screenAdapter = new ScreenAdapter();','const screenAdapter = new ScreenAdapter();\n globalThis.__viewAdapter = screenAdapter;').replace('legacyCC.screen = screen;','legacyCC.screen = screen;\n globalThis.__viewLegacy = legacyCC;');
        assert.equal(value.observedEngineJS,crypto.createHash('sha256').update(old).digest('hex'));
    }
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name);
        assert.deepEqual(sample.signatures, Array.from({length:14},(_,index)=>native && !(override && index===9)));
        assert.equal(sample.early,native?1:0); assert.equal(sample.getterNotProbed,true); if(native)assert.equal(sample.hidden,true);
        assert.equal(sample.observations.length,override?54:55);
    }
    if(value.samples.length===2)assert.deepEqual(value.samples[0],value.samples[1]);
    assert.equal(value.records.length,value.samples.length*(override?54:55));
}
for(const name of ['before','OFF','components-only','old']) {
    for(const [operation,method]of [['realDesign','setDesignResolutionSize'],['realAdapt','_updateAdaptResult']]) assert.ok(engineFunctions(direct[name].records.find(record=>record.operation===operation)).some(fn=>fn.functionName===method),name+':calibration');
}
const diagnostics = ['functionerror(...data){returnccError(...data);}', ...predecessor.diagnostics.initMismatch.filter(value=>value.startsWith('(')), 'functionerrorID(id,...optionalParams){error(errorFormatter(id,...optionalParams));}'];
assert.equal(diagnostics.length,3);
for(const name of ['ON','getter'])for(const record of direct[name].records) {
    const functions=engineFunctions(record);
    if(['realDesign','realAdapt'].includes(record.operation)) {
        const previous=engineFunctions(direct.before.records.find(value=>value.operation===record.operation));
        const expected=previous.filter(fn=>!['_updateResolutionPolicy','setDesignResolutionSize','_updateAdaptResult'].includes(fn.functionName));
        assert.deepEqual(normalize(functions),normalize(expected),name+':'+record.operation);
        assert.equal(functions.length,record.operation==='realDesign'?18:19);
        residualBodies[record.operation]=normalize(functions);
    } else if(record.operation==='designZero') assert.deepEqual(functions.map(body).sort(),[...diagnostics].sort());
    else if(name==='getter' && record.operation==='read:_scaleX') { assert.equal(functions.length,1); assert.equal(functions[0].functionName,'getScaleX'); }
    else assert.equal(functions.length,0,name+':'+record.operation);
    if(name==='ON')residualEngineFunctions[record.operation]=[...new Set(functions.map(fn=>fn.functionName))];
}
const palProfiles={},facadeProfiles={},sourceMethodProfiles={};
for(const name of ['pal','pal-getter']) { const value=checked(name,'screen-services');palProfiles[name]=value;for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.palProfiles.pal.samples[0].cases); }
for(const name of ['facade','facade-getter']) { const value=checked(name,'screen-facade');facadeProfiles[name]=value;for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.direct.ON.samples[0].cases); }
for(const name of ['normal','override','getter']) { const value=checked('methods-'+name,'source-methods');sourceMethodProfiles[name]=value;for(const record of value.records)assert.ok(record.scripts.every(script=>script.url!=='src/cocos-js/cc.js'));for(const sample of value.samples)assert.deepEqual(sample.cases,predecessor.sourceMethodProfiles.normal.samples[0].cases); }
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'view-adapt-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}




const logs={};
for(const [name,markers]of Object.entries({format:['clang-format version 12.0.1','NATIVE_FORMAT_OK files=3'],engine:['M6_GPU_ENGINE_READY'],tsc:['TSC_OK'],jest:['15 passed','115 passed'],web:['M6_GPU_ENGINE_READY']})) {
    const file=path.join(directory,'view-adapt-'+name+'.log'),content=fs.readFileSync(file,'utf8');for(const marker of markers)assert.ok(content.includes(marker),name+':'+marker);logs[name]=hash(file);
}
const inheritedCoreChecks={evidence:hash(predecessorFile),rerun:false,reason:'No-VM core unchanged; View coordination uses V8',logs:{}};
for(const name of ['core','node-core']) { const file=path.join(directory,'callback-storage-'+name+'.log');assert.equal(hash(file),predecessor.inheritedCoreChecks.logs[name]);inheritedCoreChecks.logs[name]=hash(file); }
assert.equal(git('diff','--name-only',parent,'--','native/cocos/core','exports','native/CMakeLists.txt','cocos/ui/view.ts','cocos/core/platform/screen.ts','cocos/core/platform/visible-rect.ts'),'');
assert.equal(fs.readFileSync('cocos/ui/view.legacy.ts','utf8').replace(/\r\n/g,'\n').trim(),git('show',parent+':cocos/ui/view.ts'));
const thin=fs.readFileSync('cocos/ui/view.jsb.ts','utf8');assert.doesNotMatch(thin,/\bfor\s*\(|\bwhile\s*\(|\bclass\s|querySettings\(|\.apply\(/);
const config=JSON.parse(fs.readFileSync('cc.config.json','utf8')),previousConfig=JSON.parse(git('show',parent+':cc.config.json'));let count=0;
for(const row of config.moduleOverrides)if(Object.hasOwn(row.overrides,'cocos/ui/view.ts')) { assert.match(row.test,/NATIVE/);assert.equal(row.overrides['cocos/ui/view.ts'],'cocos/ui/view.jsb.ts');delete row.overrides['cocos/ui/view.ts'];++count; }
assert.equal(count,1);assert.deepEqual(config,previousConfig);
const versions={
    'cocos/input/pointer-source.jsb.ts':[' || setup?.length === 7',''],
    'cocos/input/native/mouse-input.js':[' || nativeMouseSourceSetup?.length === 7',''],
    'cocos/input/native/touch-input.js':[' || nativeTouchSourceSetup?.length === 7',''],
    'cocos/input/native/screen-adapter.js':[' || nativeScreenSetup?.length === 7',''],
    'cocos/core/platform/screen.jsb.ts':['(setup?.length === 6 || setup?.length === 7)','setup?.length === 6'],
};
for(const [file,[from,to]]of Object.entries(versions))assert.equal(fs.readFileSync(file,'utf8').replace(from,to).replace(/\r\n/g,'\n').trim(),git('show',parent+':'+file));
for(const file of git('diff','--name-only',parent,'--','cocos','pal').split(/\r?\n/).filter(Boolean))assert.ok(Object.hasOwn(versions,file)||['cocos/ui/view.jsb.ts','cocos/ui/view.legacy.ts'].includes(file));
const cppFiles=['NativeScreenAdapter.cpp','NativeScreenAdapter.h','jsb_pointer_source.cpp'].map(file=>'native/cocos/bindings/manual/'+file);
const registrations=text=>[...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match=>match[1]);
for(const file of cppFiles) { const value=fs.readFileSync(file,'utf8');assert.doesNotMatch(value,/unique_ptr|shared_ptr|evalString|compileScript/);assert.deepEqual(registrations(value),registrations(git('show',parent+':'+file))); }
const webFile='native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js',web=fs.readFileSync(webFile,'utf8');assert.ok(web.includes('class View '));assert.ok(!web.includes("'screen-facade'")&&!web.includes('localWinSize: cclegacy.winSize'));
const sourceFiles=[...cppFiles,'cc.config.json','native/.clang-format','native/CMakeLists.txt',probeFile,'cocos/ui/view.jsb.ts','cocos/ui/view.legacy.ts',...Object.keys(versions),
    ...['view-adapt-fixture.js','run-view-adapt.cjs','verify-view-adapt.cjs','screen-facade-fixture.js','screen-services-fixture.js','source-methods-fixture.js','source-dispatch-fixture.js','source-setup-fixture.js','run-event-target.cjs'].map(file=>'native/tests/2d-poc/'+file)];
const report={date:'2026-11-27',parent,platform:'Windows MSVC x64 / V8 / Release',status:'View initialization, policy selection, design resolution application and resize coordination execute in C++; downstream policies, visibleRect, Eventify, Director.root and Widget adapters remain pending',
    viewCoordinationBodiesGate:true,rawDelegationGate:true,vmRestartGate:true,oldBundleGate:true,oldPlayerGate:true,noNewPlayerTypesGate:true,noNewInternalEntryPointsGate:true,noJSBAlgorithmAddedGate:true,webUnchangedGate:true,nativeCPPFormatGate:true,
    nativeViewGate:false,viewPolicyServicesGate:false,visibleRectServiceGate:false,nativeWindowIntegrationGate:false,settingsServiceGate:false,nativeViewConstructorGate:false,fullScreenServicesGate:false,
    sourceConstructorGate:false,nativeInputOwnershipGate:false,allInternalBindingsHiddenGate:false,fullInputGate:false,fullW3Gate:false,wholeFrameGate:false,defaultDirectorEnabled:false,
    diagnosticOnly:true,performanceComparable:false,publicPlayerAPIDelta:[],bindingDelta:[],bootstrapProtocol:'Existing length-7 _installPointerSources accepts View descriptor/reference metadata; no View or strategy constructor is added; final handoff removes the entry',
    players,previousPlayer,engineJS,observedEngineJS:observedHash,oldEngineJS,probe,webEngineJS:hash(webFile),sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(file)])),direct,residualEngineFunctions,residualBodies,diagnostics,palProfiles,facadeProfiles,sourceDispatch,sourceMethodProfiles,regressions,cameras,rollback,logs,inheritedCoreChecks,inheritedStartupRisk:predecessor.inheritedStartupRisk,
    limitations:['Only 14 View coordination/read/conversion bodies are migrated; remaining View APIs and constructors are retained',
        'Real design/adapt paths still execute 18/19 known engine functions: policy/container/content strategies, Rect/ValueType, visibleRect.init, Eventify validity/emission, Director.root getter and Widget dispatch/metrics callbacks',
        'Fixture-injected adapter/legacy references shift coverage offsets; exact bodies are extracted from the fingerprinted observed bundle, including both insertions',
        'Settings, diagnostics, window.resize, DOM integration, device/source constructors and Native Input ownership remain pending',
        'No-VM core logs are inherited; builds, type checks, 115 Jest tests, HTML5, drawing and Release rollback are fresh',
        'Prior unexplained 0xC0000008 diagnostic startup failure remains open; this batch does not sign off startup reliability',
        'No CPU, allocation or GC improvement is claimed; physical touch/other platforms and whole-frame/default Director promotion are not signed off']};
fs.writeFileSync(output,JSON.stringify(report,(name,value)=>name==='scripts'?value.map(script=>({url:script.url,functions:script.functions.map(fn=>({name:fn.functionName,count:fn.ranges[0].count}))})):value,2)+'\n');
console.log('NATIVE_VIEW_ADAPT_VERIFIED',output);
