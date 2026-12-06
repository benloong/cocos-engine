'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
const source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
const ctor = /modelProto\._ctor = function \(\) \{\s*this\._device = deviceManager\.gfxDevice;\s*\};/gu;
assert.equal([...source.matchAll(ctor)].length, 1);
// Equivalent behavior with a different function body and SDK fingerprint.
const registered = source.replace(ctor, [
    'modelProto._ctor = function initializeModelFixture() {',
    '              this._device = Reflect.get(deviceManager, "gfxDevice");',
    '            };',
    '            jsb._registerModelConstructor(Model, modelProto._ctor, deviceManager);',
].join('\n'));

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), registered);
