function installWindowNotifyObserver(override){
    const setup=jsb.Director?._installPointerSources,state=globalThis.__windowNotifyState={early:0,reads:0,probed:false};if(setup?.length!==7&&setup?.length!==8&&setup?.length!==9)return;
    const wrapped=function(...args){
        if(args.length!==2||args[1]!=='view'||!args[0].policies?.eventified)return Reflect.apply(setup,this,args);
        ++state.early;const metadata=args[0].policies.eventified;
        if(override){const original=metadata.descriptors.emit.value;state.original=function(...args){return Reflect.apply(original,this,args);};Object.defineProperty(state.original,'length',{value:6});Object.defineProperty(metadata.prototype,'emit',{configurable:true,get(){++state.reads;return state.original;}});}
        const reads=state.reads,saved=Object.getOwnPropertyDescriptor(Object.prototype,'value');
        try{if(override)Object.defineProperty(Object.prototype,'value',{configurable:true,get(){throw Error('inherited descriptor value');}});return Reflect.apply(setup,this,args);}
        finally{state.probed=reads!==state.reads;if(override){if(saved)Object.defineProperty(Object.prototype,'value',saved);else delete Object.prototype.value;}}
    };Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Director._installPointerSources=wrapped;
}
function installWindowNotifyFixture(cc,mode,override){
    const {director,view,widgetManager:manager,View,Director,DirectorEvent:E}=cc,native=mode==='ON',widgets=mode!=='OFF',restart=['ON','OLD'].includes(mode),load=director.loadScene;
    const check=(value,why)=>{if(!value)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native Window Notifications'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('WINDOW_NOTIFY_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'window-notify-restarted',restarted=jsb.fileUtils.isFileExist(marker),legacy=globalThis.__windowLegacy,adapter=globalThis.__windowAdapter,visible=legacy.visibleRect,state=globalThis.__windowNotifyState;
        const widgetEntries=[['init','value',0],['add','value',1],['remove','value',1],['onResized','value',0],['refreshWidgetOnResized','value',1],['updateAlignment','value',1],['updateOffsetsToStayPut','value',2],['isAligning','get',0],['isAligning','set',1],['_nodesOrderDirty','get',0],['_nodesOrderDirty','set',1]];
        const eventEntries=[['on',4],['once',3],['off',3],['hasEventListener',3],['emit',6],['removeAll',1],['targetOff',1],['clear',0],['_registerOffCallback',1]],eventified=Object.getPrototypeOf(Object.getPrototypeOf(view));
        const functions=widgetEntries.map(([name,part])=>Object.getOwnPropertyDescriptor(manager,name)?.[part]);
        for(const [name]of eventEntries){const descriptor=Object.getOwnPropertyDescriptor(eventified,name);functions.push(descriptor.value||descriptor.get.call(view));}
        functions.push(Object.getOwnPropertyDescriptor(Director.prototype,'root').get);
        const signatures=functions.map((fn,i)=>{const flag=typeof fn==='function'&&Function.prototype.toString.call(fn).includes('[native code]');check(flag===(native&&!(override&&i===15)),'implementation '+i);if(typeof fn==='function'&&(widgets||i>=11))check(fn.length===(i<11?widgetEntries[i][2]:i<20?eventEntries[i-11][1]:0),'length '+i);return flag;});
        check(state.early===(native||mode==='BEFORE'?1:0)&&!state.probed,'metadata/getter');
        const cases={},observations=[],trace=[],symbol=Symbol('value'),sentinel=Symbol('error'),large=(1n<<233n)+19n;
        const driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const result=attempt(name,owner,method,args);if(result.threw)throw result.error;return result.value;};
        const saved=new Map(),patch=(owner,name,descriptor)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,Object.getOwnPropertyDescriptor(owner,name));Object.defineProperty(owner,name,{configurable:true,...descriptor});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,descriptor]of fields){if(descriptor)Object.defineProperty(owner,name,descriptor);else delete owner[name];}saved.clear();};
        check(call('root',{get _root(){trace.push('root');return symbol;}},functions[20])===symbol,'raw root');cases.root=trace.splice(0);check(attempt('rootError',{get _root(){throw sentinel;}},functions[20]).error===sentinel,'root error');check(attempt('rootNull',null,functions[20]).error instanceof TypeError,'null root receiver');
        const eventMethods=Object.fromEntries(eventEntries.map(([name],i)=>[name,functions[11+i]]));
        const make=()=>({_callbackTable:Object.create(null),...eventMethods});
        const owner=make(),target={},callback=function(...args){check(this===target&&args.length===5&&args[0]===symbol&&args[1]===large,'raw event callback');trace.push('callback');};
        check(call('eventOn',owner,owner.on,[symbol,callback,target])===callback,'on return');check(call('eventHas',owner,owner.hasEventListener,[symbol,callback,target])===true,'has');call('eventEmit',owner,owner.emit,[symbol,symbol,large]);cases.event=trace.splice(0);call('eventOff',owner,owner.off,[symbol,callback,target]);check(!owner.hasEventListener(symbol,callback,target),'off');
        let count=0;const once=()=>++count;check(call('eventOnce',owner,owner.once,['once',once])===once,'once return');call('eventOnceEmit',owner,owner.emit,['once']);call('eventOnceEmpty',owner,owner.emit,['once']);check(count===1,'once exactly once');
        call('eventHook',owner,owner._registerOffCallback,[()=>trace.push('off')]);owner.on('remove',callback,target);call('eventTargetOff',owner,owner.targetOff,[target]);cases.off=trace.splice(0);owner._offCallback=undefined;
        const queued=[];const first=()=>{queued.push('first');owner.off('mutation',second);owner.on('mutation',third);};const second=()=>queued.push('second'),third=()=>queued.push('third');owner.on('mutation',first);owner.on('mutation',second);call('eventMutation',owner,owner.emit,['mutation']);cases.mutation=queued;call('eventClear',owner,owner.clear);
        const faulty=make(),rawError=()=>{throw sentinel;};faulty.on('error',rawError);check(attempt('eventError',faulty,faulty.emit,['error']).error===sentinel,'raw callback error');cases.errorFlag=faulty._callbackTable.error.isInvoking;faulty.clear();
        const onceOwner={get on(){trace.push('on:callee');return function(...args){check(this===onceOwner&&args[0]===symbol&&args[1]===large&&args[2]===target&&args[3]===true,'once selected');trace.push('on');return sentinel;};}};check(call('onceOverride',onceOwner,eventMethods.once,[symbol,large,target])===sentinel,'once return raw');cases.once=trace.splice(0);
        if(widgets){
            try{
                const native=jsb.Director;
                patch(native,'_widgetManager',{get(){trace.push('operation:callee');return function(...args){check(this===native,'operation receiver');trace.push(args.map(value=>typeof value==='symbol'?String(value):typeof value==='bigint'?String(value)+'n':value));return sentinel;};}});
                for(const i of [1,2,4,5])check(call('widget:'+i,null,functions[i],[symbol])===undefined,'widget void');call('widgetOffsets',symbol,functions[6],[symbol,large]);call('widgetOffsetsZero',null,functions[6],[symbol,-0]);cases.widgetCalls=trace.splice(0);
                for(const i of [7,9])check(call('widgetGet:'+i,null,functions[i])===sentinel,'raw getter');for(const i of [8,10])check(call('widgetSet:'+i,null,functions[i],[symbol])===undefined,'setter void');cases.widgetFlags=trace.splice(0);
                for(const [name,value]of [['left',{get x(){trace.push('left:x');return symbol;}}],['bottom',{get y(){trace.push('bottom:y');return large;}}],['width',31],['height',37]])patch(visible,name,{get(){trace.push(name);return value;}});
                check(call('widgetResized',symbol,functions[3],[large])===undefined,'resized void');cases.resized=trace.splice(0);
                const selected=()=>{};Object.defineProperty(selected,'bind',{get(){trace.push('bind:callee');return function(value){check(this===selected&&value===manager,'bind receiver');trace.push('bind');return symbol;};}});
                patch(native,'_installNativeWidgets',{value(){check(this===native&&arguments.length===0,'install receiver');trace.push('install');return sentinel;}});patch(manager,'onResized',{get(){trace.push('resized');return selected;}});
                patch(View,'instance',{get(){trace.push('instance');return{get on(){trace.push('on:callee');return function(...args){trace.push(args[0]);check(args[0]==='design-resolution-changed'?args.length===3&&args[1]===selected&&args[2]===manager:args.length===2&&args[1]===symbol,'View registration');return sentinel;};}};}});
                patch(adapter,'on',{get(){trace.push('screen:callee');return function(...args){check(this===adapter&&args.length===2&&args[0]==='window-resize'&&args[1]===symbol,'Screen registration');trace.push('screen');};}});
                check(call('widgetInit',null,functions[0])===undefined,'init void');cases.init=trace.splice(0);
                patch(native,'_widgetManager',{get(){throw sentinel;}});check(attempt('widgetOperationError',null,functions[1],[symbol]).error===sentinel,'operation raw error');
            }finally{restore();}
        }
        for(const [i,fn]of functions.entries())if(typeof fn==='function'&&(widgets||i>=11)&&!(override&&i===15))check(attempt('nonconstructible',null,function(){return Reflect.construct(fn,[]);}).error instanceof TypeError,'method construct');
        let weakOwner,weakCallback;
        (function(){const temporary=make(),callback=()=>temporary;temporary.on('cycle',callback);weakOwner=new WeakRef(temporary);weakCallback=new WeakRef(callback);})();
        driver.owner=driver.args=driver.result=driver.method=null;
        for(let i=0;i<5;++i){await new Promise(resolve=>director.once(E.END_FRAME,resolve));jsb.garbageCollect();}cases.collected=!weakOwner.deref()&&!weakCallback.deref();check(cases.collected===native,'callback cycle calibration');
        const previous=view.getDesignResolutionSize(),policy=view.getResolutionPolicy();call('realDesign',view,view.setDesignResolutionSize,[800,600,cc.ResolutionPolicy.SHOW_ALL]);const window=cc.screen.windowSize;call('realAdapt',view,view._updateAdaptResult,[window.width,window.height,1]);view.setDesignResolutionSize(previous.width,previous.height,policy);cases.real=true;
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,signatures,cases,observations,widgets,early:state.early,getterNotProbed:!state.probed,hidden:!('_installPointerSources'in(jsb.Director||{}))}),marker+'.'+id+'.json');console.log('WINDOW_NOTIFY '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
