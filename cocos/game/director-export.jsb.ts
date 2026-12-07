/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { Director as SharedDirector, director } from './director.legacy';
import { Scheduler, js, cclegacy } from '../core';
import { ComponentScheduler, LifeCycleInvoker, OneOffInvoker } from '../scene-graph/component-scheduler';
import NodeActivator from '../scene-graph/node-activator';
import { MutableForwardIterator } from '../core/utils/array';

export * from './director.legacy';
type PublicDirector = SharedDirector;
let PublicDirector: typeof SharedDirector = SharedDirector;
declare namespace PublicDirector {
    type OnBeforeLoadScene = SharedDirector.OnBeforeLoadScene;
    type OnUnload = SharedDirector.OnUnload;
    type OnSceneLoaded = SharedDirector.OnSceneLoaded;
    type OnSceneLaunched = SharedDirector.OnSceneLaunched;
    type OnLoadSceneProgress = SharedDirector.OnLoadSceneProgress;
}
export { PublicDirector as Director };
declare const jsb: any;

if (typeof jsb !== 'undefined' && typeof jsb.Director?._registerScheduler !== 'function' && jsb.Node._installNativeShell?.length === 5) {
    const native = jsb.Node._installNativeShell(undefined, { directorConstructor: {
        type: SharedDirector, scheduler: Scheduler, component: ComponentScheduler, activator: NodeActivator,
        oneOff: OneOffInvoker, lifecycle: LifeCycleInvoker, iterator: MutableForwardIterator, utilities: js,
        componentReset: Object.getOwnPropertyDescriptor(ComponentScheduler.prototype, 'unscheduleAll'),
        activatorReset: Object.getOwnPropertyDescriptor(NodeActivator.prototype, 'reset'),
        template: director._compScheduler,
    } });
    PublicDirector = native?.director || PublicDirector;
    cclegacy.Director = PublicDirector;
}
