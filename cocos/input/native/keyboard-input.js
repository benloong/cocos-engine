/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { EventKeyboard } from '@cocos/engine/cocos/input/types';
import { EventTarget } from '@cocos/engine/cocos/core/event';
import { code2KeyCode } from '../../../pal/input/keycodes.js';

const nativeKeyCodes = {
    12: 144,
    10048: 96, 10049: 97, 10050: 98, 10051: 99, 10052: 100,
    10053: 101, 10054: 102, 10055: 103, 10056: 104, 10057: 105,
    20013: 2003, 20016: 2000, 20017: 2001, 20018: 2002,
};

function getKeyCode(event) {
    if (event.code) {
        if (event.code in code2KeyCode) return code2KeyCode[event.code];
        console.error(`Can not find keyCode for code: ${event.code}`);
    }
    return nativeKeyCodes[event.keyCode] || event.keyCode;
}

export class KeyboardInputSource {
    _eventTarget = new EventTarget();
    _pressed = new Set();

    constructor() {
        if (!jsb.Input) {
            jsb.onKeyDown = event => this.dispatchKeyboardDownEvent(event);
            jsb.onKeyUp = event => this.dispatchKeyboardUpEvent(event);
        }
    }

    dispatchKeyboardDownEvent(event) {
        const key = getKeyCode(event);
        this._emit(event, key, this._pressed.has(key) ? 'key-pressing' : 'keydown');
        this._pressed.add(key);
    }

    dispatchKeyboardUpEvent(event) {
        const key = getKeyCode(event);
        this._pressed.delete(key);
        this._emit(event, key, 'keyup');
    }

    on(type, callback, target) {
        this._eventTarget.on(type, callback, target);
    }

    _emit(event, key, type) {
        const keyboard = new EventKeyboard(key, type);
        keyboard.windowId = event.windowId;
        this._eventTarget.emit(type, keyboard);
    }
}
