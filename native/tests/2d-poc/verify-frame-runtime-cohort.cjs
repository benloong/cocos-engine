'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const [directoryArg,outputArg,mode]=process.argv.slice(2);assert.ok(directoryArg&&outputArg);assert.ok(mode===undefined||mode==='--partial');
const directory=path.resolve(directoryArg),root=path.dirname(directory),partial=mode==='--partial';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8')),hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const baselineFile='docs/acceptance/native-2d-20261129/native-root-runtime-cohort-checkpoint.json',baseline=read(baselineFile);
const tasks=read(path.join(directory,'tasks.json')),resources=read(path.join(directory,'resources.json')),players=read(path.join(directory,'players.json'));
const baselineDirectory=typeof resources.baseline==='string'?path.resolve(resources.baseline):path.join(root,'pool-runtime-cohort');
assert.equal(tasks.nativeSourceCommit,resources.nativeSourceCommit);assert.equal(players.nativeSourceCommit,resources.nativeSourceCommit);
assert.equal(git('diff',resources.nativeSourceCommit,'--name-only','--','native/cocos','cocos','exports','pal','cc.config.json'),'');
assert.equal(tasks.shadowRunner,hash(path.join(__dirname,'run-builtin-shadow-regressions.cjs')));
const names=[...Object.keys(baseline.inherited),...Object.keys(baseline.rootState).map(name=>'state-'+name),...Object.keys(baseline.loading).map(name=>'loading-'+name),'release-rollback'];
assert.deepEqual(tasks.tasks.map(task=>task.name).sort(),names.sort());assert.equal(tasks.tasks.length,178);
const sourceMap={};for(const name of fs.readdirSync(__dirname))if(/\.(js|cjs|h)$/.test(name))sourceMap[hash(path.join(__dirname,name))]=name;
for(const [name,value]of Object.entries(players.players)){
    const folder=path.join(directory,'frame-runtime-'+name),cacheFile=path.join(folder,'CMakeCache.txt'),cache=fs.readFileSync(cacheFile,'utf8');
    assert.equal(hash(path.join(folder,'native-2d-m6-gpu.exe')),value.executable);assert.equal(hash(cacheFile),value.cache);
    for(const [key,expected]of [['CC_NATIVE_COMPONENT_API',value.component],['CC_NATIVE_DIRECTOR',value.director],['CMAKE_BUILD_TYPE','Release']])assert.match(cache,new RegExp('^'+key+':(?:BOOL|STRING)='+expected+'\\r?$','m'));
    assert.equal(/^CMAKE_CXX_FLAGS(?:_RELEASE)?:STRING=.*RECORD_JSB_INVOKING/m.test(cache),value.diagnostic);
    assert.match(cache,/^CC_DEBUG_FORCE:BOOL=OFF\r?$/m);
}
const files=(folder,relative='')=>fs.readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    assert.ok(!entry.isSymbolicLink());const file=path.join(folder,entry.name),name=relative+entry.name;
    return entry.isDirectory()?files(file,name+'/'):[[name,hash(file)]];
}).sort(([a],[b])=>a<b?-1:a>b?1:0);
const packaging={};
for(const [name,expected]of Object.entries(resources.files)){
    const current=files(path.join(directory,name));assert.deepEqual(current,expected);
    const previous=files(path.join(baselineDirectory,name));
    assert.deepEqual(current.filter(([file])=>file!=='src/cocos-js/cc.js'),previous.filter(([file])=>file!=='src/cocos-js/cc.js'));
    assert.equal(hash(path.join(directory,name,'src/cocos-js/cc.js')),resources.sdk[name]);
    packaging[name]={files:current.length,sdk:resources.sdk[name]};
}
const transcript=fs.readFileSync(path.join(directory,'regressions.log'),'utf8');
const logPaths={};let taskName;
for(const line of transcript.split(/\r?\n/)){
    const marker=/^FRAME_RUNTIME_COHORT ([A-Za-z0-9-]+)$/.exec(line);if(marker){taskName=marker[1];continue;}
    const match=/([A-Za-z]:[\\/][^\r\n]*?\.log)(?:$|\s)/.exec(line);
    if(taskName&&match&&fs.existsSync(match[1]))(logPaths[taskName]??=[]).push(match[1]);
}
const evidence={},missing=[];
for(const task of tasks.tasks){
    if(!fs.existsSync(task.output)){missing.push(task.name);continue;}
    const value=read(task.output),priorFile=path.join(baselineDirectory,'pool-runtime-'+task.name+'.json'),prior=read(priorFile);
    const previousHash=task.name.startsWith('state-')?baseline.rootState[task.name.slice(6)].sha256:task.name.startsWith('loading-')?baseline.loading[task.name.slice(8)].sha256:baseline.inherited[task.name]?.sha256;
    if(previousHash)assert.equal(hash(priorFile),previousHash,task.name+':approved baseline');
    if(task.name==='release-rollback'){
        assert.deepEqual(value.players,{ON:players.players['release-ON'].executable,OFF:players.players['release-OFF'].executable});
        assert.deepEqual(value.measurements,prior.measurements);assert.deepEqual(value.launches,prior.launches);
        assert.deepEqual(value.launches.map(launch=>launch.option),['ON','OFF','ON']);
        const {treeHash}=require('./run-component-release-rollback.cjs');assert.equal(value.exportedDataSHA256,treeHash(task.args[2]));
        evidence[task.name]={sha256:hash(task.output),ordinaryRelease:true};continue;
    }
    assert.equal(value.player,hash(task.args[0]),task.name+':player');assert.equal(value.engineJS,hash(path.join(task.args[1],'src/cocos-js/cc.js')),task.name+':SDK');
    if(value.runner)assert.equal(value.runner,hash(task.runner),task.name+':runner');
    if(value.fixture)assert.ok(sourceMap[value.fixture],task.name+':current fixture');
    assert.equal(value.records?.length,prior.records?.length,task.name+':record count');
    for(const [index,record]of (value.records||[]).entries())assert.equal(record.operation,prior.records[index].operation,task.name+':operation order');
    const candidates=[...new Set([...(logPaths[task.name]||[]),...(value.logFile?[value.logFile]:[])])];
    let rawLog;
    if(typeof value.log==='string'&&/^[a-f0-9]{64}$/.test(value.log)){
        rawLog=candidates.find(file=>hash(file)===value.log);assert.ok(rawLog,task.name+':raw log hash');
    }else if(typeof value.log==='string'&&fs.existsSync(value.log))rawLog=value.log;
    else if(candidates.length===1)rawLog=candidates[0];
    if(value.observedEngineJS||value.testBundle||value.stagedEngineJS||value.observedProjectJS){
        assert.ok(rawLog,task.name+':staged source evidence');const runResources=path.join(path.dirname(rawLog),'Resources');
        for(const key of ['observedEngineJS','testBundle','stagedEngineJS'])if(value[key])assert.equal(value[key],hash(path.join(runResources,'src/cocos-js/cc.js')),task.name+':'+key);
        if(value.observedProjectJS)assert.equal(value.observedProjectJS,hash(path.join(runResources,'src/chunks/bundle.js')),task.name+':project source');
    }
    evidence[task.name]={sha256:hash(task.output),previousSHA256:hash(priorFile),player:value.player,engineJS:value.engineJS,records:value.records?.length??null,
        rawLog:rawLog?{file:rawLog,sha256:hash(rawLog)}:null};
}
execFileSync(process.execPath,[path.join(__dirname,'audit-frame-runtime-cohort.cjs'),directory],{stdio:'pipe'});
const audit=read(path.join(directory,'audit.json'));
const queryProof={};
for(const name of ['current','old','old-newSDK']){
    const file=path.join(directory,'legacy-query-'+name+'.json');if(!fs.existsSync(file))continue;
    const value=read(file);assert.equal(value.diagnosticRunner,hash(path.join(__dirname,'run-legacy-query-identity.cjs')));
    assert.equal(value.fixtureSource,hash(path.join(__dirname,'object-commit-fixture.js')));assert.equal(value.runnerSource,hash(path.join(__dirname,'run-object-commit.cjs')));
    assert.equal(value.log,hash(value.logFile));assert.deepEqual(value.query.after,['UIOpacity','UITransform','RenderRoot2D']);
    const raw=fs.readFileSync(value.logFile,'utf8'),meta=JSON.parse(/QUERY_META (\{[^\r\n]+\})/.exec(raw)[1]),after=JSON.parse(/QUERY_AFTER ([^\r\n]+)/.exec(raw)[1]);
    assert.deepEqual(value.query,{...meta,native:meta.source.includes('[native code]'),after});
    assert.equal(value.query.native,name==='current');
    const expectedPlayer=name==='current'?players.players['signed-OFF'].executable:baseline.playersManifest.players['signed-OFF'].executable;
    assert.equal(value.player,expectedPlayer);queryProof[name]={sha256:hash(file),player:value.player,engineJS:value.engineJS,native:value.query.native,rawLog:value.log};
    assert.equal(value.engineJS,name==='old'?baseline.resources.sdk['builtin-post-draw-data']:resources.sdk['builtin-post-draw-data']);
}
if(audit.nativeQueryReductions.length)assert.equal(Object.keys(queryProof).length,3);
if(!partial){
    assert.deepEqual(missing,[]);assert.match(transcript,/FRAME_RUNTIME_COHORT_OK configurations=177/);
    assert.deepEqual(audit.differences,[],'behavior/nested coverage differences');assert.deepEqual(audit.engineChanges,[],'engine execution differences require review');
}
let complete=missing.length===0&&audit.differences.length===0&&audit.engineChanges.length===0&&/FRAME_RUNTIME_COHORT_OK configurations=177/.test(transcript);
const coreFile=path.join(directory,'core-results.json');let core=[];
if(fs.existsSync(coreFile)){
    core=read(coreFile);assert.equal(core.length,12);assert.equal(new Set(core.map(value=>value.name)).size,12);
    assert.deepEqual(core.map(value=>value.name).sort(),['root_object_pools','director_state','runtime_events','pointer_dispatcher','node_pointer','touch','touch_claims','pointer_input','widget_core','button_core','button_input','toggle_core'].sort());
    const log=fs.readFileSync(path.join(directory,'core.log'),'utf8');
    for(const value of core){assert.equal(value.status,0);assert.equal(value.player,hash(path.join(directory,'core','cc2d_'+value.name+'.exe')));assert.ok(log.includes('CORE_TEST '+value.name));}
    for(const marker of ['NATIVE_ROOT_OBJECT_POOLS_OK','NATIVE_ROOT_OWNERSHIP_OK','NATIVE_DIRECTOR_STATE_OK','NATIVE_RUNTIME_EVENTS_OK'])assert.ok(log.includes(marker));
}else if(!partial)assert.fail('current-source core test evidence required');
complete=complete&&core.length===12;
const report={date:resources.date||'2026-11-29',phase:88,status:complete?'Current-source Windows cohort and ordinary Release rollback verified':'Windows cohort audit in progress',
    goalComplete:false,allGatesAccepted:false,nativeSourceCommit:resources.nativeSourceCommit,
    baseline:{file:baselineFile,sha256:hash(baselineFile)},playersManifest:players,packaging,
    configurationsCompleted:Object.keys(evidence).filter(name=>name!=='release-rollback').length,expectedConfigurations:177,
    gates:{fullWindowsCohort:complete,ordinaryReleaseRollback:complete,fullFrame:false,otherPlatforms:false,implementationHiding:false},
    evidence,core:{tests:core,results:core.length?hash(coreFile):null,log:core.length?hash(path.join(directory,'core.log')):null,
        cache:core.length?hash(path.join(directory,'core/CMakeCache.txt')):null,buildLog:core.length?hash(path.join(directory,'core-build.log')):null},
    audit:{sha256:hash(path.join(directory,'audit.json')),behaviorDifferences:audit.differences,engineDifferences:audit.engineChanges,lazyVariations:audit.lazyVariations,
        nativeQueryReductions:audit.nativeQueryReductions,queryProof},
    missing,transcript:hash(path.join(directory,'regressions.log')),
    limitations:['This checkpoint covers the existing directed Windows configurations, not every engine API or the whole-frame objective.',
        'Raw V8 coverage offsets remain in artifacts; comparisons use operation order and executed function names/counts, plus explicit nested frame invariants.',
        'Only the existing exact-source lazy math getter is normalized by bounded 0/6 counts in explicit fallback configurations. Native ON is not exempted.',
        'One former script query in OFF portableConstruct is absent because NativeLegacyNodeQueries now supplies that helper; exact old source and three runtime identity/dependency probes verify the reduction.',
        'Fixture/probe fields identify current test declarations; historical binary attribution is preserved by immutable player/SDK snapshots.'],
    sources:Object.fromEntries(['stage-frame-runtime-cohort.cjs','run-frame-runtime-cohort.cjs','run-frame-runtime-core.cjs','audit-frame-runtime-cohort.cjs','verify-frame-runtime-cohort.cjs'].map(name=>[name,hash(path.join(__dirname,name))])),
};
fs.writeFileSync(path.resolve(outputArg),JSON.stringify(report,null,2)+'\n');
console.log('FRAME_RUNTIME_COHORT_AUDITED '+JSON.stringify({completed:report.configurationsCompleted,expected:177,complete,missing:missing.length,behaviorDifferences:audit.differences.length,engineDifferences:audit.engineChanges.length}));
