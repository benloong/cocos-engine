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
        const stagedOwner = node('staged components');
        const existing = stagedOwner.addComponent(cc.UIOpacity);
        const incoming = new cc.UIOpacity();
        const staged = [incoming];
        Object.defineProperty(staged, Symbol.iterator, { configurable: true, get () {
            trace.push('iterator');
            return Array.prototype[Symbol.iterator];
        } });
        Object.defineProperty(staged, 'some', { configurable: true, get () {
            trace.push('some');
            throw raw;
        } });
        stagedOwner._components = staged;
        check(attempt('component-validation-error', () => stagedOwner._components).error === raw, 'validation throws the raw getter value');
        check(trace.join() === 'iterator,some' && stagedOwner._readComponents()[0] === existing && incoming.node === null,
            'validation reads Set before some and preserves the existing component');
        results.push({ mode: 'component-validation-error', trace: trace.splice(0) });
        delete staged.some;
        check(call('component-validation-retry', () => stagedOwner._components)[0] === incoming && incoming.node === stagedOwner && existing.node === null,
            'retry commits staged replacement');
        results.push({ mode: 'component-validation-retry', trace: trace.splice(0) });
        stagedOwner._components = [incoming, incoming];
        const duplicate = attempt('component-validation-duplicate', () => stagedOwner._components);
        check(duplicate.threw && duplicate.error.message === 'Invalid restored components on staged components', 'duplicate validation diagnostic');
        check(call('component-validation-cleared', () => stagedOwner._components)[0] === incoming, 'invalid duplicate clears staging');
        existing.destroy();
        results.push({ mode: 'component-validation-duplicate', error: duplicate.error.message });

        const originalMatcher = Object.getOwnPropertyDescriptor(cc.Component, Symbol.hasInstance);
        const wideValue = (1n << 200n) + 7n;
        let ownerReads = 0;
        const scriptCandidate = { get node () {
            trace.push('owner');
            return ++ownerReads === 1 ? wideValue : stagedOwner;
        } };
        const customList = [incoming];
        customList.some = function (predicate) {
            check(this === customList && predicate.name === '' && predicate.length === 1, 'validator has its original shape');
            check(predicate(wideValue) === true && predicate(scriptCandidate) === false, 'validator preserves a raw argument and checks both owner reads');
            return false;
        };
        try {
            Object.defineProperty(cc.Component, Symbol.hasInstance, { configurable: true, value (candidate) {
                check(this === cc.Component && arguments.length === 1, 'custom matcher receives the Component constructor and one argument');
                if (candidate === wideValue) { trace.push('wide'); return 0n; }
                check(candidate === scriptCandidate, 'matcher receives the original script candidate');
                trace.push('candidate');
                return wideValue;
            } });
            stagedOwner._components = customList;
            check(call('component-validation-matcher', () => stagedOwner._components)[0] === incoming, 'custom validation leaves attached component in place');
            check(trace.join() === 'wide,candidate,owner,owner', 'custom match and ownership lookup order');
            results.push({ mode: 'component-validation-matcher', trace: trace.splice(0) });

            Object.defineProperty(cc.Component, Symbol.hasInstance, { configurable: true, get () { throw raw; } });
            stagedOwner._components = [incoming];
            check(attempt('component-validation-matcher-error', () => stagedOwner._components).error === raw, 'matcher getter throws its original value');
        } finally {
            if (originalMatcher) Object.defineProperty(cc.Component, Symbol.hasInstance, originalMatcher);
            else delete cc.Component[Symbol.hasInstance];
        }
        check(call('component-validation-matcher-retry', () => stagedOwner._components)[0] === incoming, 'matcher failure retains staged component');

        const rollbackOwner = node('rollback components');
        const prefix = rollbackOwner.addComponent(cc.UITransform);
        const previous = rollbackOwner.addComponent(cc.UIOpacity);
        const replacementOpacity = new cc.UIOpacity();
        const rejected = new cc.Widget();
        const mount = rollbackOwner._mountComponent;
        const unmount = rollbackOwner._unmountComponent;
        rollbackOwner._mountComponent = function (component, hooks) {
            const label = component === previous ? 'previous' : component === replacementOpacity ? 'replacement' : 'rejected';
            trace.push('mount:' + label + ':' + hooks);
            if (component === rejected) throw raw;
            return mount.call(this, component, hooks);
        };
        rollbackOwner._unmountComponent = function (component) {
            trace.push(component === previous ? 'unmount:previous' : 'unmount:replacement');
            return unmount.call(this, component);
        };
        rollbackOwner._components = [prefix, replacementOpacity, rejected];
        check(attempt('component-replacement-rollback', () => rollbackOwner._components).error === raw,
            'rollback rethrows the original mount failure');
        const afterFailure = call('component-replacement-rollback-state', () => rollbackOwner._components);
        check(afterFailure.length === 2 && afterFailure[0] === prefix && afterFailure[1] === previous &&
            previous.node === rollbackOwner && replacementOpacity.node === null && rejected.node === null, 'rollback restores the old list and ownership');
        check(trace.join() === 'unmount:previous,mount:replacement:0,mount:rejected:0,unmount:replacement,mount:previous:-1',
            'rollback keeps the prefix and restores the old suffix with the captured hooks');
        results.push({ mode: 'component-replacement-rollback', trace: trace.splice(0) });

        const completion = [prefix, replacementOpacity];
        let iterations = 0;
        completion[Symbol.iterator] = function () {
            if (++iterations === 1) return Array.prototype[Symbol.iterator].call(this);
            return {
                next () { return { value: { get constructor () { trace.push('complete'); throw raw; } }, done: false }; },
                return () { trace.push('close'); throw Error('iterator close error'); },
            };
        };
        rollbackOwner._components = completion;
        check(attempt('component-replacement-completion-error', () => rollbackOwner._components).error === raw,
            'iterator close preserves the original completion error');
        check(call('component-replacement-completion-state', () => rollbackOwner._components)[1] === previous && replacementOpacity.node === null,
            'completion error rolls back the replacement');
        check(trace.join() === 'unmount:previous,mount:replacement:0,complete,close,unmount:replacement,mount:previous:-1',
            'iterator closes before the completed attachment is rolled back');
        results.push({ mode: 'component-replacement-completion-error', trace: trace.splice(0) });
        replacementOpacity.destroy();
        rejected.destroy();
        driver.action=driver.result=null;
        for(const value of nodes.reverse())value._destroyImmediate();director.resume();
        const sampleFile=jsb.fileUtils.getWritablePath()+(restarted?'sample-2.json':'sample-1.json');jsb.fileUtils.writeStringToFile(JSON.stringify({restarted,results,observations}),sampleFile);console.log('PREFAB_TOPOLOGY '+JSON.stringify({sampleFile}));
        if(!restarted){jsb.fileUtils.writeStringToFile('1',marker);director.once(E.END_FRAME,()=>__restartVM());}else cc.game.end();
    }
}
