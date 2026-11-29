'use strict';
// Diagnostic comparison only. Differences must be reviewed before acceptance.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [directoryArg]=process.argv.slice(2);assert.ok(directoryArg);const directory=path.resolve(directoryArg);
const tasks=JSON.parse(fs.readFileSync(path.join(directory,'tasks.json'),'utf8')).tasks;
const baseline=path.join(path.dirname(directory),'pool-runtime-cohort');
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
const report={diagnosticOnly:true,accepted:false,completed:0,total:tasks.length,missing:[],differences:[],coverageChanges:[]};
for(const task of tasks){
    if(!fs.existsSync(task.output)){report.missing.push(task.name);continue;}
    const value=JSON.parse(fs.readFileSync(task.output,'utf8'));
    const previous=JSON.parse(fs.readFileSync(path.join(baseline,'pool-runtime-'+task.name+'.json'),'utf8'));
    ++report.completed;
    if(value.runner)assert.equal(value.runner,hash(task.runner),task.name+':runner');
    for(const key of new Set([...Object.keys(previous),...Object.keys(value)])){
        if(sourceFields.has(key))continue;
        const difference=firstDifference(previous[key],value[key],key);if(!difference)continue;
        (coverageFields.has(key)?report.coverageChanges:report.differences).push({name:task.name,...difference});
    }
}
fs.writeFileSync(path.join(directory,'audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({completed:report.completed,total:report.total,differences:report.differences,coverageChanges:report.coverageChanges.length},null,2));
