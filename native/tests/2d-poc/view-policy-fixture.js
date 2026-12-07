function installViewPolicyObserver(override) {
    const setup=jsb.Director?._installPointerSources,state=globalThis.__viewPolicyState={early:0,reads:0,probed:false};
    if(setup?.length!==7&&setup?.length!==8&&setup?.length!==9)return;
    const wrapped=function(...args){
        if(args.length!==2||args[1]!=='view'||!args[0].policies)return Reflect.apply(setup,this,args);
        ++state.early;const metadata=args[0].policies;
        if(override){const original=metadata.content.descriptors.strategy.get;state.selected=function(){return Reflect.apply(original,this,[]);};Object.defineProperty(metadata.content.prototype,'strategy',{configurable:true,get(){++state.reads;return state.selected.call(this);}});}
        const reads=state.reads,saved=Object.getOwnPropertyDescriptor(Object.prototype,'value');
        try{if(override)Object.defineProperty(Object.prototype,'value',{configurable:true,get(){throw Error('inherited descriptor value');}});return Reflect.apply(setup,this,args);}
        finally{state.probed=reads!==state.reads;if(override){if(saved)Object.defineProperty(Object.prototype,'value',saved);else delete Object.prototype.value;}}
    };
    Object.defineProperty(wrapped,'length',{value:setup.length});jsb.Director._installPointerSources=wrapped;
}
function installViewPolicyFixture(cc,mode,override,withoutInstaller){
    const {director,view,screen,ResolutionPolicy:Policy}=cc,native=mode==='ON',restart=['ON','OLD'].includes(mode),load=director.loadScene;
    if (withoutInstaller && override) {
        const prototype = Policy.ContentStrategy.prototype;
        const original = Object.getOwnPropertyDescriptor(prototype, 'strategy').get;
        Object.defineProperty(prototype, 'strategy', {
            configurable: true,
            get() { ++globalThis.__viewPolicyState.reads; return Reflect.apply(original, this, []); },
        });
    }
    const check=(ok,why)=>{if(!ok)throw Error(why);};
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Resolution Policies'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('VIEW_POLICY_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        director.pause();const marker=jsb.fileUtils.getWritablePath()+'view-policy-restarted',restarted=jsb.fileUtils.isFileExist(marker),state=globalThis.__viewPolicyState;
        const adapter=globalThis.__policyAdapter,legacy=globalThis.__policyLegacy,visible=legacy.visibleRect,C=Policy.ContainerStrategy,S=Policy.ContentStrategy;
        const entries=[
            [C.prototype,'preApply','value',1],[C.prototype,'apply','value',2],[C.prototype,'postApply','value',1],[C.prototype,'_setupCanvas','value',0],
            [S.prototype,'strategy','get',0],[S.prototype,'preApply','value',1],[S.prototype,'apply','value',2],[S.prototype,'postApply','value',1],[S.prototype,'_buildResult','value',6],
            ...[C.EQUAL_TO_FRAME,C.PROPORTION_TO_FRAME,S.EXACT_FIT,S.SHOW_ALL,S.NO_BORDER,S.FIXED_HEIGHT,S.FIXED_WIDTH].map(value=>[Object.getPrototypeOf(value),'apply','value',2]),
            ...[['canvasSize','get',0],['preApply','value',1],['apply','value',2],['postApply','value',1],['setContainerStrategy','value',1],['setContentStrategy','value',1],['getContentStrategy','value',0]].map(entry=>[Policy.prototype,...entry]),[visible,'init','value',1],
        ];
        const methods=entries.map(([owner,name,part])=>Object.getOwnPropertyDescriptor(owner,name)[part]);
        const signatures=methods.map((fn,i)=>{const flag=Function.prototype.toString.call(fn).includes('[native code]');check(flag===(native&&!withoutInstaller&&!(override&&i===4)),'implementation '+i);if(!(override&&i===4))check(fn.length===entries[i][3]&&fn.name===(entries[i][2]==='value'?entries[i][1]:'get '+entries[i][1]),'metadata '+i);return flag;});
        check(state.early===(!withoutInstaller&&['ON','BEFORE'].includes(mode)?1:0)&&!state.probed,'metadata/getter');
        const cases={},observations=[],trace=[],symbol=Symbol('value'),sentinel=Symbol('error'),large=(1n<<239n)+17n;
        const encode=value=>typeof value==='bigint'?String(value)+'n':typeof value==='symbol'?String(value):typeof value==='number'?(Object.is(value,-0)?'-0':Number.isNaN(value)?'NaN':value):value;
        const driver={invoke(){try{this.result={value:Reflect.apply(this.method,this.owner,this.args)};}catch(error){this.result={threw:true,error};}}};
        const attempt=(name,owner,method,args=[])=>{Object.assign(driver,{owner,method,args});observations.push(name);check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,owner,method,args=[])=>{const result=attempt(name,owner,method,args);if(result.threw)throw result.error;return result.value;};
        const saved=new Map(),patch=(owner,name,descriptor)=>{let fields=saved.get(owner);if(!fields)saved.set(owner,fields=new Map());if(!fields.has(name))fields.set(name,Object.getOwnPropertyDescriptor(owner,name));Object.defineProperty(owner,name,{configurable:true,...descriptor});};
        const restore=()=>{for(const [owner,fields]of saved)for(const [name,descriptor]of fields){if(descriptor)Object.defineProperty(owner,name,descriptor);else delete owner[name];}saved.clear();};
        const record=(name,value)=>new Proxy(value,{get(target,field,receiver){trace.push(name+'.'+String(field));return Reflect.get(target,field,receiver);},set(target,field,value,receiver){trace.push(name+'.'+String(field)+'=');return Reflect.set(target,field,value,receiver);}});
        for(const i of [0,1,2,5,7])check(call('noop:'+i,null,methods[i],[symbol,large])===undefined,'noop');
        check(call('strategy',{get _strategy(){trace.push('strategy');return symbol;}},methods[4])===symbol,'raw strategy');cases.strategy=trace.splice(0);
        const a=call('baseContent',null,methods[6]),b=call('baseContentAgain',symbol,methods[6]);check(a!==b&&a.scale!==b.scale&&a.scale[0]===1&&a.scale[1]===1&&!('viewport'in a),'fresh base result');
        try{
            patch(screen,'windowSize',{get(){trace.push('window');return symbol;}});check(call('canvasSize',null,methods[16])===symbol,'raw canvas');cases.canvas=trace.splice(0);
            for(const [i,name]of [[17,'preApply'],[19,'postApply']]){const content={get [name](){trace.push('callee');return function(value){check(this===content&&value===symbol&&arguments.length===1,'content receiver');trace.push(name);return sentinel;};}};check(call(name,{get _contentStrategy(){trace.push('content');return content;}},methods[i],[symbol])===undefined,'content void');cases[name]=trace.splice(0);}
            const content={apply(...args){check(this===content&&args[0]===symbol&&args[1]===large,'content args');trace.push('content');return sentinel;}};
            const owner={_contentStrategy:null,get _containerStrategy(){trace.push('container');return{apply(...args){check(args[0]===symbol&&args[1]===large,'container args');trace.push('container:apply');owner._contentStrategy=content;}};}};
            check(call('policyApply',owner,methods[18],[symbol,large])===sentinel,'selected content return');cases.apply=trace.splice(0);
            for(const [i,field]of [[20,'_containerStrategy'],[21,'_contentStrategy']]){const owner={};check(call('set:'+field,owner,methods[i],[symbol])===undefined&&owner[field]===symbol,'raw strategy setter');check(attempt('frozen:'+field,Object.freeze({[field]:null}),methods[i],[symbol]).error instanceof TypeError,'strict strategy setter');}
            check(call('getContent',{get _contentStrategy(){return symbol;}},methods[22])===symbol,'raw content getter');
            check(attempt('contentError',{get _contentStrategy(){throw sentinel;}},methods[17],[symbol]).error===sentinel,'content error');
        }finally{restore();}
        try{
            patch(legacy,'game',{get(){trace.push('game');return{get canvas(){trace.push('canvas');return null;}};}});patch(screen,'windowSize',{get(){throw sentinel;}});check(call('noCanvas',null,methods[3])===undefined,'null canvas');cases.noCanvas=trace.splice(0);
            const canvas=record('canvas',{width:3,height:5}),size=record('size',{width:13,height:17});patch(legacy,'game',{value:{canvas}});patch(screen,'windowSize',{get(){trace.push('window');return size;}});
            call('setupCanvas',null,methods[3]);cases.setup=trace.splice(0);check(canvas.width===13&&canvas.height===17,'canvas resize');trace.length=0;call('sameCanvas',symbol,methods[3]);cases.same=trace.splice(0);
            patch(adapter,'isProportionalToFrame',{set(value){check(this===adapter,'proportional receiver');trace.push(value);}});
            for(const i of [9,10]){check(call('container:'+i,{get _setupCanvas(){trace.push('setup:callee');return function(){check(arguments.length===0,'setup args');trace.push('setup');return sentinel;};}},methods[i],[symbol,large])===undefined,'container void');cases['container:'+i]=trace.splice(0);}
        }finally{restore();}
        const capture={_buildResult(...args){trace.push('build');cases.last=args.map(encode);return symbol;}};
        try{
            for(const dimensions of [[120,80],[80,120]]){patch(screen,'windowSize',{get(){trace.push('window');return{get width(){trace.push('width');return dimensions[0];},get height(){trace.push('height');return dimensions[1];}};}});for(let i=11;i<=15;++i){check(call('content:'+i,capture,methods[i],[null,{get width(){trace.push('design:width');return 40;},get height(){trace.push('design:height');return 20;}}])===symbol,'build raw return');cases[i+':'+dimensions[0]]=[cases.last,trace.splice(0)];}}
            patch(screen,'windowSize',{value:{width:120n,height:80n}});for(let i=11;i<=15;++i){call('bigint:'+i,capture,methods[i],[null,{width:40n,height:20n}]);cases['big:'+i]=cases.last;trace.length=0;}
            patch(screen,'windowSize',{value:{width:120,height:80n}});check(attempt('mixedContent',capture,methods[11],[null,{width:40n,height:20n}]).error instanceof TypeError,'mixed numeric scale');
            const number=(name,value)=>({[Symbol.toPrimitive](hint){trace.push(name+':'+hint);return value;}});patch(screen,'windowSize',{value:{width:number('width',120),height:number('height',80)}});call('coercionOrder',capture,methods[12],[null,{get width(){trace.push('design:width');return number('dw',40);},get height(){trace.push('design:height');return number('dh',20);}}]);cases.coercion=trace.splice(0);
        }finally{restore();}
        const result={};const builder={get _result(){trace.push('result');return result;}};
        const built=call('build',builder,methods[8],[120,80,80,40,symbol,large]);check(built===result&&built.viewport instanceof cc.Rect&&built.scale[0]===symbol&&built.scale[1]===large&&built.viewport.x===20&&built.viewport.y===20,'build rect/result');cases.build=[built.viewport.x,built.viewport.y,built.viewport.width,built.viewport.height,trace.splice(0)];
        call('buildSnap',builder,methods[8],[120,80,119,78,2,3]);check(result.viewport.width===120&&result.viewport.height===78&&result.viewport.x===0&&result.viewport.y===1,'snap boundary');trace.length=0;
        const parent=Object.getPrototypeOf(cc.Rect);
        try{
            let rounds=0;const copy=record('copy',{x:symbol,y:large,width:undefined,height:null});
            patch(Math,'abs',{get(){trace.push('abs:callee');return function(value){check(this===Math,'abs receiver');trace.push('abs');return 10;};}});patch(Math,'round',{get(){trace.push('round:callee');return function(value){trace.push('round');return ++rounds===1?copy:sentinel;};}});
            function selectedBase(){check(new.target===cc.Rect&&arguments.length===0,'Rect dynamic super');trace.push('super');return record('rect',{});}Object.setPrototypeOf(cc.Rect,selectedBase);
            call('rectSuper',builder,methods[8],[120,80,80,40,1,1]);check(result.viewport.x===symbol&&result.viewport.y===large&&result.viewport.width===undefined&&result.viewport.height===null,'Rect object branch');cases.super=trace.splice(0);
            patch(Math,'round',{get(){trace.push('round:callee');return function(){return null;};}});check(attempt('rectNull',builder,methods[8],[120,80,80,40,1,1]).error instanceof TypeError,'Rect null branch');trace.length=0;
            patch(Math,'abs',{get(){trace.push('abs:callee');throw sentinel;}});check(attempt('mathSelection',builder,methods[8],[symbol,80,80,40,1,1]).error===sentinel,'Math selected before subtraction');cases.math=trace.splice(0);
        }finally{Object.setPrototypeOf(cc.Rect,parent);restore();}
        const points=['topLeft','topRight','top','bottomLeft','bottomRight','bottom','center','left','right'];
        function shape(){return record('owner',Object.fromEntries(points.map(name=>[name,record(name,{})])));}
        const rect=shape();call('visible',rect,methods[23],[record('input',{width:'7',height:'8',x:'3',y:'4'})]);cases.visible=trace.splice(0);check(rect.topLeft.y==='48'&&rect.topRight.x==='37'&&rect.center.x==='33.5'&&rect.center.y==='44','visible addition');trace.length=0;
        const box=(name,value)=>({[Symbol.toPrimitive](hint){trace.push(name+':'+hint);return value;}});call('visibleHints',shape(),methods[23],[{width:box('width',7),height:box('height',8),x:box('left',3),y:box('bottom',4)}]);cases.hints=trace.splice(0);
        const pairs=[[1,2],[-0,-0],[NaN,1],[Infinity,-Infinity],['3',4],[3,'4'],[null,undefined],[true,false],[0n,0n],[large,large],[-large,large],[large,-large],[-large,-large],[large,1],[1,large],[symbol,1],[1,symbol]];
        for(const [i,[left,width]]of pairs.entries()){
            const target=Object.fromEntries(points.map(name=>[name,{}]));let expected,failed;
            try{expected=left+width;}catch(error){failed=error.name;}
            const outcome=attempt('addition:'+i,target,methods[23],[{x:left,width,y:0,height:2}]);
            if(failed)check(outcome.error?.name===failed,'addition oracle error');else{check(Object.is(target.topRight.x,expected),'addition oracle value');if(outcome.threw)check(typeof width==='bigint','only BigInt half failure');}
            cases['addition:'+i]=[failed||encode(expected),outcome.threw?outcome.error.name:'ok',encode(target.topRight.x)];
        }
        const frozen=Object.fromEntries(points.map(name=>[name,Object.freeze({x:0,y:0})]));check(attempt('visibleReadonly',frozen,methods[23],[{x:0,y:0,width:1,height:1}]).error instanceof TypeError,'strict visible assignment');
        for(const [i,method]of methods.entries())if(!(override&&i===4))check(attempt('nonconstructible',null,function(){return Reflect.construct(method,[]);}).error instanceof TypeError,'method construct');
        const previous=view.getDesignResolutionSize(),policy=view.getResolutionPolicy();
        call('realDesign',view,view.setDesignResolutionSize,[800,600,Policy.SHOW_ALL]);const window=screen.windowSize;call('realAdapt',view,view._updateAdaptResult,[window.width,window.height,1]);view.setDesignResolutionSize(previous.width,previous.height,policy);cases.real=true;
        delete cases.last;const id=restarted?1:0;jsb.fileUtils.writeStringToFile(JSON.stringify({mode,override,signatures,cases,observations,early:state.early,getterNotProbed:!state.probed,hidden:!('_installPointerSources'in(jsb.Director||{}))}),marker+'.'+id+'.json');console.log('VIEW_POLICY '+JSON.stringify({id}));
        if(restart&&!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(cc.DirectorEvent.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
