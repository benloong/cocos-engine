function installInvokerObserver(override) {
    const setup=jsb.Director?._installPointerSources,state=globalThis.__invokerState={early:0,reads:0,probed:false};
    if(setup?.length!==9)return;
    const wrapped=function(...args){
        if(args.length!==2||args[1]!=='callbacks-invoker')return Reflect.apply(setup,this,args);
        ++state.early;state.legacy=args[0].constructor;state.prototype=args[0].prototype;
        if(override){state.selected=function(cb){this._offCallback=cb;return cb;};state.constructorValue=function ChangedConstructor(){};
            Object.defineProperty(state.prototype,'_registerOffCallback',{configurable:true,get(){++state.reads;return state.selected;}});
            Object.defineProperty(state.prototype,'constructor',{configurable:true,get(){++state.reads;return state.constructorValue;}});}
        const reads=state.reads,saved=Object.getOwnPropertyDescriptor(Object.prototype,'value');
        try{if(override)Object.defineProperty(Object.prototype,'value',{configurable:true,get(){throw Error('inherited descriptor value');}});const result=Reflect.apply(setup,this,args);state.constructor=result;return result;}
        finally{state.probed=state.reads!==reads;if(override){if(saved)Object.defineProperty(Object.prototype,'value',saved);else delete Object.prototype.value;}}
    };
    Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Director._installPointerSources=wrapped;
}
function installInvokerFixture(cc,mode,override){
    const {director,CallbacksInvoker:Invoker,DirectorEvent:E}=cc,native=mode==='ON',nativeMethods=['ON','BEFORE'].includes(mode),restart=['ON','OLD'].includes(mode),load=director.loadScene;
    const check=(ok,why)=>{if(!ok)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native invoker'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('INVOKER_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'invoker-restarted',restarted=jsb.fileUtils.isFileExist(marker),state=globalThis.__invokerState;
        const descriptor=Object.getOwnPropertyDescriptor,define=Object.defineProperty,symbol=Symbol('value'),large=(1n<<229n)+23n,sentinel=Symbol('error');
        const cases={},storage={},observations=[],trace=[],driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const value=attempt(name,owner,method,args);if(value.threw)throw value.error;return value.value;};
        const construct=(name,target=Invoker,args=[])=>call(name,null,function(){return Reflect.construct(Invoker,args,target);});
        const saved=new Map(),patch=(owner,name,value)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,descriptor(owner,name));define(owner,name,{configurable:true,...value});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,value]of fields){if(value)define(owner,name,value);else delete owner[name];}saved.clear();};
        check(Function.prototype.toString.call(Invoker).includes('[native code]')===native&&Invoker.name==='CallbacksInvoker'&&Invoker.length===0,'constructor metadata');
        check(!Object.hasOwn(jsb,'CallbacksInvoker')&&!Object.hasOwn(jsb,'CallbackList')&&!Object.hasOwn(jsb,'CallbackInfo'),'internal namespace export');
        check(state.early===(native?1:0)&&!state.probed,'handoff/getter');
        const methods=['on','hasEventListener','removeAll','off','emit','clear','_registerOffCallback'];
        const signatures=methods.map(name=>Function.prototype.toString.call(Invoker.prototype[name]).includes('[native code]'));
        check(signatures.every((value,index)=>value===(nativeMethods&&!(override&&index===6))),'method signatures');
        if(native){check(Invoker===state.constructor&&Invoker.prototype===state.prototype&&Invoker!==state.legacy,'internal module identity');check(Invoker.prototype.constructor===(override?state.constructorValue:Invoker),'constructor descriptor adaptation');}
        for(const name of ['name','length','prototype']){const d=descriptor(Invoker,name);check(!d.writable&&!d.enumerable&&d.configurable===(name!=='prototype'),'class descriptors');}
        check(Object.getPrototypeOf(Invoker)===Function.prototype&&Object.getPrototypeOf(Invoker.prototype)===Object.prototype,'class chains');
        check(attempt('classCall',null,Invoker,[symbol]).error instanceof TypeError,'class without new');
        const value=construct('construct',Invoker,[symbol,large]);storage.fresh=inspectNativeCallbacks(value).privateTable;check(storage.fresh===native,'private constructor storage');
        check(Object.getPrototypeOf(value)===Invoker.prototype&&value instanceof Invoker&&Object.hasOwn(value,'_offCallback')&&value._offCallback===undefined,'instance shape');
        const table=value._callbackTable;check(Object.getPrototypeOf(table)===null&&Reflect.ownKeys(table).length===0,'default dictionary');
        class Derived extends Invoker{constructor(...args){super(...args);this.marker=symbol;}}
        const derived=call('derived',null,function(){return new Derived(large);});check(derived instanceof Derived&&derived instanceof Invoker&&derived.marker===symbol,'derived instance');storage.derived=inspectNativeCallbacks(derived).privateTable;check(storage.derived===native,'private derived storage');
        const prototype={};function Target(){}Target.prototype=prototype;
        const proxyTarget=new Proxy(Target,{get(owner,key,receiver){if(key==='prototype')trace.push('prototype');return Reflect.get(owner,key,receiver);}});
        try{const create=Object.create;patch(Object,'create',{get(){trace.push('create:callee');return function(value){trace.push('create');return Reflect.apply(create,this,[value]);};}});const made=construct('newTargetOrder',proxyTarget);check(Object.getPrototypeOf(made)===prototype,'newTarget prototype');cases.newTarget=trace.splice(0);}finally{restore();}
        Target.prototype=37;const primitive=construct('primitivePrototype',Target);check(Object.getPrototypeOf(primitive)===Object.prototype,'intrinsic prototype fallback');
        const badTarget=new Proxy(Target,{get(owner,key,receiver){if(key==='prototype')throw sentinel;return Reflect.get(owner,key,receiver);}});check(attempt('prototypeError',null,function(){return Reflect.construct(Invoker,[],badTarget);}).error===sentinel,'prototype raw error');
        check(attempt('invalidNewTarget',null,function(){return Reflect.construct(Invoker,[],()=>{});}).error instanceof TypeError,'invalid newTarget');
        let supplied;function SetterTarget(){}SetterTarget.prototype={set _callbackTable(value){trace.push('setter');supplied=value;define(this,'saved',{value});}};
        const setter=construct('setter',SetterTarget);check(setter.saved===supplied&&!Object.hasOwn(setter,'_callbackTable'),'inherited setter');storage.setter=inspectNativeCallbacks(setter).owned;check(!storage.setter,'setter storage kept');cases.setter=trace.splice(0);
        let offTable;function OffSetter(){}OffSetter.prototype=Object.create(Invoker.prototype);define(OffSetter.prototype,'_offCallback',{configurable:true,set(value){check(value===undefined,'optional field value');offTable=this._callbackTable;check(descriptor(this,'_callbackTable').value===offTable,'ordinary table during off setter');Invoker.prototype.on.call(this,'seed',()=>{});check(offTable.seed.callbackInfos.length===1,'setter sees populated table');trace.push('offSetter');}});
        const offSetter=construct('offSetter',OffSetter);check(offSetter._callbackTable===offTable&&!Object.hasOwn(offSetter,'_offCallback'),'off setter identity');storage.offSetter=inspectNativeCallbacks(offSetter).owned;check(!storage.offSetter,'off setter storage kept');cases.offSetter=trace.splice(0);offSetter.clear();
        function ThrowOff(){}define(ThrowOff.prototype,'_offCallback',{set(){throw sentinel;}});check(attempt('offSetterError',null,function(){return Reflect.construct(Invoker,[],ThrowOff);}).error===sentinel,'off setter error');
        function ThrowTarget(){}ThrowTarget.prototype={set _callbackTable(value){throw sentinel;}};check(attempt('setterError',null,function(){return Reflect.construct(Invoker,[],ThrowTarget);}).error===sentinel,'setter error');
        function Readonly(){}define(Readonly.prototype,'_callbackTable',{value:symbol,writable:false});check(attempt('readonly',null,function(){return Reflect.construct(Invoker,[],Readonly);}).error instanceof TypeError,'strict readonly');
        function ProxyTarget(){}ProxyTarget.prototype=new Proxy({},{set(owner,name,value,receiver){trace.push('set:'+String(name));return Reflect.set(owner,name,value,receiver);}});const proxy=construct('proxyPrototype',ProxyTarget);check(Object.hasOwn(proxy,'_callbackTable'),'inherited proxy assignment');storage.proxy=inspectNativeCallbacks(proxy).owned;check(!storage.proxy,'proxy prototype storage kept');cases.proxy=trace.splice(0);
        try{const map=new Proxy({},{set(owner,name,value,receiver){trace.push('set:'+name);return Reflect.set(owner,name,value,receiver);},deleteProperty(owner,name){trace.push('delete:'+name);return Reflect.deleteProperty(owner,name);}});patch(Object,'create',{value(){trace.push('create');return map;}});const custom=construct('customCreate');check(custom._callbackTable===map,'custom table identity');storage.custom=inspectNativeCallbacks(custom).owned;check(!storage.custom,'custom table storage kept');cases.custom=trace.splice(0);
            patch(Object,'create',{value(){return Object.freeze({});}});check(attempt('frozenMap',null,function(){return new Invoker();}).error instanceof TypeError,'strict map');
            patch(Object,'create',{value(){throw sentinel;}});check(attempt('createError',null,function(){return new Invoker();}).error===sentinel,'create error');
        }finally{restore();}
        const iterator=descriptor(Array.prototype,Symbol.iterator);
        try{patch(Array.prototype,Symbol.iterator,{get(){throw sentinel;}});check(construct('ignoresArguments',Invoker,[symbol,large]) instanceof Invoker,'base constructor does not spread');}finally{define(Array.prototype,Symbol.iterator,iterator);restore();}
        let count=0;const receiver={},callback=function(...args){check(this===receiver&&args.length===5&&args[0]===symbol&&args[1]===large,'event values');++count;};
        value.on('data',callback,receiver,true);call('onceEmit',value,value.emit,['data',symbol,large]);call('onceEmpty',value,value.emit,['data',symbol,large]);check(count===1,'once count');cases.once=count;value.clear();
        const hook=()=>{++count;};call('offHook',value,value._registerOffCallback,[hook]);call('off',value,value.off,['missing']);check(count===2,'off hook count');value._offCallback=undefined;
        const Mixed=cc.Eventify(Invoker),mixed=call('eventifyBase',null,function(){return new Mixed();});storage.mixed=inspectNativeCallbacks(mixed).privateTable;check(storage.mixed===nativeMethods&&mixed instanceof Invoker&&mixed instanceof Mixed,'eventify composition');
        if(native){const escaped=call('legacyConstruct',null,function(){return new state.legacy();});check(escaped instanceof Invoker&&Object.getPrototypeOf(escaped)===Invoker.prototype,'escaped constructor identity');check(!inspectNativeCallbacks(escaped).privateTable,'escaped legacy body retained');}
        let weakOwner,weakCallback;
        (function(){const owner=new Invoker(),callback=()=>owner;owner.on('cycle',callback);weakOwner=new WeakRef(owner);weakCallback=new WeakRef(callback);})();
        driver.owner=driver.method=driver.args=driver.result=null;
        for(let i=0;i<5;++i){await new Promise(resolve=>director.once(E.END_FRAME,resolve));jsb.garbageCollect();}
        const collected=!weakOwner.deref()&&!weakCallback.deref();check(collected===nativeMethods,'cycle calibration');
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,cases,storage,signatures,collected,observations,early:state.early,getterNotProbed:!state.probed,hidden:!('_installPointerSources'in(jsb.Director||{}))}),marker+'.'+id+'.json');console.log('INVOKER '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
