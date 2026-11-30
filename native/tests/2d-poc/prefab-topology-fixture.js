function installPrefabTopologyFixture(cc) {
    const {director, DirectorEvent:E}=cc, load=director.loadScene;
    director.loadScene=function(_name,launched,unloaded){director.loadScene=load;director.runSceneImmediate(new cc.Scene('Native topology'),unloaded,launched);setTimeout(()=>run().catch(error=>{console.error('PREFAB_TOPOLOGY_FAILED '+error.stack);cc.game.end();}),250);return true;};
    async function run(){
        const marker=jsb.fileUtils.getWritablePath()+'topology-restarted',restarted=jsb.fileUtils.isFileExist(marker),nodes=[],results=[],observations=[],trace=[],raw=Symbol('topology getter');
        const check=(value,message)=>{if(!value)throw Error(message);};
        const node=name=>{const value=new cc.Node(name);value.active=false;nodes.push(value);return value;};
        const driver={invoke(){try{this.result={value:this.action()};}catch(error){this.result={error,threw:true};}}};
        const attempt=(name,action)=>{observations.push(name);driver.action=action;check(runNativePointerCallback(driver,'invoke',[],driver),name);return driver.result;};
        const call=(name,action)=>{const value=attempt(name,action);if(value.threw)throw value.error;return value.value;};
        const create=source=>{const clone=cc.instantiate(source);nodes.push(clone);return clone;};
        director.pause();
        const root=node('ordered'),a=node('a'),b=node('b'),grand=node('grand');
        root._children=[a,b];a._children=[grand];
        const ordered=call('ordered',()=>create(root));
        check(ordered.children.map(value=>value.name).join()==='a,b'&&ordered.children[0].children[0].name==='grand','native hierarchy order');
        results.push({mode:'ordered',children:ordered.children.map(value=>value.name),grand:ordered.children[0].children[0].name});
        for(const kind of ['duplicate','self','getter']){
            const parent=node(kind),child=node(kind+'-child'),list=[];
            if(kind==='self')list.push(parent);
            else if(kind==='getter')Object.defineProperty(list,'0',{configurable:true,get(){trace.push('0');throw raw;}});
            else{
                for(let index=0;index<2;++index)Object.defineProperty(list,String(index),{configurable:true,get(){trace.push(String(index));return child;}});
                Object.defineProperty(list,'2',{configurable:true,get(){trace.push('late');throw raw;}});
            }
            const failure=attempt(kind,()=>{parent._children=list;return create(parent);});
            check(failure.threw&&(kind==='getter'?failure.error===raw:failure.error.message==='Invalid repeated Node in staged children'),'projection failure identity');
            check(trace.join()===(kind==='duplicate'?'0,1':kind==='getter'?'0':''),'validation stops before later reads');
            results.push({mode:kind,trace:trace.splice(0),error:kind==='getter'?'raw':failure.error.message});
            parent._children=[];const recovered=call(kind+'-recover',()=>create(parent));check(recovered.children.length===0,'staging recovers after failure');
        }
        const parent=node('cross'),left=node('left'),right=node('right'),shared=node('shared');
        parent._children=[left,right];left._children=[shared];right._children=[shared];
        const cross=attempt('cross-parent',()=>create(parent));check(cross.threw&&cross.error.message==='Invalid repeated Node in staged children','shared descendant rejected before second owner commit');
        results.push({mode:'cross-parent',error:cross.error.message});right._children=[];
        const restaged=node('restaged'),old=node('old'),latest=node('latest'),list=[];
        Object.defineProperty(list,'0',{configurable:true,get(){trace.push('replace');restaged._children=[latest];jsb.garbageCollect();return old;}});
        restaged._children=list;
        const replacement=call('restage-gc',()=>create(restaged));check(replacement.children.length===1&&replacement.children[0].name==='latest','latest staged ticket completes before descent');
        results.push({mode:'restage-gc',trace:trace.splice(0),name:replacement.children[0].name});
        const owner=node('components'),child=node('component-child'),opacity=new cc.UIOpacity(),childOpacity=new cc.UIOpacity();
        opacity.opacity=73;childOpacity.opacity=91;owner._children=[child];owner._components=[opacity];child._components=[childOpacity];
        for(const current of [owner,child]){const mount=current._mountComponent;current._mountComponent=function(value,hooks){trace.push(this.name);return mount.call(this,value,hooks);};}
        const mounted=call('components',()=>create(owner));
        check(mounted.getComponent(cc.UIOpacity).opacity===73&&mounted.children[0].getComponent(cc.UIOpacity).opacity===91,'component projections copied into native graph');
        check(trace.join()==='components,component-child','parent components commit before descendant projections');
        results.push({mode:'components',trace:trace.splice(0),values:[mounted.getComponent(cc.UIOpacity).opacity,mounted.children[0].getComponent(cc.UIOpacity).opacity]});
        driver.action=driver.result=null;
        for(const value of nodes.reverse())value._destroyImmediate();director.resume();
        const sampleFile=jsb.fileUtils.getWritablePath()+(restarted?'sample-2.json':'sample-1.json');jsb.fileUtils.writeStringToFile(JSON.stringify({restarted,results,observations}),sampleFile);console.log('PREFAB_TOPOLOGY '+JSON.stringify({sampleFile}));
        if(!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
