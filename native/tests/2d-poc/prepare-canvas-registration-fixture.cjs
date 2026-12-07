'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// Registration used only when replaying historical Native adapter fixtures.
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

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const adapter = path.join('jsb-adapter', 'web-adapter.js');
const source = fs.readFileSync(path.join(fixture, adapter), 'utf8');
fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, adapter), source + registration);
