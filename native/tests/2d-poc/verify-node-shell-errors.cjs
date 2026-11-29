'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding:'utf8' }).trim();
const base = '409b5f5581', parentFile = 'docs/acceptance/native-2d-20261129/native-camera-coordinate-checkpoint.json';
const parent = JSON.parse(fs.readFileSync(parentFile, 'utf8')), sdk = parent.engineJS;
const player = hash(path.join(directory, 'signed-ON/native-2d-m6-gpu.exe'));
const oldPlayer = parent.configurations.ON.player;
const engine = value => value.records.filter(record => record.scripts.some(script => script.url !== 'main.js'));
const verify = (name, expectedPlayer, fixture, runner, expectedSDK = sdk) => {
    const value = read(name); assert.equal(value.player, expectedPlayer); assert.equal(value.engineJS, expectedSDK);
    assert.equal(value.fixture, hash(path.join(__dirname, fixture))); assert.equal(value.runner, hash(path.join(__dirname, runner)));
    assert.equal(value.log, hash(value.logFile)); assert.equal(value.samples.length, 2);
    assert.deepEqual({ ...value.samples[0], restarted:true }, value.samples[1]); return value;
};
for (const [profile, api, director] of [['signed-ON','ON','ON'], ['signed-OFF','OFF','OFF']]) {
    const cache = fs.readFileSync(path.join(directory, profile, 'CMakeCache.txt'), 'utf8');
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API',api], ['CC_NATIVE_DIRECTOR',director], ['CMAKE_BUILD_TYPE','Release']])
        assert.match(cache, new RegExp('^' + key + ':(?:BOOL|STRING)=' + value + '\\r?$', 'm'));
}
const errors = verify('errors-ON', player, 'node-shell-errors-fixture.js', 'run-node-shell-errors.cjs');
assert.equal(errors.records.length,58); assert.equal(engine(errors).length,0); assert.equal(errors.samples[0].legacyHost,false);
assert.ok(errors.samples[0].results.at(-1).primitiveResults.every(value=>value.equal));
const old = verify('calibration-old-errors', oldPlayer, 'node-shell-errors-fixture.js', 'run-node-shell-errors.cjs');
assert.equal(old.records.length,30); assert.equal(engine(old).length,22); assert.equal(old.samples[0].legacyHost,true);
assert.deepEqual(old.samples[0].results.at(-1).primitiveResults.map(value=>value.equal),[false,false,true,true,true,true,true]);
assert.deepEqual(old.samples[0].results.slice(0,2),errors.samples[0].results.slice(0,2));
assert.equal(old.samples[0].results[2].message,'Native Node hierarchy view is not writable');
assert.match(errors.samples[0].results[2].message,/Cannot assign to read only property 'length'/);
const oldSDK = verify('old-SDK-errors', player, 'node-shell-errors-fixture.js', 'run-node-shell-errors.cjs', '2008786c16c8196812da69b51946ccc1a3b6c072c43acb04050afb754f53ac5f');
assert.equal(oldSDK.records.length,58); assert.equal(engine(oldSDK).length,0); assert.deepEqual(oldSDK.samples,errors.samples);
const regression = {}; let intervals = 0;
for (const [name,fixture,runner,count] of [
    ['coordinate','camera-coordinate-fixture.js','run-camera-coordinate.cjs',124], ['camera','camera-special-views-fixture.js','run-camera-special-views.cjs',110],
    ['restore','node-component-restore-fixture.js','run-node-component-restore.cjs',76], ['clone','object-graph-clone-fixture.js','run-object-graph-clone.cjs',48],
    ['constructor','event-handler-constructor-fixture.js','run-event-handler-constructor.cjs',24], ['resolver','control-event-resolver-fixture.js','run-control-event-resolver.cjs',46],
    ['queries','public-class-queries-fixture.js','run-public-class-queries.cjs',86], ['color','color-constructor-fixture.js','run-color-constructor.cjs',122],
    ['pointer','button-pointer-fixture.js','run-button-pointer.cjs',38], ['bindings','button-bindings-fixture.js','run-button-bindings.cjs',40],
]) {
    const value=verify(name+'-ON',player,fixture,runner); assert.equal(value.records.length,count); assert.equal(engine(value).length,0);
    intervals+=count; regression[name]=hash(path.join(directory,name+'-ON.json'));
}
assert.equal(intervals,714);
const off = read('coordinate-OFF'), offPlayer=hash(path.join(directory,'signed-OFF/native-2d-m6-gpu.exe'));
assert.equal(off.player,offPlayer); assert.equal(off.engineJS,sdk); assert.equal(off.log,hash(off.logFile)); assert.equal(off.records.length,62);
assert.equal(off.fixture,hash(path.join(__dirname,'camera-coordinate-fixture.js'))); assert.equal(off.runner,hash(path.join(__dirname,'run-camera-coordinate.cjs')));
assert.deepEqual(off.samples[0].results,read('coordinate-ON').samples[0].results);
const widgets=read('widgets-ON'), oldWidgets=read('calibration-old-widgets');
for (const [value,expectedPlayer] of [[widgets,player],[oldWidgets,oldPlayer]]) {
    assert.equal(value.player,expectedPlayer); assert.equal(value.engineJS,sdk); assert.equal(value.records.length,26);
    assert.equal(value.fixture,hash(path.join(__dirname,'widget-native-operations-fixture.js'))); assert.equal(value.runner,hash(path.join(__dirname,'run-widget-native-operations.cjs')));
    assert.ok(value.zeroJsGate && value.zeroApiEntryGate); assert.ok(value.records.every(record=>record.scripts.length===0));
}
assert.equal(widgets.probe,hash(path.join(__dirname,'widget-native-probe.h')));
assert.equal(oldWidgets.probe,hash(path.join(directory,'old-widget-native-probe.h')));
for (const key of ['samples','activation','input','shells','cleanup','sibling']) assert.deepEqual(widgets.runs[0][key],oldWidgets.runs[0][key]);
const baselineLog=fs.readFileSync(path.join(directory,'baseline-original.log'),'utf8');
const originalLog=/Native Widget operations log: ([^\r\n]+)/.exec(baselineLog)[1];
assert.match(fs.readFileSync(originalLog,'utf8'),/WIDGET_NATIVE_OPERATIONS_FAILED TypeError: Native Node hierarchy view is not writable/);
assert.equal(hash(path.join(path.dirname(originalLog),'native-2d-m6-gpu.exe')),oldPlayer);
const originalFixture=path.join(directory,'original-widget-native-operations-fixture.js');
assert.equal(fs.readFileSync(originalFixture,'utf8').trim(),git('show',base+':native/tests/2d-poc/widget-native-operations-fixture.js'));
const camera=read('camera-canvas'); assert.equal(camera.player,player); assert.equal(camera.engineJS,sdk); assert.equal(camera.cameraCanvas.length,2); assert.equal(camera.composite.length,2);
assert.equal(git('diff',base,'--name-only','--','cocos','exports','pal','editor','tests'),'');
const previous=path.join(directory,'../camera-coordinate');
assert.equal(hash(path.join(previous,'data/src/cocos-js/cc.js')),sdk);
for (const file of ['tsc.log','jest.log','web-build.log','stack.json']) assert.equal(hash(path.join(previous,file)),parent.regression[file]);
assert.equal(hash('native/cocos/bindings/manual/NativeNodeRuntime.cpp'),parent.sourceHashes['native/cocos/bindings/manual/NativeNodeRuntime.cpp']);
const web=hash(path.join(__dirname,'build/graphics-gpu-project/build/web-mobile/cocos-js/cc.js')); assert.equal(web,parent.web);
const format=fs.readFileSync(path.join(directory,'format.log'),'utf8'); assert.match(format,/clang-format version 12\.0\.1/); assert.match(format,/NODE_SHELL_ERRORS_FORMAT_OK files=2/);
const cpp='native/cocos/bindings/manual/jsb_node_shell.cpp', source=fs.readFileSync(cpp,'utf8'); assert.doesNotMatch(source,/failureCallback/);
const additions=git('diff',base,'--unified=0','--',cpp).split(/\r?\n/).filter(line=>/^\+[^+]/.test(line)).join('\n');
assert.doesNotMatch(additions,/unique_ptr|shared_ptr|make_unique|make_shared|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/);
const sources=[cpp,'native/tests/2d-poc/widget-native-probe.h','native/tests/2d-poc/widget-native-operations-fixture.js','native/tests/2d-poc/run-widget-native-operations.cjs',
    'native/tests/2d-poc/node-shell-errors-fixture.js','native/tests/2d-poc/run-node-shell-errors.cjs',__filename];
