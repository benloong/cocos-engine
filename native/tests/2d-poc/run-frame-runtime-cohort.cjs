'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict'), crypto=require('node:crypto');
const {spawnSync,execFileSync}=require('node:child_process');
const vm=require('node:vm');
const [directoryArg,resume]=process.argv.slice(2); assert.ok(directoryArg);
assert.ok(resume===undefined || /^--from=[A-Za-z0-9-]+$/.test(resume));
const base=path.resolve(directoryArg), data=path.join(base,'builtin-post-draw-data');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const resources=JSON.parse(fs.readFileSync(path.join(base,'resources.json'),'utf8'));
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),resources.nativeSourceCommit);
const manifest={nativeSourceCommit:resources.nativeSourceCommit,players:{}};
for(const [name,component,director,diagnostic]of [['signed-ON','ON','ON',true],['signed-OFF','OFF','OFF',true],['signed-components-only','ON','OFF',true],['release-ON','ON','ON',false],['release-OFF','OFF','OFF',false]]){
    const folder=path.join(base,'frame-runtime-'+name), cacheFile=path.join(folder,'CMakeCache.txt'), cache=fs.readFileSync(cacheFile,'utf8');
    for(const [key,value]of [['CC_NATIVE_COMPONENT_API',component],['CC_NATIVE_DIRECTOR',director],['CMAKE_BUILD_TYPE','Release']])assert.match(cache,new RegExp('^'+key+':(?:BOOL|STRING)='+value+'\\r?$','m'));
    assert.equal(/^CMAKE_CXX_FLAGS(?:_RELEASE)?:STRING=.*RECORD_JSB_INVOKING/m.test(cache),diagnostic);
    manifest.players[name]={executable:hash(path.join(folder,'native-2d-m6-gpu.exe')),cache:hash(cacheFile),component,director,diagnostic};
}
fs.writeFileSync(path.join(base,'players.json'),JSON.stringify(manifest,null,2)+'\n');
const tasks=[];
function add(runner,args,coverage=true){
    const output=args.find(value=>value.endsWith('.json'));
    assert.ok(output); const name=path.basename(output).replace(/^frame-runtime-/,'').replace(/\.json$/,'');
    tasks.push({name,runner:path.resolve(__dirname,runner),args,coverage,output});
}
for(const [kind,runner,historical]of [['state','run-root-owner.cjs','director-state'],['loading','run-director-state.cjs','builtin-shadow']]){
    for(const [name,configuration,mode,release]of [['ON','ON','ON'],['before','ON','BEFORE'],['OFF','OFF','OFF'],['components-only','components-only','OFF'],['release-ON','ON','ON',true],['release-OFF','OFF','OFF',true]]){
        const prefix=name==='before'?historical:'frame-runtime';
        const player=path.join(base,prefix+'-'+(release?'release-':'signed-')+configuration,'native-2d-m6-gpu.exe');
        const bundle=name==='before'?path.join(base,'calibration-data'):data;
        add(runner,[player,bundle,path.join(base,'frame-runtime-'+kind+'-'+name+'.json'),mode],!release);
    }
}
// Collect the existing queue without launching it, preserving every historical
// player/SDK argument and the ordinary Release rollback task.
const shadowRunner=path.join(__dirname,'run-builtin-shadow-regressions.cjs');
vm.runInNewContext(fs.readFileSync(shadowRunner,'utf8'),{
    require(name){return name==='node:child_process'?{spawnSync(_command,args,options){
        add(path.basename(args[0]),args.slice(1),options.env?.CC_NATIVE_FRAME_COVERAGE!=='0'); return {status:0};
    }}:require(name);},
    __dirname, console:{log(){}}, process:{execPath:process.execPath,env:process.env,
        argv:[process.execPath,shadowRunner,base,'--all','frame-runtime',path.join(base,'historical')]},
},{filename:shadowRunner});
assert.equal(tasks.length,178); assert.equal(new Set(tasks.map(task=>task.name)).size,178);
const taskManifest={nativeSourceCommit:resources.nativeSourceCommit,shadowRunner:hash(shadowRunner),tasks};
fs.writeFileSync(path.join(base,'tasks.json'),JSON.stringify(taskManifest,null,2)+'\n');
const start=resume?tasks.findIndex(task=>task.name===resume.slice(7)):0;
assert.ok(start>=0,'unknown resume task');
for(const task of tasks.slice(start)){
    console.log('FRAME_RUNTIME_COHORT '+task.name);
    const result=spawnSync(process.execPath,[task.runner,...task.args],{stdio:'inherit',windowsHide:true,
        env:{...process.env,CC_NATIVE_FRAME_COVERAGE:task.coverage?'1':'0'}});
    if(result.error)throw result.error; assert.equal(result.status,0,task.name);
}
assert.ok(tasks.every(task=>fs.existsSync(task.output)),'all queue outputs required, including before a resume point');
console.log('FRAME_RUNTIME_COHORT_OK configurations=177');
