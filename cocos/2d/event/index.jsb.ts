/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { pointerEventDispatcher } from './pointer-event-dispatcher';

declare const jsb: any;

if (typeof jsb.Node._inputOrderRevision === 'function') {
    // Input dispatch is still migrated separately. Its existing consumer reads
    // native invalidation on demand, without activation calling back into TS.
    let dirty = false;
    let revision = -1;
    Object.defineProperty(pointerEventDispatcher, '_isListDirty', {
        configurable: true,
        get () { return dirty || revision !== jsb.Node._inputOrderRevision(); },
        set (value: boolean) {
            dirty = value;
            if (!value) revision = jsb.Node._inputOrderRevision();
        },
    });
}
