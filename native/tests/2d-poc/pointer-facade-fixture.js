function installPointerFacadeObserver(override){
    const setup=jsb.Director?._installPointerDispatcher,state=globalThis.__pointerFacadeState={early:0,reads:0,sets:0};
    if(typeof setup!=='function')return;
    const wrapped=function(value){
        if(value&&typeof value==='object'&&value.source){++state.early;state.metadata=value;state.setup=setup;
            if(override)Object.defineProperty(value.source,'onThrowException',{configurable:true,get(){++state.reads;return state.throwMethod;},set(method){++state.sets;state.throwMethod=method;}});
        }
        return Reflect.apply(setup,this,arguments);
    };
    Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Director._installPointerDispatcher=wrapped;
}
function installPointerFacadeFixture(cc,mode,override){
    const {director,DirectorEvent:E}=cc,native=mode==='ON',restart=['ON','OLD'].includes(mode),load=director.loadScene;
    const check=(ok,why)=>{if(!ok)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native pointer facade'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('POINTER_FACADE_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'pointer-facade-restarted',restarted=jsb.fileUtils.isFileExist(marker),state=globalThis.__pointerFacadeState,source=globalThis.__pointerFacadeSource;
        const descriptor=Object.getOwnPropertyDescriptor,define=Object.defineProperty,symbol=Symbol('value'),large=(1n<<229n)+23n,sentinel=Symbol('error'),trace=[],cases={},observations=[];
        const driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const value=attempt(name,owner,method,args);if(value.threw)throw value.error;return value.value;};
        const saved=new Map(),patch=(owner,name,value)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,descriptor(owner,name));define(owner,name,{configurable:true,...value});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,value]of fields){if(value)define(owner,name,value);else delete owner[name];}saved.clear();};
        if(mode==='OFF'){
            const names=['addPointerEventProcessor','removePointerEventProcessor','_markListDirty','onThrowException','_updatePointerEventProcessorList','_sortPointerEventProcessorList','dispatchEvent'];
            const node=new cc.Node('portable facade'),processor=node.eventProcessor;
            call('registryAdd',source,source.addPointerEventProcessor,[processor]);call('registryFlush',source,source._updatePointerEventProcessorList);check(source._pointerEventProcessorList.includes(processor),'portable registry identity');
            call('registryDirty',source,source._markListDirty);check(source._isListDirty===true,'portable dirty');call('registryRemove',source,source.removePointerEventProcessor,[processor]);call('registryFlushRemoved',source,source._updatePointerEventProcessorList);check(!source._pointerEventProcessorList.includes(processor)&&source._inDispatchCount===0,'portable registry removal');
            call('registrySort',source,source._sortPointerEventProcessorList);call('registryRecover',source,source.onThrowException);
            const event=new cc.EventMouse(cc.Input.EventType.MOUSE_MOVE,false);event.setLocation(3,7);check(call('emptyDispatch',source,source.dispatchEvent,[event])===true,'portable empty dispatch');node._destroyImmediate();
            jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,facade:false,cases:{registry:true,emptyDispatch:true},observations,signatures:names.map(name=>Function.prototype.toString.call(source[name]).includes('[native code]')),collected:null,early:state.early}),marker+'.0.json');console.log('POINTER_FACADE '+JSON.stringify({id:0}));cc.game.end();return;
        }
        const names=['addPointerEventProcessor','removePointerEventProcessor','_markListDirty','onThrowException','_updatePointerEventProcessorList','_sortPointerEventProcessorList','dispatchEvent'];
        const fields=['_inDispatchCount','_isListDirty','_pointerEventProcessorList','_processorListToAdd','_processorListToRemove'];
        const methods=names.map(name=>source[name]),getters=fields.map(name=>descriptor(source,name).get),functions=[...methods,...getters];
        const signatures=functions.map(fn=>Function.prototype.toString.call(fn).includes('[native code]'));check(signatures.every(flag=>flag===native),'native functions');
        check(state.early===(native?1:0)&&(!override||state.sets===1&&state.reads>=1),'bootstrap/accessor');
        const lengths=[1,1,0,0,0,0,1,0,0,0,0,0];functions.forEach((fn,i)=>check(fn.length===lengths[i]&&fn.name===(i<7?'':'get'),'method metadata'));
        for(const name of fields){const d=descriptor(source,name);check(d.configurable&&d.enumerable&&!d.set,'getter descriptor');}
        const ops=[0,1,2,3,6,7,11,4,5,8,9,10],values=[symbol,large,symbol,large,symbol,large,symbol,large,symbol,large,symbol,large];
        try{
            const custom={get _pointerDispatcher(){trace.push('callee');return function(op,value){check(this===custom&&op===ops[trace.filter(x=>x==='call').length],'actual command');trace.push('call');cases['arg:'+op]=value===([0,1,11].includes(op)?values[ops.indexOf(op)]:undefined);return large;};}};
            patch(globalThis.jsb,'Director',{get(){trace.push('director');return custom;}});
            functions.forEach((fn,i)=>{const result=call('command:'+ops[i],37,fn,[values[i]]);check(result===(i<6?undefined:large),'void/raw return');});
            cases.callOrder=trace.splice(0);
        }finally{restore();}
        // Getter arrows ignore supplied arguments: their actual value is undefined.
        try{
            const actual=jsb.Director;
            patch(actual,'_pointerDispatcher',{value(op,value){trace.push(op);if(op>=4&&op<=10&&op!==6&&op!==7)check(value===undefined,'getter ignores arguments');return symbol;}});
            getters.forEach((fn,i)=>check(call('getter:'+i,null,fn,[large])===symbol,'raw getter result'));
            cases.getters=trace.splice(0);
            patch(actual,'_pointerDispatcher',{get(){throw sentinel;}});check(attempt('calleeError',null,methods[2]).error===sentinel,'raw callee error');
            patch(actual,'_pointerDispatcher',{value(){throw large;}});check(attempt('operationError',null,methods[3]).error===large,'raw operation error');
        }finally{restore();}
        try{patch(globalThis,'jsb',{get(){throw sentinel;}});check(attempt('namespaceError',null,methods[2]).error===sentinel,'namespace error');}finally{restore();}
        try{const actual=jsb.Director;patch(globalThis,'jsb',{get(){return symbol;}});patch(Symbol.prototype,'Director',{get(){'use strict';check(this===symbol,'primitive namespace receiver');return actual;}});patch(actual,'_pointerDispatcher',{value(){return large;}});check(call('primitiveNamespace',null,methods[6],[symbol])===large,'primitive namespace');}finally{restore();}
        try{patch(jsb,'Director',{get(){return large;}});patch(BigInt.prototype,'_pointerDispatcher',{get(){'use strict';check(this===large,'primitive director getter receiver');return function(){'use strict';check(this===large,'primitive director callee receiver');return symbol;};}});check(call('primitiveDirector',null,methods[6],[large])===symbol,'primitive director');}finally{restore();}
        // A thrown operation restores the shared event caller before the next call.
        try{const actual=jsb.Director;patch(actual,'_pointerDispatcher',{value(){return symbol;}});check(call('afterError',null,methods[6],[large])===symbol,'restored caller');}finally{restore();}
        const callbacks=globalThis.__pointerFacadeCallbacks;
        try{const actual=jsb.Director;patch(actual,'_pointerDispatcher',{value(op,value){check(op===1&&value===large,'registered command arguments');trace.push('command');return symbol;}});call('registeredCallback',callbacks,callbacks.emit,[1,large]);cases.registeredCallback=trace.splice(0);
            patch(methods[1],'call',{get(){trace.push('call:get');return function(target,...args){check(this===methods[1]&&target===source&&args.length===5&&args[0]===large,'registered callback call override');trace.push('call');return symbol;};}});call('registeredCallOverride',callbacks,callbacks.emit,[1,large]);cases.registeredCallOverride=trace.splice(0);
        }finally{restore();}
        functions.forEach(fn=>check(attempt('nonconstructible',null,function(){return Reflect.construct(fn,[]);}).error instanceof TypeError,'method constructor'));
        const node=new cc.Node('facade registry'),processor=node.eventProcessor;
        call('registryAdd',null,methods[0],[processor]);call('registryFlush',null,methods[4]);
        const entries=call('registryList',null,getters[2]);check(entries.includes(processor),'registry identity');
        call('registryDirty',null,methods[2]);check(call('registryIsDirty',null,getters[1])===true,'dirty state');
        call('registryRemove',null,methods[1],[processor]);call('registryFlushRemoved',null,methods[4]);check(!call('registryEmpty',null,getters[2]).includes(processor),'registry removal');
        check(call('registryDepth',null,getters[0])===0,'dispatch depth');call('registrySort',null,methods[5]);call('registryRecover',null,methods[3]);
        cases.registry=true;
        const event=new cc.EventMouse(cc.Input.EventType.MOUSE_MOVE,false);event.setLocation(3,7);
        check(call('emptyDispatch',null,methods[6],[event])===true,'empty dispatch');cases.emptyDispatch=true;
        node._destroyImmediate();
        const closeFailure=Symbol('close');
        const iterable=()=>({[Symbol.iterator](){trace.push('iterator');return{next(){trace.push('next');return{done:false,value:symbol};},get return(){trace.push('return:get');return function(){trace.push('return');throw closeFailure;};}};}});
        const reference=attempt('iteratorReference',null,function(){for(const item of iterable()){trace.push('body');throw sentinel;}});check(reference.error===sentinel,'reference close throw');cases.iteratorClose=trace.splice(0);
        if(native){
            const original=state.metadata,fake={_pointerEventProcessorList:{slice(){return iterable();}}};for(const name of names)fake[name]=()=>{};
            const callbacks={off(){},on(op){if(op===2)fake.addPointerEventProcessor=()=>{trace.push('body');throw sentinel;};}};
            try{const result=attempt('bootstrapClose',null,function(){return state.setup({...original,source:fake,processor:{callbacksInvoker:callbacks}});});check(result.error===sentinel,'native close throw');check(JSON.stringify(trace.splice(0))===JSON.stringify(cases.iteratorClose),'native iterator close order');}
            finally{call('bootstrapRestore',null,state.setup,[original]);}
        }
        let weakMethod,weakOwner;
        (function(){const method=descriptor(source,'_isListDirty').get,owner={method};method.owner=owner;weakMethod=new WeakRef(method);weakOwner=new WeakRef(owner);define(source,'_isListDirty',{configurable:true,get(){return false;}});})();
        driver.owner=driver.method=driver.args=driver.result=null;
        // The fixture's function array otherwise intentionally retains its getters.
        functions.length=0;getters[1]=null;
        for(let i=0;i<5;++i){await new Promise(resolve=>director.once(E.END_FRAME,resolve));jsb.garbageCollect();}
        const collected=!weakMethod.deref()&&!weakOwner.deref();check(collected,'removed getter cycle retained');
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,signatures,cases,observations,collected,early:state.early}),marker+'.'+id+'.json');console.log('POINTER_FACADE '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
