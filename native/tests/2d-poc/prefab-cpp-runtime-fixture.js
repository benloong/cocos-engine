function installPrefabCppRuntimeFixture(cc,useCpp,legacyMirror=false) {
    const {director,DirectorEvent:E}=cc,load=director.loadScene;
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('C++ Prefab runtime'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('PREFAB_CPP_RUNTIME_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        const marker=jsb.fileUtils.getWritablePath()+'cpp-runtime-restarted',restarted=jsb.fileUtils.isFileExist(marker);
        const check=(value,message)=>{if(!value)throw Error(message);},nodes=[],assets=[],trace=[],results=[],nativeOnly=[],observations=[],raw=Symbol('C++ Prefab constructor');
        let recording=false,tracking=true,failure=false,forceGC=false,nesting=false,nested=null,mode='',current=null;
        const create=asset=>useCpp?nativePrefabPlanClaim('instantiatePrefab',asset):cc.instantiate(asset);
        const invoke=handle=>useCpp?nativePrefabPlanClaim('instantiateCpp',handle):cc.instantiate(handle);
        class Root extends cc.Node{
            constructor(){super();this.alias=null;if(tracking)nodes.push(this);if(recording){current=this;trace.push('root:'+cc.game._isCloning);}}
        }
        class User extends cc.Component{
            constructor(){super();this.number=0;this.peer=null;this._payload=0;if(tracking)nodes.push(this);if(recording){trace.push('user:'+cc.game._isCloning);if(forceGC)jsb.garbageCollect();if(failure)throw raw;}}
            get payload(){return this._payload;}
            set payload(value){this._payload=value;if(recording&&mode==='nested'&&!nesting){trace.push('nested:begin');nesting=true;let node;try{node=invoke(nested);}finally{nesting=false;}check(node.getComponent(User).peer===node,'independent nested graph');node._destroyImmediate();trace.push('nested:end');}}
        }
        cc._decorator.property()(Root.prototype,'alias');for(const name of ['number','peer','payload'])cc._decorator.property()(User.prototype,name);
        cc._decorator.ccclass('PrefabCppRuntimeRoot')(Root);cc._decorator.ccclass('PrefabCppRuntimeUser')(User);
        const blueprint=(policy,label)=>{
            const root=new Root();root.name=label;root.active=false;root.alias=root;const user=root.addComponent(User);user.number=17;user.peer=root;user.payload=77;
            const child=new cc.Node('child');root.addChild(child);child.addComponent(cc.UITransform).setContentSize(40,60);root.addComponent(cc.UIOpacity).opacity=73;
            const prefab=new cc.Prefab();prefab.data=root;prefab.optimizationPolicy=cc.Prefab.OptimizationPolicy[policy];
            const info=new cc.cclegacy._PrefabInfo();info.root=root;info.asset=prefab;root._prefab=info;if(tracking){nodes.push(child);assets.push(prefab);}return {root,user,prefab};
        };
        const driver={invoke(){this.action();}},call=(name,action)=>{observations.push(name);driver.action=action;check(runNativePointerCallback(driver,'invoke',[],driver),name);};
        const inspect=(node,number,x)=>{
            check(node instanceof Root&&node.alias===node&&node.getComponent(User).peer===node,'actual unique constructor and references');
            if(!legacyMirror)check(nativePrefabPlanClaim('nodePosition',node)===x,'authoritative C++ position matches the projected value');
            check(node.getComponent(User).number===number&&(node.position.x===x||(legacyMirror&&node.position.x===0))&&node.children.length===1&&node.children[0].getComponent(cc.UITransform).width===40&&node.getComponent(cc.UIOpacity).opacity===73,'snapshot/native graph configuration '+JSON.stringify({mode,number:node.getComponent(User).number,expected:number,x:node.position.x,expectedX:x,children:node.children.length,width:node.children[0]?.getComponent(cc.UITransform)?.width,opacity:node.getComponent(cc.UIOpacity).opacity}));
        };
        director.pause();
        call('getters',()=>{
            const rows=[];
            for(const [Type,field,privateName,member] of [[cc.Node,'position','_lpos'],[cc.UITransform,'width','_contentSize','width'],[cc.UITransform,'height','_contentSize','height'],[cc.UIOpacity,'opacity','_opacity']]){
                const descriptor=Object.getOwnPropertyDescriptor(Type.prototype,field),access=[],inner=new Proxy({width:42,height:42},{get(target,name,receiver){access.push(String(name));return Reflect.get(target,name,receiver);}}),host={};
                Object.defineProperty(host,privateName,{get(){access.push(privateName);return member?inner:42;}});
                check(descriptor.get.call(host)===42,'borrowed getter preserves dynamic field access');
                let thrown;try{descriptor.get.call(Object.defineProperty({},privateName,{get(){throw raw;}}));}catch(error){thrown=error;}
                check(thrown===raw,'getter preserves original exception');rows.push({field,access,name:descriptor.get.name,length:descriptor.get.length,set:typeof descriptor.set,enumerable:descriptor.enumerable});
            }
            results.push({mode:'getters',rows});
        });
        for(const fail of [false,true]){
          const source=blueprint('MULTI_INSTANCE','default-factory');
          call('default-factory'+(fail?':error':':override'),()=>{
            const attrs=cc.UITransform.__attrs__,keys=['_contentSize$_$default','_anchorPoint$_$default'],originals=keys.map(key=>attrs[key]),access=[];
            let node,thrown;
            attrs[keys[0]]=()=>{access.push('size');if(fail)throw raw;return Object.assign(Object.create(cc.Size.prototype),{width:100,height:100});};
            attrs[keys[1]]=()=>{access.push('anchor');return Object.assign(Object.create(cc.Vec2.prototype),{x:0.5,y:0.5});};
            try{node=create(source.prefab);}catch(error){thrown=error;}finally{keys.forEach((key,index)=>{attrs[key]=originals[index];});}
            check(thrown===(fail?raw:undefined),'replacement default factory preserves original exception');
            check(access.includes('size')&&(fail?access[access.length-1]==='size':access.includes('anchor')),'replacement factories run and stop on error '+JSON.stringify(access));
            if(node){inspect(node,17,0);node._destroyImmediate();}
            results.push({mode:'default-factory',failed:fail,access});
          });
        }
        for(const kind of ['shell','raw'])for(const policy of ['SINGLE_INSTANCE','MULTI_INSTANCE','AUTO']){
            const source=blueprint(policy,kind+':'+policy),handle=kind==='raw'&&useCpp?nativePrefabPlanClaim('retainCpp',source.prefab):source.prefab;
            for(let i=0;i<4;++i){
                source.user.number=50+i;source.root.setPosition(5+i,6,7);
                call(kind+':'+policy+':'+i,()=>{
                    trace.length=0;recording=true;let node;try{node=kind==='raw'?invoke(handle):create(handle);}finally{recording=false;}
                    const expected=policy==='SINGLE_INSTANCE'?i:policy==='MULTI_INSTANCE'?0:i<2?i:2;inspect(node,50+expected,5+expected);
                    const count=kind==='raw'&&useCpp?nativePrefabPlanClaim('cppCount',handle):handle._instantiatedTimes;
                    const cached=kind==='raw'&&useCpp?nativePrefabPlanClaim('cppCache',handle):!!handle._createFunction;
                    check(count===i+1,'core successful count');results.push({kind,policy,i,count,cached,position:node.position.x,trace:trace.slice()});node._destroyImmediate();
                });
            }
            if(kind==='raw'&&useCpp){check(nativePrefabPlanClaim('cppNoWrapper',handle),'C++ Asset never creates a JS wrapper');nativePrefabPlanClaim('releaseCpp',handle);}
        }
        for(const kind of ['shell','raw']){
            const source=blueprint('SINGLE_INSTANCE','failure'),handle=kind==='raw'&&useCpp?nativePrefabPlanClaim('retainCpp',source.prefab):source.prefab;
            for(const fail of [true,false])call(kind+(fail?':error':':recover'),()=>{
                trace.length=0;recording=failure=fail;recording=true;let node,thrown;const previous=cc.game._isCloning;cc.game._isCloning='outer-state';
                try{node=kind==='raw'?invoke(handle):create(handle);}catch(error){thrown=error;}finally{recording=failure=false;}
                check(cc.game._isCloning==='outer-state','VM clone scope restored');cc.game._isCloning=previous;
                check(thrown===(fail?raw:undefined),'original constructor exception');
                const count=kind==='raw'&&useCpp?nativePrefabPlanClaim('cppCount',handle):handle._instantiatedTimes;check(count===(fail?0:1),'failure does not advance count');
                if(node){inspect(node,17,0);node._destroyImmediate();}results.push({kind,failed:fail,count,trace:trace.slice()});
            });
            if(kind==='raw'&&useCpp)nativePrefabPlanClaim('releaseCpp',handle);
        }
        const outer=blueprint('SINGLE_INSTANCE','outer'),inner=blueprint('SINGLE_INSTANCE','inner');
        inner.prefab.data=outer.root;nested=useCpp?nativePrefabPlanClaim('retainCpp',inner.prefab):inner.prefab;
        call('nested',()=>{trace.length=0;recording=true;mode='nested';let node;try{node=create(outer.prefab);}finally{recording=false;mode='';}inspect(node,17,0);node._destroyImmediate();results.push({mode:'nested',trace:trace.slice()});});
        if(useCpp)nativePrefabPlanClaim('releaseCpp',nested);nested=null;
        const collect=async()=>{driver.action=null;for(let i=0;i<8;++i){await new Promise(resolve=>setTimeout(resolve,0));jsb.garbageCollect();}};
        function retained(){
            tracking=false;try{
                const source=blueprint('MULTI_INSTANCE','retained');
                if(useCpp){const handle=nativePrefabPlanClaim('retainCpp',source.prefab);check(nativePrefabPlanClaim('compileCpp',handle),'explicit C++ compile');return {handle,refs:[source.root,source.user,source.prefab].map(value=>new WeakRef(value))};}
                source.prefab.compileCreateFunction();return {handle:nativeOwnershipClaim('retain',source.prefab),refs:[source.root,source.user,source.prefab].map(value=>new WeakRef(value))};
            }finally{tracking=true;current=null;}
        }
        const held=retained();await collect();check(held.refs.every(ref=>ref.deref()),'raw C++ claim retains complete script metadata');
        function mutateHeld(){held.refs[1].deref().number=99;}mutateHeld();
        call('raw-gc',()=>{tracking=false;recording=forceGC=true;let node;try{node=useCpp?invoke(held.handle):cc.instantiate(held.refs[2].deref());}finally{recording=forceGC=false;tracking=true;}inspect(node,17,0);node._destroyImmediate();node=current=null;results.push({mode:'raw-gc',held:true,snapshot:true});});
        if(useCpp)nativePrefabPlanClaim('releaseCpp',held.handle);else nativeOwnershipClaim('release',held.handle);
        await collect();check(held.refs.every(ref=>!ref.deref()),'last native claim releases cache/source/script cycle');
        if(useCpp){
            const stack=blueprint('MULTI_INSTANCE','stack');call('native-stack',()=>{recording=forceGC=true;let node;try{node=nativePrefabPlanClaim('instantiateCppStack',stack.prefab);}finally{recording=forceGC=false;}inspect(node,17,0);node._destroyImmediate();nativeOnly.push('stack');});
            const compiled=blueprint('MULTI_INSTANCE','compiled'),handle=nativePrefabPlanClaim('retainCpp',compiled.prefab);
            call('native-compile',()=>{check(nativePrefabPlanClaim('compileCpp',handle),'native compile success');compiled.user.number=31;recording=true;let node;try{node=invoke(handle);}finally{recording=false;}inspect(node,17,0);node._destroyImmediate();nativeOnly.push('compile');});nativePrefabPlanClaim('releaseCpp',handle);
            if(!restarted){
                tracking=false;const keep=blueprint('MULTI_INSTANCE','old-vm');tracking=true;const claim=nativePrefabPlanClaim('retainCppAcrossVM',keep.prefab);
                call('native-keep-vm',()=>{const node=invoke(claim);inspect(node,17,0);node._destroyImmediate();nativeOnly.push('keep-vm');});
                jsb.fileUtils.writeStringToFile(String(claim),marker+'.claim');
            }else call('native-expired-vm',()=>{const claim=Number(jsb.fileUtils.getStringFromFile(marker+'.claim'));check(!nativePrefabPlanClaim('cppCache',claim)&&nativePrefabPlanClaim('cppNoWrapper',claim)&&nativePrefabPlanClaim('instantiateCpp',claim)===null,'old VM cache and adapter cannot run');nativePrefabPlanClaim('releaseCpp',claim);nativeOnly.push('expired-vm');});
        }
        recording=false;current=driver.action=null;for(const node of nodes.reverse())node._destroyImmediate();for(const asset of assets)asset.destroy();director.resume();
        const sampleFile=jsb.fileUtils.getWritablePath()+(restarted?'sample-2.json':'sample-1.json');jsb.fileUtils.writeStringToFile(JSON.stringify({restarted,results,nativeOnly,observations}),sampleFile);console.log('PREFAB_CPP_RUNTIME '+JSON.stringify({sampleFile}));
        if(!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
