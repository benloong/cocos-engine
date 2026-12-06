'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');

// Apply the Native-only registration calls to the compiled frozen fixture.
// Find each helper separately so repeated descriptor text is unambiguous.
function afterHelper(start, end, statement) {
    const first = source.indexOf(start);
    assert.ok(first >= 0 && source.indexOf(start, first + 1) < 0, start);
    const last = source.indexOf(end, first);
    assert.ok(last > first, end);
    const close = source.lastIndexOf('\n            }', last - 1);
    assert.ok(close > first, start);
    source = source.slice(0, close) + '\n              ' + statement + source.slice(close);
}
afterHelper('function cacheProperty(ctor, property)', 'function cacheUnderlyingData(ctor)',
    "jsb._registerGeometry(ctor.prototype, property, 'reference');");
afterHelper('function cacheUnderlyingData(ctor)', 'const defineAttrFloat =',
    "jsb._registerGeometry(ctor.prototype, '_arraybuffer', 'buffer');");
afterHelper('const defineAttrFloat = (kls, attr)', 'const defineAttrInt =',
    "jsb._registerGeometry(kls.prototype, desc.fieldName, 'float');");
afterHelper('const defineAttrInt = (kls, attr)', "cacheProperty(ns.Line, 's');",
    "jsb._registerGeometry(kls.prototype, desc.fieldName, 'int');");
const pipeline = 'const nativePipelineNamespace =';
assert.equal(source.split(pipeline).length, 2);
source = source.replace(pipeline, 'jsb._registerGeometry(geometry.Sphere, geometry.AABB, Vec3, geometry.intersect, Mat3);\n            ' + pipeline);

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