fs.writeFileSync(path.resolve(outputArg),JSON.stringify({date:'2026-11-29',batch:88,predecessor:base,
    status:'Verified Node shell raw errors and legacy frozen-view contract',goalComplete:false,allGatesAccepted:false,
    scope:'Windows MSVC x64 instrumented Release; Native two VMs; closed legacy Widget fixture and targeted OFF regression',
    parent:{file:parentFile,sha256:hash(parentFile)},player,offPlayer,engineJS:sdk,web,
    gates:{legacyShellFrozenView:true,scriptHierarchyThrows:true,nativeHostReportsOnce:true,nativeHostIsDiagnostic:true,
        partialHierarchyAndViewRecovery:true,readonlyParentReference:true,reporterReentry:true,reporterErrors:true,
        cleanupSymbolAndLargeBigIntIdentity:true,falsyThrownValues:true,noShellFailureCallback:true,twoVMs:true,previousSDK:true,
        webAndJSBUnchanged:true,nativeFormat:true,noNewPublicTypes:true,noNewSmartPointers:true,
        ordinaryReleaseRollback:false,fullWindowsCohort:false,actualDebugSDK:false,otherPlatforms:false,fullFrame:false},
    observations:{newErrorIntervals:58,newErrorZeroEngine:58,oldSameSDKCommonIntervals:30,oldCommonEngineIntervals:22,
        oldCleanupSymbolIdentity:false,oldCleanupLargeBigIntIdentity:false,regressionZeroEngine:714,apiZeroEngineTotal:772,
        legacyWidgetIntervals:26,legacyWidgetZeroEngineAndApi:26,zeroEngineTotal:798,oldSDKErrorZeroEngine:58},
    calibration:{originalFailure:{player:oldPlayer,fixture:hash(originalFixture),log:originalLog,sha256:hash(originalLog)},
        correctedLegacyFixture:hash(path.join(directory,'calibration-old-widgets.json')),rawErrors:hash(path.join(directory,'calibration-old-errors.json')),
        oldProbeSource:hash(path.join(directory,'old-widget-native-probe.h'))},
    regression:{...regression,...Object.fromEntries(['errors-ON.json','widgets-ON.json','old-SDK-errors.json','coordinate-OFF.json','camera-canvas.json','format.log'].map(file=>[file,hash(path.join(directory,file))]))},
    inherited:{from:parentFile,tsc:parent.regression['tsc.log'],jest:parent.regression['jest.log'],webBuild:parent.regression['web-build.log'],
        dispatchStack:parent.regression['stack.json'],reason:'TS, JSB, Web and NativeNodeRuntime dispatcher sources unchanged; artifacts and hashes checked. New shell helper validated by Windows runtime tests.'},
    sourceHashes:Object.fromEntries(sources.map(file=>[path.relative(process.cwd(),path.resolve(file)).replaceAll('\\','/'),hash(file)])),
    pending:['Current-source complete Windows cohort and ordinary Release ON/OFF rollback','Other default renderer restoration, Prefab hooks and ScriptComponent construction',
        'Remaining math/Camera APIs, UI/Root/registry services, internal lexical references and implementation hiding','OS/pixels, actual DEBUG/Editor and other platforms'],
    limitations:'The native-origin route is a diagnostic host C++ call without a public script hierarchy API scope; it is not an OS or natural frame event test. The legacy expectation was corrected using the existing error contract and reproduced on the previous player. Readonly length publication now preserves the actual V8 error instead of the prior synthetic replacement. JSB/Web implementation is unchanged. Full Windows and whole-frame acceptance remain open.'},null,2)+'\n');
console.log('NODE_SHELL_ERRORS_CHECKPOINT_VERIFIED errorsZero=58 regressionZero=714 legacyWidgetZero=26 totalZero=798');
