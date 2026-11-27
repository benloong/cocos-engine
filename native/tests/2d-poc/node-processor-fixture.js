function installNodeProcessorObserver(override){
    const setup=jsb.Node._installEventPrototype,state=globalThis.__nodeProcessorState={early:0,reads:0,probed:false,apiCalls:0};
    if(setup?.length!==4)return;
    const wrapped=function(...args){if(args.length===4){++state.early;state.processor=args[3].processor;
        if(override){state.selected=function(type){return ['mouse-down','mouse-enter','mouse-move','mouse-leave','mouse-up','mouse-wheel'].includes(type);};Object.defineProperty(state.processor.prototype,'_isMouseEvent',{configurable:true,get(){++state.reads;return state.selected;}});}
        if(override){const original=jsb.Node._hasEvent;Object.defineProperty(jsb.Node,'_hasEvent',{configurable:true,get(){return function(...values){++state.apiCalls;return Reflect.apply(original,this,values);};}});}
        const reads=state.reads,answer=Reflect.apply(setup,this,args);state.probed=reads!==state.reads;return answer;
    }return Reflect.apply(setup,this,args);};Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Node._installEventPrototype=wrapped;
}
function installNodeProcessorFixture(cc,mode,override){
    const {director,DirectorEvent:E}=cc,native=mode==='ON',restart=['ON','OLD'].includes(mode),load=director.loadScene;
    const check=(ok,why)=>{if(!ok)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native node processor'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('NODE_PROCESSOR_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'node-processor-restarted',restarted=jsb.fileUtils.isFileExist(marker),state=globalThis.__nodeProcessorState;
        const descriptor=Object.getOwnPropertyDescriptor,define=Object.defineProperty,symbol=Symbol('value'),large=(1n<<229n)+23n,sentinel=Symbol('error'),trace=[],cases={},observations=[];
        const nodes=[],fresh=()=>{const node=new cc.Node('processor probe');nodes.push(node);return node.eventProcessor;};
        const processor=fresh(),prototype=Object.getPrototypeOf(processor);
        const names=['on','once','off','emit','dispatchEvent','hasEventListener','targetOff','_isTouchEvent','_isMouseEvent','_hasTouchListeners','_hasMouseListeners','_hasPointerListeners','_tryEmittingAddEvent'];
        let nodePrototype=prototype;while(nodePrototype&&!descriptor(nodePrototype,'node'))nodePrototype=Object.getPrototypeOf(nodePrototype);const functions=names.map(name=>prototype[name]),getter=descriptor(nodePrototype,'node').get;
        const signatures=[...functions,getter].map(fn=>Function.prototype.toString.call(fn).includes('[native code]'));
        if(mode==='OFF'){
            const trace=[],owner={},callback=function(...values){check(this===owner&&values.length===5&&values[0]===symbol&&values[1]===large,'portable raw event');trace.push('callback');};
            processor.on('portable',callback,owner);processor.emit('portable',symbol,large);check(trace.length===1&&processor.hasEventListener('portable',callback,owner),'portable on/emit/has');processor.off('portable',callback,owner);check(!processor.hasEventListener('portable'),'portable off');processor.once('portable',callback,owner);processor.emit('portable',symbol,large);processor.emit('portable',symbol,large);check(trace.length===2,'portable once');processor.targetOff(owner);nodes.forEach(node=>node._destroyImmediate());
            jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,portable:true,cases:{events:true},raw:{symbol:true,large:true},signatures,early:state.early,observations:[],collected:false}),marker+'.0.json');console.log('NODE_PROCESSOR '+JSON.stringify({id:0}));cc.game.end();return;
        }
        check(signatures.every((value,i)=>value===(native&&!(override&&i===8))),'native methods');check(state.early===(native?1:0)&&!state.probed,'metadata/getter');
        check(!Object.hasOwn(jsb,'NodeEventProcessor')&&!Object.hasOwn(cc,'NativeNodeEventProcessor'),'private processor export');
        const lengths=[3,3,3,1,1,3,1,1,1,0,0,0,1];functions.forEach((fn,i)=>{if(!(override&&i===8))check(fn.length===lengths[i]&&fn.name===(i<6?'':names[i]),'method shape');});check(getter.name==='get node'&&getter.length===0,'node getter');
        const driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const result=attempt(name,owner,method,args);if(result.threw)throw result.error;return result.value;};
        const invoke=(name,method,args=[])=>call(name,processor,method,args);
        const saved=new Map(),patch=(owner,name,value)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,descriptor(owner,name));define(owner,name,{configurable:true,...value});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,value]of fields){if(value)define(owner,name,value);else delete owner[name];}saved.clear();};
        check(invoke('node',getter)===nodes[0],'node identity');
        const owner={},callback=function(a,b,c,d,e){'use strict';check(this===owner&&arguments.length===5,'callback receiver/arity');trace.push([a,b,c,d,e]);};
        check(invoke('on',functions[0],['data',callback,owner])===callback,'on return');invoke('duplicate',functions[0],['data',callback,owner]);check(invoke('has',functions[5],['data',callback,owner])===true,'has callback');
        invoke('emit',functions[3],['data',1,2,3,4,5,6]);check(trace.length===1&&JSON.stringify(trace[0])==='[1,2,3,4,5]','emit values/dedup');trace.length=0;
        invoke('rawEmit',functions[3],['data',symbol,large]);const raw={symbol:trace[0][0]===symbol,large:trace[0][1]===large};check(raw.symbol===native&&raw.large===native,'raw argument calibration');trace.length=0;
        invoke('off',functions[2],['data',callback,owner]);check(invoke('empty',functions[5],['data'])===false,'off empty');
        invoke('once',functions[1],['once',callback,owner]);invoke('onceEmit',functions[3],['once',7]);invoke('onceEmpty',functions[3],['once',8]);check(trace.length===1&&trace[0][0]===7,'once');trace.length=0;
        const applied=function(){throw Error('apply override ignored');};
        try{patch(applied,'apply',{get(){trace.push('apply:get');return function(receiver,args){check(this===applied&&receiver===large&&args.length===5&&args[0]===3,'actual apply');trace.push('apply');return symbol;};}});invoke('onApply',functions[0],['apply',applied,large]);invoke('emitApply',functions[3],['apply',3]);invoke('offApply',functions[2],['apply',applied,large]);cases.apply=trace.splice(0);}finally{restore();}
        const throwing=function(){throw sentinel;};invoke('onError',functions[0],['error',throwing]);check(attempt('emitError',processor,functions[3],['error']).error===sentinel,'raw callback error');invoke('offError',functions[2],['error',throwing]);
        const invalid=new cc.Node('invalid receiver');invalid._destroyImmediate();invoke('invalidOn',functions[0],['invalid',throwing,invalid]);check(invoke('invalidHas',functions[5],['invalid',throwing,invalid])===false,'invalid has');invoke('invalidEmit',functions[3],['invalid']);
        const capture=(event,targets)=>{check(event.target===nodes[0]&&event.currentTarget===nodes[0]&&targets===undefined,'dispatch capture');trace.push('capture');};
        const bubble=event=>{check(event.target===nodes[0],'dispatch target');trace.push('bubble');};invoke('captureOn',functions[0],['phase',capture,owner,true]);invoke('bubbleOn',functions[0],['phase',bubble,owner]);invoke('dispatch',functions[4],[new cc.Event('phase',true)]);cases.dispatch=trace.splice(0);check(cases.dispatch.join()==='capture,bubble','dispatch phases');invoke('targetOff',functions[6],[owner]);check(!invoke('targetEmpty',functions[5],['phase']),'targetOff');
        const adapters=[processor.capturingTarget,processor.bubblingTarget],adapterNames=['on','off','hasEventListener','clear','removeAll'];
        const adapterSignatures=adapters.flatMap(adapter=>adapterNames.map(name=>Function.prototype.toString.call(adapter[name]).includes('[native code]')));check(adapterSignatures.every(value=>value===native),'native adapters');
        adapters.forEach((adapter,index)=>{call('adapterOn:'+index,37,adapter.on,['adapter',callback,owner]);check(call('adapterHas:'+index,symbol,adapter.hasEventListener,['adapter',callback,owner])===true,'lexical adapter');call('adapterRemove:'+index,null,adapter.removeAll,[owner]);check(!call('adapterEmpty:'+index,37,adapter.hasEventListener,['adapter']),'adapter removal');call('adapterClear:'+index,null,adapter.clear);});
        try{const actual=jsb.Node;patch(actual,'_hasEvent',{get(){trace.push('callee');return function(node,type,cb,target,capture){check(this===actual&&node===nodes[0]&&typeof cb==='number'&&typeof target==='number'&&typeof capture==='boolean','actual query args');trace.push('has:'+type);return symbol;};}});patch(globalThis,'String',{get(){trace.push('String:callee');return function(value){trace.push('String');return 'converted';};}});check(call('queryOrder',null,adapters[1].hasEventListener,[large])===symbol,'query raw result');cases.queryOrder=trace.splice(0);}finally{restore();}
        try{patch(processor,'node',{get(){trace.push('node');return nodes[0];}});patch(jsb.Node,'_emitEvent',{get(){trace.push('callee');return function(node,type,value){check(node===nodes[0]&&type==='order'&&value===large,'actual emit args');trace.push('emit');};}});patch(globalThis,'String',{value(value){trace.push('String');return value;}});invoke('emitOrder',functions[3],['order',large]);cases.emitOrder=trace.splice(0);}finally{restore();}
        const migrated=fresh(),legacy=new cc.CallbacksInvoker(),legacyOwner={};legacy.on('early',callback,legacyOwner);migrated.bubblingTarget=legacy;call('migrate',migrated,functions[0],['new',()=>{}]);check(call('migratedHas',migrated,functions[5],['early',callback,legacyOwner])===true&&!legacy.hasEventListener('early'),'early listener handoff');call('migrationClear',migrated,migrated.bubblingTarget.clear);cases.migration=true;
        const control=fresh();check(call('touchType',control,functions[7],['touch-start'])===true&&call('mouseType',control,functions[8],['mouse-down'])===true,'pointer types');check(call('nonPointer',control,functions[7],[symbol])===false,'strict type');
        cases.pointerTypes=true;
        nodes.forEach(node=>node._destroyImmediate());
        let weakNode,weakCallback,weakAdapter;
        (function(){const node=new cc.Node('processor cycle'),p=node.eventProcessor,callback=()=>node;p.on('cycle',callback);weakNode=new WeakRef(node);weakCallback=new WeakRef(callback);weakAdapter=new WeakRef(p.bubblingTarget);})();
        driver.owner=driver.method=driver.args=driver.result=null;
        for(let i=0;i<5;++i){await new Promise(resolve=>director.once(E.END_FRAME,resolve));jsb.garbageCollect();}
        const collected=!weakNode.deref()&&!weakCallback.deref()&&!weakAdapter.deref();check(collected===!['OFF'].includes(mode),'processor cycle');
        check(!override||state.apiCalls>0,'early private API override retained');
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,cases,raw,signatures,adapterSignatures,collected,observations,early:state.early,getterNotProbed:!state.probed}),marker+'.'+id+'.json');console.log('NODE_PROCESSOR '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
