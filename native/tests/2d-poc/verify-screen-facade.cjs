'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '1d87eeec97', predecessorFile = 'docs/acceptance/native-2d-20261127/native-screen-services.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'screen-facade-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'screen-facade-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'screen-facade-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'screen-services-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'screen-services-signed-ON/native-2d-m6-gpu.exe'));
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



const direct = {}, residualEngineFunctions = {}, sourceMethodProfiles = {};
const source = fs.readFileSync(path.join(directory, 'screen-facade-data/src/cocos-js/cc.js'), 'utf8');
const diagnostics = { initMismatch: [predecessor.warningBodies[1], 'functiongetError(errorId,...param){returnerrorFormatter(errorId,...param);}'], shadingMissing: predecessor.warningBodies,
    requestChain: predecessor.warningBodies, errorCallback: ['functionerror(...data){returnccError(...data);}'], autoFailure: [predecessor.warningBodies[0]] };
for (const name of ['ON', 'before', 'OFF', 'components-only', 'old', 'getter']) {
    const native = ['ON', 'getter'].includes(name), override = name === 'getter';
    const value = checked(name, 'screen-facade', name === 'before' ? previousPlayer : players[['OFF', 'components-only'].includes(name) ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    for (const sample of value.samples) {
        assert.deepEqual(sample.cases, direct.ON.samples[0].cases, name); assert.equal(sample.cases.collected, true);
        assert.deepEqual(sample.signatures, Array.from({ length: 14 }, (_, index) => native && !(override && index === 1)));
        assert.equal(sample.early, native ? 1 : 0); assert.equal(sample.getterNotProbed, true); if (native) assert.equal(sample.hidden, true);
        assert.equal(sample.observations.length, override ? 40 : 41);
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * (override ? 40 : 41));
    if (!native) assert.ok(value.records[0].scripts.some(script => script.url === 'src/cocos-js/cc.js' && script.functions.some(fn => fn.functionName === 'get devicePixelRatio')), name + ':facade calibration');
    if (native) for (const record of value.records) {
        const functions = record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
        if (diagnostics[record.operation]) {
            const bodies = functions.map(fn => { const range = fn.ranges[0]; return source.slice(range.startOffset, range.endOffset).replace(/\s/g, ''); });
            assert.deepEqual(bodies.sort(), [...diagnostics[record.operation]].sort());
        } else if (override && record.operation === 'get:devicePixelRatio') for (const fn of functions) assert.equal(fn.functionName, 'get devicePixelRatio');
        else assert.equal(functions.length, 0, name + ':' + record.operation);
        if (!override) residualEngineFunctions[record.operation] = [...new Set(functions.map(fn => fn.functionName))];
    }
}
const palProfiles = {};
for (const name of ['pal', 'pal-getter']) { const value = checked(name, 'screen-services'); palProfiles[name] = value; for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.direct.ON.samples[0].cases); assert.equal(sample.getterNotProbed, true); } }
const sourceDispatch = checked('source-dispatch', 'source-dispatch');
for (const record of sourceDispatch.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'));
for (const name of ['normal', 'override', 'getter']) { const value = checked('methods-' + name, 'source-methods'); sourceMethodProfiles[name] = value; for (const record of value.records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'));
    for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.sourceMethodProfiles.normal.samples[0].cases); assert.equal(sample.getterNotProbed, true); } }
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
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'screen-facade-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}



