'use strict';
// Diagnostic comparison only. Differences must be reviewed before acceptance.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [directoryArg]=process.argv.slice(2);assert.ok(directoryArg);const directory=path.resolve(directoryArg);
const tasks=JSON.parse(fs.readFileSync(path.join(directory,'tasks.json'),'utf8')).tasks;
const resourcesFile=path.join(directory,'resources.json');
const declaredBaseline=fs.existsSync(resourcesFile)?JSON.parse(fs.readFileSync(resourcesFile,'utf8')).baseline:null;
const baseline=typeof declaredBaseline==='string'?path.resolve(declaredBaseline):path.join(path.dirname(directory),'pool-runtime-cohort');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function firstDifference(a,b,at=''){
    if(Object.is(a,b))return null;
    if(!a||!b||typeof a!=='object'||typeof b!=='object')return {path:at,previous:a,current:b};
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
        const difference=firstDifference(a[key],b[key],at+'.'+key);if(difference)return difference;
    }
    return null;
}
const sourceFields=new Set(['player','players','engineJS','observedEngineJS','observedProjectJS','log','logFile','runner','probe','testBundle','stagedEngineJS','exportedDataSHA256']);
const coverageFields=new Set(['records','execution','batcherExecution','layoutExecution']);
const report={diagnosticOnly:true,accepted:false,completed:0,total:tasks.length,missing:[],differences:[],coverageChanges:[],engineChanges:[],lazyVariations:[],nativeQueryReductions:[]};
const lazySource="function () {\n                if (!this.__data) {\n                  this.__data = this.underlyingData();\n                }\n                return this.__data;\n              }";
assert.equal(crypto.createHash('sha256').update(lazySource).digest('hex'),'91832d69c56c7e87c367525877adea374b096b121d40344607dfca649c6e17b2');
const lazyOffsets=[baseline,directory].map(folder=>{
    const source=fs.readFileSync(path.join(folder,'builtin-shadow-data/src/cocos-js/cc.js'),'utf8');
    assert.equal(source.split(lazySource).length,2);return source.indexOf(lazySource);
});
let legacyQuery;
if(['current','old','old-newSDK'].every(name=>fs.existsSync(path.join(directory,'legacy-query-'+name+'.json')))){
    const [current,old,oldNew]=['current','old','old-newSDK'].map(name=>JSON.parse(fs.readFileSync(path.join(directory,'legacy-query-'+name+'.json'),'utf8')));
    assert.equal(current.query.native,true);assert.equal(old.query.native,false);assert.equal(oldNew.query.native,false);
    assert.deepEqual(current.query.after,old.query.after);assert.deepEqual(current.query.after,oldNew.query.after);
    const source=old.query.source;assert.equal(source,oldNew.query.source);
    assert.equal(crypto.createHash('sha256').update(source).digest('hex'),'5aaf730d5907a8584004b3e29c1e541c61f022d71c22990118318ee3b622307d');
    const previousSDK=fs.readFileSync(path.join(baseline,'builtin-post-draw-data/src/cocos-js/cc.js'),'utf8');
    const currentSDK=fs.readFileSync(path.join(directory,'builtin-post-draw-data/src/cocos-js/cc.js'),'utf8');
    assert.equal(previousSDK.split(source).length,2);assert.equal(currentSDK.split(source).length,2);
    legacyQuery={source,start:previousSDK.indexOf(source)};
}
function engine(record,name,current){
    let lazy=0,nativeQuery=0;
    const eligible=['OFF','components-only','sdk','unknown'].includes(name)&&(/^(forward-|fxaa-|fsr-|combined-hdr-|mipmap-|kawase-|csm-|reflection-|point-restored$)/.test(record.operation)
        ||(name==='components-only'&&record.operation==='point-removed'));
    const scripts=(record.scripts||[]).filter(script=>script.url!=='main.js').map(script=>({url:script.url,
        functions:script.functions.filter(fn=>{
            const range=fn.ranges?.[0];
            if(legacyQuery&&!current&&name==='parent-OFF'&&record.operation==='portableConstruct'&&script.url==='src/cocos-js/cc.js'&&range?.startOffset===legacyQuery.start&&range.endOffset===range.startOffset+legacyQuery.source.length){
                assert.equal(fn.functionName,'');assert.equal(range.count,1);nativeQuery++;return false;
            }
            if(eligible&&script.url==='src/cocos-js/cc.js'&&range?.startOffset===lazyOffsets[current?1:0]&&range.endOffset===range.startOffset+lazySource.length){
                assert.equal(fn.functionName,'');assert.equal(fn.ranges.length,1);assert.equal(range.count,6);lazy+=range.count;return false;
            }
            return (fn.count??range?.count)>0;
        }).map(fn=>({name:fn.functionName??fn.name,count:fn.count??fn.ranges[0].count}))})).filter(script=>script.functions.length);
    assert.ok(lazy===0||lazy===6);assert.ok(nativeQuery===0||nativeQuery===1);return {scripts,lazy,nativeQuery};
}
function coverageShape(value){
    if(Array.isArray(value))return value.map(coverageShape);
    if(!value||typeof value!=='object')return value;
    if(typeof value.url==='string'&&Array.isArray(value.functions))return {url:value.url,functions:value.functions.map(fn=>({
        name:fn.functionName??fn.name,counts:fn.ranges?fn.ranges.map(range=>range.count):[fn.count],
    }))};
    return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,coverageShape(item)]));
}
function nestedCoverage(value,key,name){
    let part=value[key];
    if(!part)return part;
    if(key==='execution'&&name==='frame-maintenance'){
        assert.equal(part.records.length,28);
        const frames=[part.records[0].frame,part.records[14].frame];
        for(const [i,record]of part.records.entries()){assert.ok(Number.isInteger(record.frame)&&record.frame>0);assert.equal(record.frame,frames[i<14?0:1]);}
        part={...part,records:part.records.map(({frame,...record})=>record)};
    }
    if(key==='batcherExecution'&&name==='frame-maintenance'){
        const frames=[value.execution.records[0].frame,value.execution.records[14].frame];
        assert.deepEqual(part.records.map(record=>record.operation),['query','sort','query','sort','destroy']);
        part={...part,records:part.records.map((record,i)=>({...record,frame:record.frame-frames[i<2?0:1]}))};
        assert.deepEqual(part.records.map(record=>record.frame),[0,0,0,0,3]);
    }
    if(key==='layoutExecution'&&name.startsWith('camera-')){
        assert.equal(part.records.length,value.executionObserverSessions===1?0:8);
        for(const [i,record]of part.records.entries()){assert.ok(Number.isInteger(record.frame)&&record.frame>0);assert.equal(record.frame,part.records[i<4?0:4].frame);}
        part={...part,records:part.records.map(({frame,...record})=>record)};
    }
    return coverageShape(part);
}
function behavior(value,key,name){
    if(name!=='native-frame-sample')return value[key];
    assert.equal(value.samples.length,60);assert.equal(value.after.length,10);assert.ok(Number.isInteger(value.completedFrames)&&value.completedFrames>=60);
    assert.ok(value.calibration.id>value.samples[59].id);
    for(const [i,frame]of value.after.entries())assert.equal(frame.id,value.calibration.id+i+1);
    if(key==='completedFrames')return 'validated wall-clock window';
    if(key==='samples')return value.samples.map(({id,...sample},i)=>{assert.equal(id,value.samples[0].id+i);return sample;});
    if(key==='calibration'){const {id,...sample}=value.calibration;return sample;}
    if(key==='after')return value.after.map(frame=>({...frame,id:frame.id-value.calibration.id}));
    return value[key];
}
for(const task of tasks){
    if(!fs.existsSync(task.output)){report.missing.push(task.name);continue;}
    const value=JSON.parse(fs.readFileSync(task.output,'utf8'));
    const previous=JSON.parse(fs.readFileSync(path.join(baseline,'pool-runtime-'+task.name+'.json'),'utf8'));
    ++report.completed;
    if(value.runner)assert.equal(value.runner,hash(task.runner),task.name+':runner');
    for(const [index,record]of (value.records||[]).entries()){
        const prior=previous.records?.[index];if(!prior)continue;
        const before=engine(prior,task.name,false),after=engine(record,task.name,true);
        if(before.lazy!==after.lazy)report.lazyVariations.push({name:task.name,index,operation:record.operation,previous:before.lazy,current:after.lazy});
        if(before.nativeQuery!==after.nativeQuery)report.nativeQueryReductions.push({name:task.name,index,operation:record.operation,previous:before.nativeQuery,current:after.nativeQuery,
            sourceSHA256:'5aaf730d5907a8584004b3e29c1e541c61f022d71c22990118318ee3b622307d'});
        const difference=firstDifference(before.scripts,after.scripts,'engine');
        if(difference)report.engineChanges.push({name:task.name,index,operation:record.operation,...difference});
    }
    for(const key of new Set([...Object.keys(previous),...Object.keys(value)])){
        if(sourceFields.has(key))continue;
        if(coverageFields.has(key)&&key!=='records'){
            const difference=firstDifference(nestedCoverage(previous,key,task.name),nestedCoverage(value,key,task.name),key);
            if(difference)report.differences.push({name:task.name,...difference});
            continue;
        }
        const difference=firstDifference(behavior(previous,key,task.name),behavior(value,key,task.name),key);if(!difference)continue;
        (coverageFields.has(key)?report.coverageChanges:report.differences).push({name:task.name,...difference});
    }
}
fs.writeFileSync(path.join(directory,'audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({completed:report.completed,total:report.total,differences:report.differences,coverageChanges:report.coverageChanges.length,engineChanges:report.engineChanges.length},null,2));
