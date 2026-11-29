/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { DEV, DEBUG } from 'internal:constants';
import { instantiate as sharedInstantiate } from './instantiate.legacy';
import { CCObject, CCObjectFlags, ValueType, js, cclegacy, editorExtrasTag, VERSION, warn } from '../core';
import { Node } from '../scene-graph/node';
import { Component } from '../scene-graph/component';
import { value } from '../core/utils/js-typed';
import debugInfos from '../../DebugInfos';

declare const jsb: any;
const native = typeof jsb !== 'undefined' && jsb.Node._installNativeShell?.length === 5
    ? jsb.Node._installNativeShell(undefined, { instantiateRuntime: {
        original: sharedInstantiate, legacy: cclegacy, object: CCObject, valueType: ValueType, node: Node, component: Component,
        helpers: js, value, editorExtrasTag, persistentMask: CCObjectFlags.PersistentMask, dev: DEV, warn,
        debug: DEBUG, debugInfos: DEBUG ? debugInfos : undefined, version: VERSION,
    } }) : undefined;

const publicInstantiate: typeof sharedInstantiate = native || sharedInstantiate;
export { publicInstantiate as instantiate };
