'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const [directoryArg,outputArg]=process.argv.slice(2);assert.ok(directoryArg&&outputArg);
const directory=path.resolve(directoryArg),root=path.dirname(directory),hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8')),player=hash(path.join(directory,'signed-ON/native-2d-m6-gpu.exe'));
const parentFile='docs/acceptance/native-2d-20261129/native-node-shell-errors-checkpoint.json',parent=read(parentFile),sdk=parent.engineJS;
const evidence={};
for(const [name,runner,fixture,count,residual]of [['object-ON','object-commit','object-commit',610,6],['object-getter','object-commit','object-commit',610,6],
    ['color-ON','color-constructor','color-constructor',122,0],['camera-ON','camera-special-views','camera-special-views',110,0],['restore-ON','node-component-restore','node-component-restore',76,0]]){
    const file=path.join(directory,name+'.json'),value=read(file);assert.equal(value.player,player);assert.equal(value.engineJS,sdk);
    assert.equal(value.fixture,hash(path.join(__dirname,fixture+'-fixture.js')));assert.equal(value.runner,hash(path.join(__dirname,'run-'+runner+'.cjs')));
    assert.equal(value.records.length,count);assert.equal(value.samples.length,2);assert.equal(value.log,hash(value.logFile));
    const engine=value.records.filter(record=>record.scripts.some(script=>script.url!=='main.js'));assert.equal(engine.length,residual);
    if(name.startsWith('object-')){
        assert.deepEqual(engine.map(record=>record.operation),['materialApplyOverride','textureApplyOverride','assetNamedURL','materialApplyOverride','textureApplyOverride','assetNamedURL']);
        for(const record of value.records.filter(record=>['colorSuper','rectSuper'].includes(record.operation)))assert.ok(record.scripts.every(script=>script.url==='main.js'));
        const before=read(path.join(root,'pool-runtime-cohort/pool-runtime-parent-'+(name==='object-ON'?'ON':'getter')+'.json'));
        assert.deepEqual(value.samples,before.samples);
    }
    evidence[name]={sha256:hash(file),records:count,engineIntervals:engine.length};
}
const source='native/cocos/bindings/manual/NativeNodeRuntime.cpp',diff=execFileSync('git',['diff','6fbf35011f','--unified=0','--',source],{encoding:'utf8'});
const added=diff.split(/\r?\n/).filter(line=>/^\+[^+]/.test(line));assert.deepEqual(added,['+        root(proxy, componentColor);']);
const logFile=path.join(root,'frame-runtime-cohort/regressions.log'),log=fs.readFileSync(logFile,'utf8');assert.match(log,/OBJECT_COMMIT_FAILED Error: actual new target/);
const failedLog=/ObjectCommit logs: ([^\r\n]+)/.exec(log)[1];assert.match(fs.readFileSync(failedLog,'utf8'),/actual new target/);
const audit=read(path.join(root,'frame-runtime-cohort/audit.json'));assert.equal(audit.completed,30);assert.deepEqual(audit.differences,[]);
const format=fs.readFileSync(path.join(directory,'format.log'),'utf8');assert.match(format,/clang-format version 12\.0\.1/);assert.match(format,/COLOR_CLONE_TARGET_FORMAT_OK files=1/);
assert.equal(execFileSync('git',['diff','6fbf35011f','--name-only','--','cocos','exports','pal','editor','tests'],{encoding:'utf8'}).trim(),'');
fs.writeFileSync(path.resolve(outputArg),JSON.stringify({date:'2026-11-29',batch:88,status:'Color clone public constructor identity regression fixed',goalComplete:false,allGatesAccepted:false,
    predecessor:'6fbf35011f',parent:{file:parentFile,sha256:hash(parentFile)},player,engineJS:sdk,
    implementation:'Retain the public Color constructor proxy for native default Color construction, matching the public newTarget identity used by clone and the existing Rect implementation.',
    gates:{colorCloneDynamicParent:true,rectCloneDynamicParent:true,constructorAndCloneIdentity:true,objectCommitAndGetter:true,webAndJSBUnchanged:true,nativeFormat:true,
        fullWindowsCohort:false,ordinaryReleaseRollback:false,fullFrame:false},
    evidence,initialCohort:{completedConfigurations:30,totalConfigurations:177,behaviorDifferences:0,stoppedAt:'parent-ON',reason:'actual new target',
        originalPlayer:parent.player,log:failedLog,sha256:hash(failedLog),suiteLog:hash(logFile),audit:hash(path.join(root,'frame-runtime-cohort/audit.json'))},
    sourceHashes:{[source]:hash(source)},format:hash(path.join(directory,'format.log')),
    pending:['Rebuild the five current players and restart the complete Windows cohort after this product source change','Ordinary Release ON/OFF/ON rollback and whole-frame acceptance'],
    limitations:'The two object-commit profiles each retain six engine intervals in the same three known override/asset URL operations as the accepted baseline. This checkpoint does not accept those paths as native-only. The full cohort stopped at configuration 31 and must be rerun with rebuilt players.'},null,2)+'\n');
console.log('COLOR_CLONE_TARGET_CHECKPOINT_VERIFIED objectProfiles=2 objectIntervals=1220 color=122 camera=110 restore=76');
