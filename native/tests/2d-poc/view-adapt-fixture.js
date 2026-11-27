function installViewAdaptObserver(override) {
    const setup = jsb.Director?._installPointerSources;
    const state = globalThis.__viewAdaptState = { early: 0, reads: 0, probed: false };
    if (setup?.length !== 7 && setup?.length !== 8 && setup?.length !== 9) return;
    const wrapped = function (...args) {
        if (args.length !== 2 || args[1] !== 'view') return Reflect.apply(setup, this, args);
        ++state.early;
        if (override) { const original = args[0].descriptors.getScaleX.value; state.selected = function () { return Reflect.apply(original, this, []); }; Object.defineProperty(args[0].prototype, 'getScaleX', { configurable: true, get() { ++state.reads; return state.selected; } }); }
        const reads = state.reads, saved = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
        try { if (override) Object.defineProperty(Object.prototype, 'value', { configurable: true, get() { throw Error('inherited descriptor value'); } }); return Reflect.apply(setup, this, args); }
        finally { state.probed = reads !== state.reads; if (override) { if (saved) Object.defineProperty(Object.prototype, 'value', saved); else delete Object.prototype.value; } }
    };
    Object.defineProperty(wrapped, 'length', { value: setup.length }); jsb.Director._installPointerSources = wrapped;
}
function installViewAdaptFixture(cc, mode, override) {
    const { director, view, screen, settings, ResolutionPolicy } = cc, native = mode === 'ON', restart = ['ON', 'OLD'].includes(mode), load = director.loadScene;
    const check = (ok, why) => { if (!ok) throw Error(why); };
    director.loadScene = function (_name, launched, unloaded) { director.loadScene = load; director.runSceneImmediate(new cc.Scene('View Adaptation'), unloaded, launched); setTimeout(() => run().catch(error => { console.error('VIEW_ADAPT_FAILED ' + error.stack); cc.game.end(); }), 250); return true; };
    async function run() {
        director.pause(); const marker = jsb.fileUtils.getWritablePath() + 'view-adapt-restarted', restarted = jsb.fileUtils.isFileExist(marker);
        const adapter = globalThis.__viewAdapter, legacy = globalThis.__viewLegacy, visible = legacy.visibleRect, winSize = legacy.winSize, state = globalThis.__viewAdaptState, proto = Object.getPrototypeOf(view);
        const entries = [['init',0],['resizeWithBrowserSize',1],['setResizeCallback',1],['_updateResolutionPolicy',1],['setResolutionPolicy',1],['setDesignResolutionSize',3],['getDesignResolutionSize',0],['setRealPixelResolution',3],['getViewportRect',0],['getScaleX',0],['getScaleY',0],['getDevicePixelRatio',0],['_convertToUISpace',1],['_updateAdaptResult',3]];
        const methods = entries.map(([name]) => Object.getOwnPropertyDescriptor(proto, name));
        const functions = methods.map(descriptor => descriptor.value || descriptor.get.call(view));
        const signatures = functions.map((fn,i) => { const flag = Function.prototype.toString.call(fn).includes('[native code]'); check(flag === (native && !(override && i === 9)), 'implementation ' + i); if (!(override && i === 9)) check(fn.name === entries[i][0] && fn.length === entries[i][1], 'metadata ' + i); return flag; });
        check(state.early === (native ? 1 : 0) && !state.probed, 'metadata/getter');
        const cases = {}, observations = [], trace = [], symbol = Symbol('value'), sentinel = Symbol('error'), large = (1n << 227n) + 13n;
        const driver = { invoke() { try { this.result = { value: Reflect.apply(this.method, this.owner, this.args) }; } catch(error) { this.result = { threw:true, error }; } } };
        const attempt = (name, owner, method, args=[]) => { Object.assign(driver,{owner,method,args}); observations.push(name); check(runNativePointerCallback(driver,'invoke',[],driver),name); return driver.result; };
        const call = (name, owner, method, args=[]) => { const result=attempt(name,owner,method,args); if(result.threw)throw result.error; return result.value; };
        const saved=new Map(), patch=(owner,name,descriptor)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,Object.getOwnPropertyDescriptor(owner,name));Object.defineProperty(owner,name,{configurable:true,...descriptor});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,descriptor]of fields){if(descriptor)Object.defineProperty(owner,name,descriptor);else delete owner[name];}saved.clear();};
        const originalWin = [winSize.width,winSize.height];
        try {
            for(const [index,field] of [[8,'_viewportRect'],[9,'_scaleX'],[10,'_scaleY']])check(call('read:'+field,{get [field](){trace.push(field);return symbol;}},functions[index])===symbol,'raw field'); cases.fields=trace.splice(0);
            patch(adapter,'devicePixelRatio',{get(){trace.push('ratio');return large;}});check(call('ratio',null,functions[11])===large,'raw ratio');cases.ratio=trace.splice(0);
            patch(adapter,'handleResizeEvent',{set(value){check(this===adapter&&value===symbol,'resize setter');trace.push('resize');}});check(call('resize',null,functions[1],[symbol])===undefined,'resize void');cases.resize=trace.splice(0);
            const owner={_resizeCallback:sentinel};call('callbackIgnored',owner,functions[2],[symbol]);check(owner._resizeCallback===sentinel,'callback type guard');call('callbackNull',owner,functions[2],[null]);check(owner._resizeCallback===null,'callback null');call('callbackUndefined',owner,functions[2]);check(owner._resizeCallback===undefined,'callback undefined');
            const fn=function(){};call('callbackFunction',owner,functions[2],[fn]);check(owner._resizeCallback===fn,'callback function');check(attempt('callbackFrozen',Object.freeze({_resizeCallback:null}),functions[2],[fn]).error instanceof TypeError,'strict callback assignment');
        }finally{restore();}
        const choices=['_rpExactFit','_rpShowAll','_rpNoBorder','_rpFixedHeight','_rpFixedWidth'];
        const owner=Object.fromEntries(choices.map((name,i)=>[name,{i}]));
        for(const [i,constant]of ['EXACT_FIT','SHOW_ALL','NO_BORDER','FIXED_HEIGHT','FIXED_WIDTH'].entries()){call('policy:'+constant,owner,functions[3],[ResolutionPolicy[constant]]);check(owner._resolutionPolicy===owner[choices[i]],'numeric policy');}
        const instance=Object.create(ResolutionPolicy.prototype);call('policyInstance',owner,functions[3],[instance]);check(owner._resolutionPolicy===instance,'policy instance');call('policyUnknown',owner,functions[3],[symbol]);check(owner._resolutionPolicy===instance,'unknown policy');
        try{
            patch(ResolutionPolicy,Symbol.hasInstance,{value(value){trace.push('instanceof');check(value===symbol,'hasInstance input');return true;}});call('policyHasInstance',owner,functions[3],[symbol]);check(owner._resolutionPolicy===symbol,'actual hasInstance');cases.instance=trace.splice(0);
        }finally{restore();}
        try{
            for(const constant of ['EXACT_FIT','SHOW_ALL','NO_BORDER','FIXED_HEIGHT','FIXED_WIDTH'])patch(ResolutionPolicy,constant,{get(){trace.push(constant);return symbol;}});
            const selection={...owner};Object.defineProperty(selection,'_resolutionPolicy',{set(value){trace.push(value.i);}});call('policyDuplicateConstants',selection,functions[3],[symbol]);cases.constants=trace.splice(0);
            patch(ResolutionPolicy,'EXACT_FIT',{get(){throw sentinel;}});check(attempt('policyError',owner,functions[3],[symbol]).error===sentinel,'policy error');
        }finally{restore();}
        try{
            patch(view,'getDesignResolutionSize',{get(){trace.push('size:callee');return function(){check(this===view,'size singleton');trace.push('size');return{get width(){trace.push('width');return symbol;},get height(){trace.push('height');return large;}};};}});
            patch(view,'setDesignResolutionSize',{get(){trace.push('design:callee');return function(...args){check(this===view&&args[0]===symbol&&args[1]===large&&args[2]===sentinel,'set policy singleton');trace.push('design');return symbol;};}});
            check(call('setPolicy',{_updateResolutionPolicy(value){check(value===sentinel,'policy arg');trace.push('update');}},functions[4],[sentinel])===undefined,'set policy void');cases.setPolicy=trace.splice(0);
        }finally{restore();}
        const rawSize=call('getDesign',{get _designResolutionSize(){trace.push('design');return {get width(){trace.push('width');return large;},get height(){trace.push('height');return symbol;}};}},functions[6]);check(rawSize instanceof cc.Size&&rawSize.width===large&&rawSize.height===symbol,'raw design Size');cases.getDesign=trace.splice(0);
        check(call('realPixel',{setDesignResolutionSize(...args){check(args.length===3&&args[0]===symbol&&args[1]===large&&args[2]===sentinel,'real forwarding');return sentinel;}},functions[7],[symbol,large,sentinel])===undefined,'real void');
        const point={x:37n,y:49n};call('uiBigInt',{_viewportRect:{x:5n,y:7n},_scaleX:4n,_scaleY:6n},functions[12],[point]);check(point.x===8n&&point.y===7n,'UI BigInt');cases.point=[String(point.x),String(point.y)];
        check(attempt('uiMixed',{_viewportRect:{x:0,y:0},_scaleX:1,_scaleY:1},functions[12],[{x:large,y:1}]).error instanceof TypeError,'mixed arithmetic');check(attempt('uiReadonly',{_viewportRect:{x:0,y:0},_scaleX:1,_scaleY:1},functions[12],[Object.freeze({x:1,y:2})]).error instanceof TypeError,'strict point assignment');
        function record(name,value){return new Proxy(value,{get(target,field,receiver){trace.push(name+'.'+String(field));return Reflect.get(target,field,receiver);},set(target,field,item,receiver){trace.push(name+'.'+String(field)+'=');return Reflect.set(target,field,item,receiver);}});}
        try{
            patch(visible,'init',{get(){trace.push('visible:callee');return function(value){trace.push('visible');check(value===shape._visibleRect,'visible rect identity');return sentinel;};}});
            const strategy=record('policy',{preApply(value){trace.push('pre');check(value===shape,'pre owner');},apply(value,size){trace.push('apply');check(value===shape&&size===shape._designResolutionSize,'apply args');return record('result',{scale:record('scale',[2,4]),viewport:record('rv',{x:3,y:5,width:100,height:80})});},postApply(value){trace.push('post');check(value===shape,'post owner');}});
            const shape=record('owner',{_designResolutionSize:record('design',{}),_viewportRect:record('vp',{}),_visibleRect:record('vb',{}),_resolutionPolicy:strategy,_updateResolutionPolicy(value){trace.push('update');check(value===symbol,'update raw arg');},emit(...args){trace.push('emit:'+args.join(','));check(args.length===1,'design event args');}});
            check(call('design',shape,functions[5],['12',20n,symbol])===undefined,'design void');cases.design=trace.splice(0);check(shape._visibleRect.width===50&&shape._visibleRect.height===20&&winSize.width===50&&winSize.height===20,'viewport apply');trace.length=0;
            const badWidth={valueOf(){trace.push('width');return 0;}},badHeight={valueOf(){throw sentinel;}};check(call('designZero',shape,functions[5],[badWidth,badHeight])===undefined,'positive short circuit');cases.designZero=trace.splice(0);
            check(attempt('designSymbol',shape,functions[5],[symbol,1]).error instanceof TypeError,'symbol comparison');
            patch(visible,'init',{value(){throw sentinel;}});check(attempt('designVisibleError',shape,functions[5],[12,20,symbol]).error===sentinel,'visible error');trace.length=0;
        }finally{restore();winSize.width=originalWin[0];winSize.height=originalWin[1];}
        try{
            let got;
            const shape=record('owner',{_designResolutionSize:record('design',{}),_viewportRect:record('vp',{}),_visibleRect:record('vb',{}),resizeWithBrowserSize(value){trace.push('browser');check(value===true,'browser enabled');},setDesignResolutionSize(...args){trace.push('design');got=args;},_updateAdaptResult:function adapt(){}});
            patch(screen,'windowSize',{get(){trace.push('window');return record('window',{width:23,height:29});}});patch(visible,'init',{get(){trace.push('visible:callee');return function(value){trace.push('visible');};}});
            patch(settings,'querySettings',{get(){trace.push('query:callee');return function(category,name){check(this===settings&&category==='screen'&&name==='designResolution','settings query');trace.push('query');return record('setting',{width:'31',height:37n,policy:0});};}});
            patch(screen,'on',{get(){trace.push('on:callee');return function(type,callback,target){check(this===screen&&target===shape&&callback===shape._updateAdaptResult,'screen registration');trace.push(type);};}});
            call('init',shape,functions[0]);check(got[0]===31&&got[1]===37&&got[2]===ResolutionPolicy.FIXED_HEIGHT,'init conversions/fallback');cases.init=trace.splice(0);
            patch(settings,'querySettings',{value(){throw sentinel;}});check(attempt('initSettingsError',shape,functions[0]).error===sentinel,'init error');trace.length=0;
        }finally{restore();winSize.width=originalWin[0];winSize.height=originalWin[1];}
        try{
            const root={get resize(){trace.push('resize:callee');return function(...args){check(this===root&&args[0]===23&&args[1]===29,'root resize');trace.push(['resize',String(args[2])]);};}};
            patch(legacy,'director',{get(){trace.push('director');return {get root(){trace.push('root');return root;}};}});
            const shape=record('owner',{_designResolutionSize:record('design',{width:symbol,height:large}),_resolutionPolicy:sentinel,setDesignResolutionSize(...args){check(args[0]===symbol&&args[1]===large&&args[2]===sentinel,'adapt design');trace.push('design');},emit(type){trace.push(type);}});
            let reads=0;Object.defineProperty(shape,'_resizeCallback',{get(){trace.push('callback:'+ ++reads);return function(){check(this===shape&&arguments.length===0,'callback receiver');trace.push('callback');};}});
            call('adapt',shape,functions[13],[23,29,undefined]);cases.adapt=trace.splice(0);check(reads===2,'callback twice');
            for(const id of [0,null,'0',symbol,large]){call('adaptWindow',shape,functions[13],[23,29,id]);cases['window:'+String(id)]=trace.splice(0);}
            patch(legacy,'director',{value:{root:{resize(){throw sentinel;}}}});check(attempt('adaptRootError',shape,functions[13],[symbol,large]).error===sentinel,'root error before comparison');trace.length=0;
        }finally{restore();}
        for(const [i,fn]of functions.entries())if(!(override&&i===9))check(attempt('nonconstructible',null,function(){return Reflect.construct(fn,[]);}).error instanceof TypeError,'method construct');
        const previous=view.getDesignResolutionSize(),policy=view.getResolutionPolicy();
        call('realDesign',view,functions[5],[800,600,ResolutionPolicy.SHOW_ALL]);check(view.getDesignResolutionSize().width===800,'real design update');
        const window=screen.windowSize;call('realAdapt',view,functions[13],[window.width,window.height,1]);view.setDesignResolutionSize(previous.width,previous.height,policy);cases.real=true;
        const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,signatures,cases,observations,early:state.early,getterNotProbed:!state.probed,hidden:!('_installPointerSources' in (jsb.Director||{}))}),marker+'.'+id+'.json');console.log('VIEW_ADAPT '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(cc.DirectorEvent.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
