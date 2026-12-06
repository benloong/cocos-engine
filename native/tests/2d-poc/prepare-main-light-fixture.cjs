'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
const descriptor = /Object\.defineProperty\(renderSceneProto, 'mainLight', \{\s+enumerable: true,\s+configurable: true,\s+get\(\) \{\s+return this\.getMainLight\(\);\s+\}\s+\}\);/gu;
assert.equal([...source.matchAll(descriptor)].length, 1);
// Retain the receiver and result while changing the function source.
source = source.replace(descriptor, [
    'const mainLightDescriptor = {',
    '              enumerable: true, configurable: true,',
    '              get() { return Reflect.apply(this.getMainLight, this, []); }',
    '            };',
    "            Object.defineProperty(renderSceneProto, 'mainLight', mainLightDescriptor);",
].join('\n'));
const metadata = 'descriptors: Object.getOwnPropertyDescriptors(renderSceneProto)';
assert.equal(source.split(metadata).length, 2);
source = source.replace(metadata, metadata + ', mainLightDefault: mainLightDescriptor.get');

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
