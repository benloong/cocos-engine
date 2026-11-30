function installPrefabTransformMembersFixture(cc) {
    const {director,DirectorEvent:E}=cc,load=director.loadScene;
    director.loadScene=function(_name,launched,unloaded){
        director.loadScene=load;director.runSceneImmediate(new cc.Scene('Prefab transform members'),unloaded,launched);
        setTimeout(()=>run().catch(error=>{console.error('PREFAB_TRANSFORM_MEMBERS_FAILED '+error.stack);cc.game.end();}),250);return true;
    };
    async function run(){
        const marker=jsb.fileUtils.getWritablePath()+'prefab-transform-members-restarted',restarted=jsb.fileUtils.isFileExist(marker);
        const check=(value,message)=>{if(!value)throw Error(message);},objects=[],assets=[],results=[],observations=[],trace=[],raw=Symbol('transform member');
        const names=['_lpos','_lrot','_lscale'],axes=['x','y','z','w'];
        let recording=false,mode='',current=null,failedVector=null;
        const wrap=(vector,axis,after)=>{
            const descriptor=Object.getOwnPropertyDescriptor(vector,axis);
            Object.defineProperty(vector,axis,{configurable:true,enumerable:true,get(){return descriptor.get.call(this);},set(value){trace.push(axis+':'+value);if(mode==='setter-error')throw raw;descriptor.set.call(this,value);if(after)after();}});
        };
        class Root extends cc.Node{
            constructor(){
                super();objects.push(this);
                // Values omitted by the captured default patch must preserve
                // the actual user's constructor state.
                this._lpos.y=19;this._lrot.w=23;this._lscale.x=29;
                if(!recording)return;
                current=this;trace.push('root');
                const vector=this._lpos;
                if(mode==='own-coordinate'||mode==='setter-error') {wrap(vector,'x');failedVector=vector;}
                if(mode==='data-coordinate')Object.defineProperty(vector,'y',{configurable:true,enumerable:true,writable:true,value:0});
                if(mode==='late-coordinate')wrap(vector,'x',()=>Object.defineProperty(vector,'y',{configurable:true,enumerable:true,writable:true,value:-1}));
                if(mode==='vector-getter'||mode==='getter-error')Object.defineProperty(this,'_lpos',{configurable:true,get(){trace.push('vector:get');if(mode==='getter-error')throw raw;return vector;}});
                if(mode==='proxy-vector')Object.defineProperty(this,'_lpos',{configurable:true,get(){return new Proxy(vector,{get(target,name){trace.push('get:'+String(name));return Reflect.get(target,name,target);},set(target,name,value){trace.push('set:'+String(name));return Reflect.set(target,name,value,target);}});}});
                if(mode==='foreign-coordinate'){
                    const other=new cc.Node();objects.push(other);Object.defineProperty(vector,'x',Object.getOwnPropertyDescriptor(other._lpos,'x'));
                }
                if(mode==='constructor-error')throw raw;
                if(mode==='gc')jsb.garbageCollect();
            }
        }
        class User extends cc.Component{constructor(){super();objects.push(this);this.peer=null;if(recording)trace.push('user');}}
        cc._decorator.property()(User.prototype,'peer');cc._decorator.ccclass('PrefabTransformMembersRoot')(Root);cc._decorator.ccclass('PrefabTransformMembersUser')(User);
        const source=new Root();source.active=false;
        const tuple=[1/3,2.25,3.5,0.125,0.25,0.5,0.75,2,3,4];
        let index=0;for(const name of names)for(const axis of axes.slice(0,name==='_lrot'?4:3))source[name][axis]=tuple[index++];
        source.addComponent(User).peer=source;
        const prefab=new cc.Prefab();assets.push(prefab);prefab.data=source;
        const info=new cc.cclegacy._PrefabInfo();info.root=source;info.asset=prefab;source._prefab=info;
        const driver={invoke(){this.action();}},call=(name,action)=>{observations.push(name);driver.action=action;check(runNativePointerCallback(driver,'invoke',[],driver),name);};
        director.pause();call('compile',()=>prefab.compileCreateFunction());
        for(mode of ['normal','own-coordinate','data-coordinate','late-coordinate','vector-getter','proxy-vector','foreign-coordinate','gc','constructor-error','setter-error','getter-error','recover']){
            call(mode,()=>{
                trace.length=0;current=failedVector=null;let node,thrown;recording=true;
                try{node=prefab._createFunction();}catch(error){thrown=error;}finally{recording=false;}
                check(thrown===(mode.endsWith('-error')?raw:undefined),'original exception identity');
                if(node)check(node.getComponent(User).peer===node,'unique script peer mapping');
                if(node&&['normal','gc','recover'].includes(mode)){
                    const actual=[];for(const name of names)for(const axis of axes.slice(0,name==='_lrot'?4:3))actual.push(node[name][axis]);
                    check(JSON.stringify(actual)===JSON.stringify(tuple),'exact transform mirror');
                }
                if(mode==='setter-error')check(failedVector.y===19,'failed first member stops later coordinates');
                results.push({mode,trace:trace.slice(),failed:!!thrown,position:node?[node._lpos.x,node._lpos.y,node._lpos.z]:null});
            });
        }
        // Default coordinates are omitted independently; a patch must not
        // replace the prepared Vec3/Quat or overwrite those constructor values.
        source._lpos.y=0;source._lrot.w=1;source._lscale.x=1;
        call('compile-defaults',()=>prefab.compileCreateFunction());mode='defaults';
        call(mode,()=>{recording=true;let node;try{node=prefab._createFunction();}finally{recording=false;}
            check(node._lpos.y===19&&node._lrot.w===23&&node._lscale.x===29,'omitted members preserve user constructor state');
            results.push({mode,omitted:[node._lpos.y,node._lrot.w,node._lscale.x]});
        });
        current=failedVector=driver.action=null;for(const object of objects.reverse())object._destroyImmediate();for(const asset of assets)asset.destroy();director.resume();
        const sampleFile=jsb.fileUtils.getWritablePath()+(restarted?'sample-2.json':'sample-1.json');jsb.fileUtils.writeStringToFile(JSON.stringify({restarted,observations,results}),sampleFile);console.log('PREFAB_TRANSFORM_MEMBERS '+JSON.stringify({sampleFile}));
        if(!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
