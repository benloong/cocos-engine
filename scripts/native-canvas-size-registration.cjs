'use strict';

// The stock Native adapter declares the getters backed by its _width and
// _height fields before project code can replace either descriptor.
const registration = `
;(function () {
    const register = globalThis.jsb && globalThis.jsb._registerCanvasDimensions;
    const canvas = globalThis.HTMLCanvasElement;
    if (typeof register !== 'function' || typeof canvas !== 'function') return;
    const prototype = canvas.prototype;
    const width = Object.getOwnPropertyDescriptor(prototype, 'width');
    const height = Object.getOwnPropertyDescriptor(prototype, 'height');
    register(canvas, prototype, width && width.get, height && height.get);
})();
`;

module.exports = function addNativeCanvasSizeRegistration(source) {
    return source + registration;
};
