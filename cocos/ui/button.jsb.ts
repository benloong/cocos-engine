/* Copyright (c) 2026 Xiamen Yaji Software Co., Ltd. */
import { registerUIComponent } from '../2d/framework/native-ui-component.jsb';
import { Color } from '../core/math/color';
import { Color as DefaultColor } from '../core/math/color.jsb';
import { ValueType } from '../core/value-types/value-type';
import { EventHandler } from '../scene-graph/component-event-handler';
import { _idToClass, _nameToClass, getClassById, getClassByName, getClassId, getClassName } from '../core/utils/js-typed';
import { legacyCC } from '../core/global-exports';
import { isValid } from '../core/data/object';

export function bindButton (declaration: any): any {
    const type = registerUIComponent('Button', declaration, () => {}, [
        'interactable', 'transition', 'duration', 'zoomScale', 'target',
        'normalSprite', 'hoverSprite', 'pressedSprite', 'disabledSprite',
    ], {
        methods: [], facade: false,
        defaults: [['clickEvents', 'array'], ['_normalColor', 'clone', DefaultColor, 'WHITE'],
            ['_hoverColor', 'construct', DefaultColor, [211, 211, 211, 255]], ['_pressedColor', 'clone', DefaultColor, 'WHITE'],
            ['_disabledColor', 'construct', DefaultColor, [124, 124, 124, 255]]],
        valueTypes: { base: ValueType, color: Color, colorDescriptors: Object.getOwnPropertyDescriptors(Color.prototype),
            colorStatics: Object.getOwnPropertyDescriptors(Color) },
        control: { handler: EventHandler, descriptors: Object.getOwnPropertyDescriptors(EventHandler.prototype),
            statics: Object.getOwnPropertyDescriptors(EventHandler), ids: _idToClass, names: _nameToClass,
            legacy: legacyCC, validity: isValid, registry: { getClassById, getClassByName, getClassId, getClassName } },
    });
    type.Transition = declaration.Transition;
    type.EventType = declaration.EventType;
    return type;
}
