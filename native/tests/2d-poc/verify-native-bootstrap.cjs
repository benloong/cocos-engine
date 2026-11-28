'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'f514d3c3ba', predecessorFile = 'docs/acceptance/native-2d-20261128/native-director-constructors.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const baselineFile = predecessorFile, baseline = predecessor;
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'native-bootstrap-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'native-bootstrap-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'director-constructors-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'native-bootstrap-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'director-constructors-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'native-bootstrap-engine/cc.js'))); assert.equal(probe, predecessor.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const direct = {}, calibration = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), observed = native || name === 'before';
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname,'native-bootstrap-fixture.js'))); assert.equal(value.runner,hash(path.join(__dirname,'run-native-bootstrap.cjs')));
    assert.equal(value.getterOverride,name==='getter'); assert.equal(value.samples.length,native?2:1);
    for(const sample of value.samples) {
        assert.deepEqual(sample.cases,{native,behavior:true}); assert.deepEqual(sample.observations,observed?['idGlobal','director']:[]);
        assert.deepEqual(sample.getterCalls,{random:name==='getter'?1:0,methods:name==='getter'?2:0});
    }
    if(native) assert.deepEqual(value.samples[0],value.samples[1]);
    assert.equal(value.records.length,(observed?2:0)*value.samples.length);
    if(native) for(const record of value.records) assert.deepEqual(scripts(record),[],name+':'+record.operation);
    if(name==='before') { calibration.before = Object.fromEntries(value.records.map(record=>[record.operation,scripts(record)])); for(const operation of ['idGlobal','director']) assert.ok(calibration.before[operation].length>0,operation); }
}
const inherited = {}, reducedExecution = {};
function compare(name, value, previous) {
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        const counts = record => { const map = new Map(); for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; map.set(key, (map.get(key) || 0) + fn.count); } return map; };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name); const before = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(before.has(key) && count <= before.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}
for (const [name, prior] of Object.entries(baseline.inherited)) {
    const portable = ['parent-OFF', 'parent-components-only'].includes(name), value = inherited[name] = checked(name,
        name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, ['parent-before', 'parent-old'].includes(name) ? baseline.inherited['parent-ON'] : prior);
}
for(const name of ['ON','getter']) { const value = inherited['construction-'+name] = checked('construction-'+name); compare('construction-'+name,value,predecessor.direct[name]); }
assert.equal(Object.keys(inherited).length, 119);
for (const name of ['component-timers', 'native-systems', 'native-scheduler']) for (const [field, expected] of Object.entries(baseline.inherited[name])) if (!['player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(inherited[name][field], expected, name + ':' + field);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], baseline.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'native-bootstrap-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=1'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'], regressions: ['NATIVE_BOOTSTRAP_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'native-bootstrap-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'native-bootstrap-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^NATIVE_BOOTSTRAP_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const legacy = ['cocos/game/director.legacy.ts', 'cocos/core/utils/id-generator.legacy.ts', 'cocos/scene-graph/component-scheduler.legacy.ts'];
assert.deepEqual(git('diff','--name-only',parent,'--','native/cocos').split(/\r?\n/).filter(Boolean),[cppFile]);
assert.equal(git('diff','--name-only',parent,'--','native/cocos/core','native/CMakeLists.txt','exports','pal','cocos/game/director.ts','cocos/core/utils/id-generator.ts','cocos/scene-graph/component-scheduler.ts','cocos/scene-graph/node-activator.ts'),'');
const changedTS = new Set([...git('diff','--name-only',parent,'--','cocos','pal').split(/\r?\n/),...git('ls-files','--others','--exclude-standard','--','cocos','pal').split(/\r?\n/)].filter(Boolean)); assert.deepEqual([...changedTS].sort(),legacy.slice().sort());
const normalize = value=>value.replace(/\r\n/g,'\n').trimEnd();
let director = normalize(fs.readFileSync(legacy[0],'utf8'));
director = director.replace(/declare const jsb: any;\nconst nativeDirector = [\s\S]*?export const director: Director = Director.instance = cclegacy.director = new RuntimeDirector\(\);$/, 'export const director: Director = Director.instance = cclegacy.director = new Director();');
assert.equal(director,normalize(fs.readFileSync('cocos/game/director.ts','utf8')),'Director normalization');
let id = normalize(fs.readFileSync(legacy[1],'utf8')).replace(/\ndeclare const jsb: any;\nconst nativeGlobal = [\s\S]*?\?\.create : undefined;\n/,'').replace("public static global: IDGenerator = nativeGlobal ? nativeGlobal(IDGenerator, 'global') : new IDGenerator('global');", "public static global = new IDGenerator('global');");
assert.equal(id,normalize(fs.readFileSync('cocos/core/utils/id-generator.ts','utf8')),'ID normalization');
const component = normalize(fs.readFileSync(legacy[2],'utf8')).split('\n// Native-only identity handoff for Director bootstrap;')[0]; assert.equal(normalize(component),normalize(fs.readFileSync('cocos/scene-graph/component-scheduler.ts','utf8')),'component snapshot normalization');
const config=normalize(fs.readFileSync('cc.config.json','utf8')).replace('                "cocos/scene-graph/component-scheduler.ts": "cocos/scene-graph/component-scheduler.legacy.ts",\n',''); assert.equal(config,normalize(git('show',parent+':cc.config.json')));
const expectedSources = { ...baseline.sourceHashes, ...predecessor.sourceHashes };
for (const [file, expected] of Object.entries(expectedSources)) if (file !== cppFile && file !== 'cc.config.json' && !legacy.includes(file)) assert.equal(hash(file), expected, file);
const additions = git('diff', '--unified=0', parent, '--', cppFile).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n'); assert.doesNotMatch(additions, /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), predecessor.webEngineJS);
const inheritedCoreChecks = { evidence: hash(baselineFile), rerun: false, reason: 'C++ core unchanged; binding constructors only', logs: baseline.inheritedCoreChecks.logs }; for (const [name, expected] of Object.entries(inheritedCoreChecks.logs)) assert.equal(hash(path.join(directory, 'callback-storage-' + name + '.log')), expected);
const sourceFiles=[cppFile,...legacy,'cc.config.json','native/.clang-format',probeFile,...['native-bootstrap-fixture.js','run-native-bootstrap.cjs','run-native-bootstrap-regressions.cjs','verify-native-bootstrap.cjs'].map(file=>'native/tests/2d-poc/'+file)];
const report={date:'2026-11-28',phase:68,parent,platform:'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    directorSingletonConstructionNativeGate:true,idGeneratorGlobalConstructionNativeGate:true,constructionScopesEngineJSZeroGate:true,
    identityAndCounterContinuationGate:true,eagerCompleteStateGate:true,actualGetterAndOrderGate:true,noMetadataGetterProbeGate:true,
    vmRestartGate:true,oldPlayerGate:true,oldBundleGate:true,nativeCPPFormatGate:true,webUnchangedGate:true,noJSBAlgorithmAddedGate:true,
    noNewPlayerTypesGate:true,noNewInternalEntryPointsGate:true,publicPlayerAPIDelta:[],bindingDelta:[],
    allModuleBootstrapEngineJSZeroGate:false,nonSingletonDirectorAPINativeGate:false,fullDirectorNativeStateGate:false,fullPrivateServiceAPINativeGate:false,
    fullPipelineNativeGate:false,allInternalBindingsHiddenGate:false,wholeFrameGate:false,defaultDirectorEnabled:false,diagnosticOnly:true,performanceComparable:false,
    players,previousPlayer,engineJS,oldEngineJS,probe,webEngineJS:hash(webFile),sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(file)])),testSourceHashes:testSources,
    direct,calibration,inherited,reducedExecution,cameras,rollback,logs,inheritedCoreChecks,inheritedStartupRisk:baseline.inheritedStartupRisk,
    inheritedNegativeAudit:{evidence:hash(predecessorFile),rerun:false,previous:baseline.negativeAudit,collectionRecheckedIn:['construction-ON','construction-getter']},
    limitations:['Two actual module-bootstrap constructor scopes in each normal/getter VM, two VMs per profile, execute no engine script. Observer wraps the selected native or legacy constructor without moving work out of module initialization',
        'Bootstrap identity and sequence idGlobal/director, initial random id, current counter continuation, full eager Director/invoker/iterator/activator state and actual random/private-method getters are checked',
        'Previous player with new bundle is a positive legacy-constructor calibration. Old-bundle and OFF/component-only compare public identity and operation without unavailable bootstrap instrumentation; their absent scopes are not zero-script evidence',
        'Director services are handed over as private type/function identities before singleton construction; no temporary Script Director or ComponentScheduler instance is created. Per-type private proxy cache keeps singleton/public constructor identity consistent',
        'Native legacy files contain metadata and constructor selection only; normalization restores shared source exactly. Module evaluation, class definitions/static metadata and serialization remain JSB duties. This does not sign entire application bootstrap as zero engine script',
        '119 inherited profiles, three camera configurations, ordinary Release ON/OFF/ON, TSC, 15 suites/115 Jest tests, Native/HTML5 builds and one-file Cocos Native formatting rerun. No-VM core and historical negative evidence inherited, not rerun',
        'Full state authority, non-singleton/private-service APIs, default loading/render pipeline/internal hiding and other platforms/backends remain incomplete. CPU/allocation/GC performance, Editor/non-JIT/physical touch and historical startup risk unsigned; whole-frame/default promotion false']};
fs.writeFileSync(output,JSON.stringify(report,(name,value)=>name==='scripts'?value.map(script=>({url:script.url,functions:script.functions.map(fn=>({name:fn.functionName??fn.name,count:fn.count??fn.ranges[0].count}))})):value,2)+'\n');
console.log('NATIVE_BOOTSTRAP_VERIFIED',output);