const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['76 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'screen-facade-' + name + '.log'), content = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; new facade paths use V8', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'exports', 'native/CMakeLists.txt', 'cocos/ui/view.ts', 'cocos/core/platform/screen.ts'), '');
const originalScreen = git('show', parent + ':cocos/core/platform/screen.ts');
assert.equal(fs.readFileSync('cocos/core/platform/screen.legacy.ts', 'utf8').replace(/\r\n/g, '\n').trim(), originalScreen);
const thin = fs.readFileSync('cocos/core/platform/screen.jsb.ts', 'utf8'); assert.doesNotMatch(thin, /\bfor\s*\(|\bwhile\s*\(|\bclass\s|querySettings\(/);
const config = JSON.parse(fs.readFileSync('cc.config.json', 'utf8')), previousConfig = JSON.parse(git('show', parent + ':cc.config.json')); let count = 0;
for (const row of config.moduleOverrides) if (Object.hasOwn(row.overrides, 'cocos/core/platform/screen.ts')) { assert.match(row.test, /NATIVE/); assert.equal(row.overrides['cocos/core/platform/screen.ts'], 'cocos/core/platform/screen.jsb.ts'); delete row.overrides['cocos/core/platform/screen.ts']; ++count; }
assert.equal(count, 1); assert.deepEqual(config, previousConfig);
const versions = { 'cocos/input/pointer-source.jsb.ts': [' || setup?.length === 6', ''], 'cocos/input/native/mouse-input.js': [' || nativeMouseSourceSetup?.length === 6', ''],
    'cocos/input/native/touch-input.js': [' || nativeTouchSourceSetup?.length === 6', ''], 'cocos/input/native/screen-adapter.js': ['(nativeScreenSetup?.length === 5 || nativeScreenSetup?.length === 6)', 'nativeScreenSetup?.length === 5'] };
for (const [file, [from, to]] of Object.entries(versions)) assert.equal(fs.readFileSync(file, 'utf8').replace(from, to).replace(/\r\n/g, '\n').trim(), git('show', parent + ':' + file));
for (const file of git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean)) assert.ok(Object.hasOwn(versions, file) || ['cocos/core/platform/screen.jsb.ts','cocos/core/platform/screen.legacy.ts'].includes(file));
const cppFiles = ['NativeScreenAdapter.cpp','NativeScreenAdapter.h','jsb_pointer_source.cpp'].map(file => 'native/cocos/bindings/manual/' + file);
const registrations = text => [...text.matchAll(/defineFunction\("([^"]+)"/g)].map(match => match[1]);
for (const file of cppFiles) { const value = fs.readFileSync(file,'utf8'); assert.doesNotMatch(value, /unique_ptr|shared_ptr|evalString|compileScript/); assert.deepEqual(registrations(value), registrations(git('show', parent + ':' + file))); }
const sourceFiles = [...cppFiles,'cc.config.json','native/.clang-format','native/CMakeLists.txt',probeFile,'cocos/core/platform/screen.jsb.ts','cocos/core/platform/screen.legacy.ts',...Object.keys(versions),
    ...['screen-facade-fixture.js','run-screen-facade.cjs','verify-screen-facade.cjs','screen-services-fixture.js','source-methods-fixture.js','source-dispatch-fixture.js','source-setup-fixture.js','run-event-target.cjs'].map(file => 'native/tests/2d-poc/' + file)];
const report = { date:'2026-11-27',parent,platform:'Windows MSVC x64 / V8 / Release', status:'Public Screen facade and its promise/shading callback bodies execute in C++; live Settings, PAL and diagnostic services retain their own support boundaries',
    publicScreenPrototypeBodiesGate:true, shadingCallbackBodyGate:true, promiseCallbacksGate:true, rawDelegationGate:true, callbackCycleGate:true, vmRestartGate:true, oldBundleGate:true, oldPlayerGate:true,
    noNewPlayerTypesGate:true,noNewInternalEntryPointsGate:true,noJSBAlgorithmAddedGate:true,webUnchangedGate:true,nativeCPPFormatGate:true,
    settingsServiceGate:false,nativeWindowIntegrationGate:false,nativeViewGate:false,nativeScreenConstructorGate:false,fullScreenServicesGate:false,nativeWarningServiceGate:false,
    sourceConstructorGate:false,nativeInputOwnershipGate:false,allInternalBindingsHiddenGate:false,fullInputGate:false,fullW3Gate:false,wholeFrameGate:false,defaultDirectorEnabled:false,
    diagnosticOnly:true,performanceComparable:false,publicPlayerAPIDelta:[],bindingDelta:[],bootstrapProtocol:'Existing length-6 _installPointerSources accepts screen-facade descriptor/reference metadata; old protocols remain supported and current final handoff deletes the entry',
    players,previousPlayer,engineJS,oldEngineJS,probe,sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(file)])),direct,residualEngineFunctions,diagnostics,palProfiles,sourceDispatch,sourceMethodProfiles,regressions,cameras,rollback,logs,inheritedCoreChecks,
    inheritedStartupRisk:predecessor.inheritedStartupRisk,
    limitations:['View, window.resize and downstream window listeners remain pending; no full window-chain signoff', 'Settings.querySettings and diagnostics remain actual selected services; the public init body and stored shading callback were migrated, not all of their dependencies',
        'Legacy Screen source is an exact copy used by disabled/old players; current Native module only exchanges descriptors and references', 'Screen/PAL/source/cache constructors and Native Input ownership remain pending; EventDispatcher is retained',
        'Existing deprecated Screen compatibility calls retain their behavior; no new deprecated API was added', 'Touch feature fixtures do not sign off physical hardware or other platforms',
        'No-VM core evidence is inherited and not rerun; Native builds, type checks, 76 Jest tests and HTML5 build were run', 'The prior unexplained diagnostic startup failure remains open; this batch does not establish startup reliability',
        'No CPU, allocation or GC improvement is claimed; Director remains disabled by default'] };
fs.writeFileSync(output,JSON.stringify(report,(name,value)=>name==='scripts'?value.map(script=>({url:script.url,functions:script.functions.map(fn=>({name:fn.functionName,count:fn.ranges[0].count}))})):value,2)+'\n');
console.log('NATIVE_SCREEN_FACADE_VERIFIED',output);
