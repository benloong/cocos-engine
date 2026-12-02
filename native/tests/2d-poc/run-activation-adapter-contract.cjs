'use strict';
// Compile the actual thin-shell dispatcher, not a duplicate implementation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),ts=require('typescript');
const {spawnSync}=require('node:child_process');
const [binaryArg,outputArg]=process.argv.slice(2);assert.ok(binaryArg&&outputArg);
const binary=path.resolve(binaryArg),output=path.resolve(outputArg),file=path.resolve(__dirname,'../../../cocos/scene-graph/component.jsb.ts');
assert.ok(!fs.existsSync(output),'Preserve previous evidence');fs.mkdirSync(output,{recursive:true});
const source=fs.readFileSync(file,'utf8'),start=source.indexOf('    const dispatch =',source.indexOf('if (nativeActivation) {')),end=source.indexOf('    // Old native binaries ignore this property',start);
assert.ok(start>=0&&end>start);const dispatcher=source.slice(start,end),events=/const enum ActivationEvent \{[^}]+\}/.exec(source)?.[0];assert.ok(events);
const test=`(function () {
    const check=(v,label)=>{if(!v)throw Error(label);};
    const sentinel=Symbol('original thin cleanup error'),reports=[];
    const timers={resumeTarget(){},pauseTarget(){}};
    const legacyCC={_throw(value){reports.push(value);},director:{getScheduler(){return timers;}}};
    const nativeFrames=true,activationState={caller:undefined};
    ${events}
    ${dispatcher}
    dispatch._activationEventProtocol=1;
    jsb.Node._installComponentActivation(dispatch);
    jsb.Node._installDestruction(()=>{});
    jsb.Node.prototype._onPostActivated=()=>{}; // Raw binding has no Node TS shell.
    for(const hook of [ActivationEvent.Disable,ActivationEvent.Destroy])for(const hasCaller of [false,true]){
        const node=new jsb.Node('real dispatcher');
        const script=jsb.Node._createScriptComponent('Thin'+hook+hasCaller,0);
        let fail=true;const calls=[];
        script.onDisable=function(){calls.push('disable');if(fail&&hook===ActivationEvent.Disable)throw sentinel;};
        script.internalOnDestroy=function(){calls.push('destroy');if(fail&&hook===ActivationEvent.Destroy)throw sentinel;};
        check(node._mountComponent(script,64|128),'mount actual dispatcher receiver');
        check(jsb.Node._componentActivation(node,true,false),'activate actual dispatcher receiver');
        const envelope={};activationState.caller=hasCaller?envelope:undefined;
        let caught;try{jsb.Node._requestDestruction(script,true);}catch(value){caught=value;}
        check(hasCaller?caught===undefined&&envelope.error===sentinel:caught===sentinel,'original error uses existing caller or pending exception');
        check(!(jsb.Node._componentFlags(script)&1)&&reports.length===0,'failed cleanup is uncommitted and not reported');
        check(calls.join()===(hook===ActivationEvent.Disable?'disable':'disable,destroy'),'no callback after failed hook');
        fail=false;activationState.caller=undefined;
        jsb.Node._requestDestruction(script,true);
        check(!!(jsb.Node._componentFlags(script)&1),'actual dispatcher cleanup retry');
    }
    const reportedNode=new jsb.Node('reported preload/load'),script=jsb.Node._createScriptComponent('ReportedThin',0);
    script.__preload=script.onLoad=()=>{throw sentinel;};
    check(reportedNode._mountComponent(script,1|2),'mount reporting receiver');
    check(jsb.Node._componentActivation(reportedNode,true,false)&&reports.length===2&&reports.every(v=>v===sentinel),'preload/load batch reporting still completes');
    console.log('ACTIVATION_ADAPTER_CONTRACT_OK cleanup=4 originalSymbol=true callerPreserved=true reportedBatch=2');
    return 'OK';
})();`;
const wrapped='try { '+test+' } catch (error) { console.log("ACTIVATION_ADAPTER_CONTRACT_FAILED " + String(error.stack || error)); throw error; }';
const compiled=ts.transpileModule(wrapped,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.None}}).outputText;
const probe=path.join(output,'actual-dispatch-probe.js'),log=path.join(output,'player.log');fs.writeFileSync(probe,compiled);
const fd=fs.openSync(log,'w');let result;
try{result=spawnSync(binary,['--component-activation-protocol',probe],{cwd:path.resolve(__dirname,'../../..'),stdio:['ignore',fd,fd],windowsHide:true,timeout:30000});}finally{fs.closeSync(fd);}
if(result.error)throw result.error;assert.equal(result.status,0,log);assert.match(fs.readFileSync(log,'utf8'),/ACTIVATION_ADAPTER_CONTRACT_OK/);
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({source:file,sha256:hash(source),dispatcherSHA256:hash(dispatcher),probeSHA256:hash(compiled),binarySHA256:hash(fs.readFileSync(binary)),log,logSHA256:hash(fs.readFileSync(log)),exitCode:result.status,realProductionDispatcher:true,backend:'real V8 with generic se fallback, Native Director OFF'},null,2)+'\n');
console.log('ACTIVATION_ADAPTER_CONTRACT_VERIFIED '+output);
