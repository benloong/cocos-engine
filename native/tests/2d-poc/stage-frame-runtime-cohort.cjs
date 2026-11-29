'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const [directoryArg,playersArg='node-shell-errors',sdkArg='camera-coordinate/engine/cc.js']=process.argv.slice(2); assert.ok(directoryArg);
const root=path.resolve(__dirname,'build/native-director-stage3'), directory=path.resolve(directoryArg);
assert.ok(directory.startsWith(root+path.sep) && directory!==root);
const prior=path.join(root,'pool-runtime-cohort'), sdk=path.resolve(root,sdkArg); assert.ok(sdk.startsWith(root+path.sep));
const currentPlayers=path.resolve(root,playersArg); assert.ok(currentPlayers.startsWith(root+path.sep));
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.ok(['a4122a114e59be0229c4f59691e105220515c44d1cf4ccd56b947fab432b7cd3',
    'f19f4f40fbc0f97858140308e766f83e28b3353c5925ab5c6c7b417f397a2ecb',
    'd478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08'].includes(hash(sdk)), 'reviewed SDK required');
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(execFileSync('git',['diff','--name-only','--','native/cocos','cocos','exports','pal','cc.config.json'],{encoding:'utf8'}).trim(),'');
fs.mkdirSync(directory,{recursive:true});
const copy=(from,to)=>{ assert.ok(!fs.existsSync(to),'preserve existing staging: '+to); fs.cpSync(from,to,{recursive:true}); };
const resourceFiles=(folder,relative='')=>fs.readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    assert.ok(!entry.isSymbolicLink()); const file=path.join(folder,entry.name), name=relative+entry.name;
    return entry.isDirectory()?resourceFiles(file,name+'/'):[[name,hash(file)]];
}).sort(([a],[b])=>a<b?-1:a>b?1:0);
const resources={date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(new Date()),nativeSourceCommit:sourceCommit,sdkSource:sdk,sdk:{},files:{},baseline:prior};
for(const name of ['builtin-post-draw-data','builtin-shadow-data','builtin-post-gpu-data','builtin-forward-data']){
    const from=path.join(prior,name), to=path.join(directory,name); copy(from,to);
    if(name!=='builtin-forward-data')fs.copyFileSync(sdk,path.join(to,'src/cocos-js/cc.js'));
    const previous=resourceFiles(from), current=resourceFiles(to);
    assert.deepEqual(current.filter(([file])=>file!=='src/cocos-js/cc.js'),previous.filter(([file])=>file!=='src/cocos-js/cc.js'));
    resources.sdk[name]=hash(path.join(to,'src/cocos-js/cc.js')); resources.files[name]=current;
}
copy(path.join(prior,'historical'),path.join(directory,'historical'));
copy(path.join(prior,'builtin-post-draw-data'),path.join(directory,'calibration-data'));
assert.equal(hash(path.join(directory,'calibration-data/src/cocos-js/cc.js')),'059499ed3d9cf9400fb7ea9f13139c98a150f8dd12463c7d163612e0ab521e80');
for(const name of ['builtin-bloom-signed-ON','builtin-post-draw-signed-ON','builtin-shadow-signed-ON','director-state-signed-ON'])copy(path.join(prior,name),path.join(directory,name));
for(const mode of ['ON','OFF'])copy(path.join(currentPlayers,'signed-'+mode),path.join(directory,'frame-runtime-signed-'+mode));
fs.writeFileSync(path.join(directory,'resources.json'),JSON.stringify(resources,null,2)+'\n');
console.log('FRAME_RUNTIME_RESOURCES_STAGED '+JSON.stringify(resources.sdk));
