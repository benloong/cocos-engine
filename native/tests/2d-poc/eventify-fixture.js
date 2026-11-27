function installEventifyObserver(override){
    const setup=jsb.Director?._installPointerSources,state=globalThis.__eventifyState={early:0,reads:0,probed:false};if(setup?.length!==8&&setup?.length!==9)return;
    const wrapped=function(...args){if(args.length!==2||args[1]!=='eventify')return Reflect.apply(setup,this,args);++state.early;
        if(override){state.selected=function(cb){this._offCallback=cb;return cb;};Object.defineProperty(args[0].prototype,'_registerOffCallback',{configurable:true,get(){++state.reads;return state.selected;}});}
        const reads=state.reads,saved=Object.getOwnPropertyDescriptor(Object.prototype,'value');
        try{if(override)Object.defineProperty(Object.prototype,'value',{configurable:true,get(){throw Error('inherited descriptor value');}});return Reflect.apply(setup,this,args);}
        finally{state.probed=state.reads!==reads;if(override){if(saved)Object.defineProperty(Object.prototype,'value',saved);else delete Object.prototype.value;}}
    };Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Director._installPointerSources=wrapped;
}
function installEventifyFixture(cc,mode,override){
    const {director,Eventify:factory,CallbacksInvoker:Invoker,DirectorEvent:E}=cc,native=mode==='ON',restart=['ON','OLD'].includes(mode),load=director.loadScene;
    const check=(ok,why)=>{if(!ok)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native Eventify'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('EVENTIFY_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'eventify-restarted',restarted=jsb.fileUtils.isFileExist(marker),state=globalThis.__eventifyState;
        const descriptor=Object.getOwnPropertyDescriptor,define=Object.defineProperty,names=Object.getOwnPropertyNames,symbols=Object.getOwnPropertySymbols;
        const storage={},cases={},observations=[],trace=[],sentinel=Symbol('error'),symbol=Symbol('value'),large=(1n<<229n)+23n;
        const driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const value=attempt(name,owner,method,args);if(value.threw)throw value.error;return value.value;};
        const create=(name,base)=>call(name,null,factory,[base]);
        const construct=(name,type,args=[],target=type)=>call(name,null,function(){return Reflect.construct(type,args,target);});
        const saved=new Map(),patch=(owner,name,value)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,descriptor(owner,name));define(owner,name,{configurable:true,...value});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,value]of fields){if(value)define(owner,name,value);else delete owner[name];}saved.clear();};
        check(Function.prototype.toString.call(factory).includes('[native code]')===native,'factory implementation');check(factory.length===1&&factory.name==='Eventify','factory metadata');check(state.early===(native?1:0)&&!state.probed,'metadata/getter');
        class Base{constructor(...args){this.args=args;this.target=new.target;trace.push('base');}}
        const A=create('factory',Base),B=create('factoryAgain',Base);
        check(A!==B&&A.name==='Eventified'&&A.length===0&&Object.getPrototypeOf(A)===Base&&Object.getPrototypeOf(A.prototype)===Base.prototype,'class shape');
        check(A.prototype.once!==B.prototype.once&&A.prototype.targetOff!==B.prototype.targetOff,'fresh class methods');
        const events=['on','once','off','hasEventListener','emit','removeAll','targetOff','clear','_registerOffCallback'];
        const signatures=events.map(name=>Function.prototype.toString.call(A.prototype[name]).includes('[native code]'));check(signatures.every((flag,i)=>flag===(native&&!(override&&i===8))),'method implementation');
        for(const name of ['on','off','emit','hasEventListener','clear','removeAll'])check(A.prototype[name]===Invoker.prototype[name]&&A.prototype[name]===B.prototype[name],'shared invoker identity');
        for(const name of ['prototype','name','length']){const value=descriptor(A,name);check(!value.writable&&!value.enumerable&&(name==='prototype'?!value.configurable:value.configurable),'class descriptors');}
        check(attempt('classWithoutNew',null,A).error instanceof TypeError,'class call');
        const instance=construct('construct',A,[symbol,large]);check(instance instanceof A&&instance instanceof Base&&instance.args[0]===symbol&&instance.args[1]===large&&instance.target===A,'base args/newTarget');cases.construct=trace.splice(0);storage.fresh=inspectNativeCallbacks(instance).privateTable;check(storage.fresh===native,'private fresh table');
        const table=instance._callbackTable;check(Object.getPrototypeOf(table)===null&&Reflect.ownKeys(table).length===0,'dictionary table');
        class Derived extends A{}const derived=construct('derived',Derived,[large]);check(derived.target===Derived&&derived instanceof Derived,'derived newTarget');trace.length=0;
        const asConstructor=construct('factoryConstructor',factory,[Base]);check(asConstructor.name==='Eventified','constructible factory');
        const Null=create('nullBase',null);check(Object.getPrototypeOf(Null)===Function.prototype&&Object.getPrototypeOf(Null.prototype)===null,'extends null shape');check(attempt('nullConstruct',null,function(){return new Null();}).error instanceof TypeError,'null super');
        for(const bad of [undefined,1,symbol,()=>{},{}])check(attempt('invalidBase',null,factory,[bad]).error instanceof TypeError,'invalid base');
        function Bad(){}Bad.prototype=37;check(attempt('invalidPrototype',null,factory,[Bad]).error instanceof TypeError,'invalid parent prototype');
        const badProxy=new Proxy(Base,{get(owner,key,receiver){if(key==='prototype')throw sentinel;return Reflect.get(owner,key,receiver);}});check(attempt('basePrototypeError',null,factory,[badProxy]).error===sentinel,'prototype raw error');
        class Custom{on(){return sentinel;}clear(){return symbol;}once(){throw sentinel;}}const C=create('inherited',Custom);check(!Object.hasOwn(C.prototype,'on')&&C.prototype.on===Custom.prototype.on&&!Object.hasOwn(C.prototype,'clear')&&Object.hasOwn(C.prototype,'once'),'inherited methods');
        const extra=Symbol('extra');try{
            const get=function(){return symbol;};patch(Invoker.prototype,extra,{get,enumerable:true});const F=create('symbolDescriptor',Base),d=descriptor(F.prototype,extra);check(d.get===get&&d.enumerable&&d.configurable,'symbol descriptor');
            const property={ [Symbol.toPrimitive](hint){trace.push(hint);return 'copied';} };
            patch(Invoker.prototype,'copied',{value:large,writable:false});
            const keys={get length(){trace.push('length');return 2n;},get 0(){trace.push('key:0');return 'once';},get 1(){trace.push('key:1');return property;}};
            const own={get concat(){trace.push('concat:callee');return function(value){check(this===own&&value===symbol,'concat receiver');trace.push('concat');return keys;};}};
            patch(Object,'getOwnPropertyNames',{get(){trace.push('names:callee');return function(value){check(this===Object&&value===Invoker.prototype,'names args');trace.push('names');return own;};}});
            patch(Object,'getOwnPropertySymbols',{get(){trace.push('symbols:callee');return function(value){trace.push('symbols');return symbol;};}});
            patch(Object,'getOwnPropertyDescriptor',{get(){trace.push('descriptor:callee');return function(owner,key){trace.push('descriptor');return descriptor(owner,key);};}});
            patch(Object,'defineProperty',{get(){trace.push('define:callee');return function(owner,key,value){trace.push('define');return define(owner,key,value);};}});
            const F2=create('reflectionOrder',Base);check(F2.prototype.copied===large&&!descriptor(F2.prototype,'copied').writable,'dynamic descriptor');cases.reflection=trace.splice(0);
        }finally{restore();}
        try{patch(Object,'getOwnPropertyNames',{value(){throw sentinel;}});check(attempt('reflectionError',null,factory,[Base]).error===sentinel,'reflection error');}finally{restore();}
        const alias={},proxy=new Proxy(alias,{set(owner,key,value,receiver){trace.push('set:'+String(key));return Reflect.set(owner,key,value,receiver);},defineProperty(owner,key,value){trace.push('define:'+String(key));return Reflect.defineProperty(owner,key,value);}});
        function Replacement(...args){trace.push('replacement');check(new.target===A&&args[0]===symbol,'dynamic parent');return proxy;}Object.setPrototypeOf(A,Replacement);
        const returned=construct('dynamicSuper',A,[symbol]);check(returned===proxy&&Object.hasOwn(alias,'_callbackTable'),'returned proxy identity');cases.proxy=trace.splice(0);Object.setPrototypeOf(A,Base);
        let supplied;
        class Setter{set _callbackTable(value){trace.push('setter');supplied=value;define(this,'saved',{value});}}
        const S=create('setterClass',Setter),s=construct('inheritedSetter',S);check(s.saved===supplied&&!Object.hasOwn(s,'_callbackTable'),'inherited setter identity');storage.setter=inspectNativeCallbacks(s).owned;check(!storage.setter,'setter storage kept');cases.setter=trace.splice(0);
        class ThrowSetter{set _callbackTable(value){throw sentinel;}}const TS=create('throwSetterClass',ThrowSetter);check(attempt('setterError',null,function(){return new TS();}).error===sentinel,'setter raw error');
        class OwnField{constructor(){define(this,'_callbackTable',{value:null,writable:true,configurable:false,enumerable:false});}}
        const O=create('ownFieldClass',OwnField),o=construct('ownFieldConstruct',O),od=descriptor(o,'_callbackTable');check(od.value===o._callbackTable&&od.writable&&!od.configurable&&!od.enumerable,'own descriptor');storage.ownField=inspectNativeCallbacks(o).owned;check(!storage.ownField,'own descriptor storage kept');cases.ownField=[od.writable,od.configurable,od.enumerable,Object.getPrototypeOf(od.value)===null];
        class Frozen{constructor(){return Object.freeze({});}}const Fr=create('frozenClass',Frozen);check(attempt('frozenConstruct',null,function(){return new Fr();}).error instanceof TypeError,'frozen field');
        try{
            const map=new Proxy({},{set(owner,key,value,receiver){trace.push('map:set:'+key);return Reflect.set(owner,key,value,receiver);},deleteProperty(owner,key){trace.push('map:delete:'+key);return Reflect.deleteProperty(owner,key);}});
            patch(Object,'create',{get(){trace.push('create:callee');return function(value){check(this===Object&&value===null&&arguments.length===1,'create args');trace.push('create');return map;};}});
            const value=construct('customCreate',A);check(value._callbackTable===map,'custom map identity');storage.custom=inspectNativeCallbacks(value).owned;check(!storage.custom,'custom map storage kept');cases.map=trace.splice(0);
            patch(Object,'create',{value(){return Object.freeze({});}});check(attempt('mapReadonly',null,function(){return new A();}).error instanceof TypeError,'strict map fields');trace.length=0;
            patch(Object,'create',{value(){throw sentinel;}});check(attempt('createError',null,function(){return new A();}).error===sentinel,'create raw error');trace.length=0;
        }finally{restore();}
        const iterator=Array.prototype[Symbol.iterator],iteratorDescriptor=descriptor(Array.prototype,Symbol.iterator);
        try{
            patch(Array.prototype,Symbol.iterator,{get(){trace.push('iterator');return function(){trace.push('iterate');let index=0;return{next(){trace.push('next');return index++?{done:true}:{get done(){trace.push('done');return false;},get value(){trace.push('value');return symbol;}};}};};}});
            const value=construct('customIterator',A,[large]);check(value.args.length===1&&value.args[0]===symbol,'custom spread');cases.iterator=trace.splice(0);
        }finally{define(Array.prototype,Symbol.iterator,iteratorDescriptor);restore();}
        try{
            patch(Array.prototype,Symbol.iterator,{get(){trace.push('iterator');const array=this;delete array[0];define(array,'0',{configurable:true,get(){trace.push('index');array.length=1;return symbol;}});return iterator;}});
            const value=construct('builtinIteratorGetter',A,[large,sentinel]);check(value.args.length===1&&value.args[0]===symbol,'live default iterator length');cases.live=trace.splice(0);
        }finally{define(Array.prototype,Symbol.iterator,iteratorDescriptor);restore();}
        const nativeBase=create('nativeBase',cc.EventTarget),n=construct('nativeSuper',nativeBase);storage.nativeSuper=inspectNativeCallbacks(n).privateTable;check(storage.nativeSuper===native,'native super private table');n.on('data',()=>{});check(n._callbackTable.data.callbackInfos.length===1,'native super table projection');n.clear();
        const receiver={},callback=function(...args){check(this===receiver&&args.length===5&&args[0]===symbol&&args[1]===large,'event values');trace.push('callback');};
        instance.on(symbol,callback,receiver);call('eventEmit',instance,instance.emit,[symbol,symbol,large]);cases.event=trace.splice(0);instance.off(symbol,callback,receiver);
        for(const name of events)if(!(override&&name==='_registerOffCallback'))check(attempt('methodConstruct',null,function(){return Reflect.construct(A.prototype[name],[]);}).error instanceof TypeError,'method construction');
        const hook=()=>{};call('offHook',instance,instance._registerOffCallback,[hook]);check(instance._offCallback===hook,'hook override');instance._offCallback=undefined;
        const inv=construct('invokerConstruct',Invoker);check(Object.getPrototypeOf(inv._callbackTable)===null,'invoker table');
        let weakOwner,weakClass,weakMethod;
        (function(){const Type=factory(class{}),value=new Type(),cb=()=>value;Type.prototype.once.owner=value;value.on('cycle',cb);weakOwner=new WeakRef(value);weakClass=new WeakRef(Type);weakMethod=new WeakRef(Type.prototype.once);})();
        driver.owner=driver.args=driver.method=driver.result=null;
        for(let i=0;i<5;++i){await new Promise(resolve=>director.once(E.END_FRAME,resolve));jsb.garbageCollect();}
        const collected=!weakOwner.deref()&&!weakClass.deref()&&!weakMethod.deref();check(collected===native,'active cycle calibration');
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,storage,cases,observations,signatures,collected,early:state.early,getterNotProbed:!state.probed,hidden:!('_installPointerSources'in(jsb.Director||{}))}),marker+'.'+id+'.json');console.log('EVENTIFY '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
