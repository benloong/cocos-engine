'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
for (const [declaration, marker] of [
    ['function va(a, c) {', 'registered-inflate-fixture'],
    ['va.prototype.i = function () {', 'registered-decompress-fixture'],
]) {
    assert.equal(source.split(declaration).length, 2);
    // Change source identity without changing the decoder's operations.
    source = source.replace(declaration, declaration + '\n                void ' + JSON.stringify(marker) + ';');
}
const services = /renderPipelineServices: \{\s+namespace: render,\s+zlib: _p,\s+builders: customPipelineBuilderMap,\s+resize: forceResizeAllWindows/gu;
assert.equal([...source.matchAll(services)].length, 1);
source = source.replace(services, '$&, layoutCodec: { inflate: _p.Inflate, decompress: _p.Inflate.prototype.decompress }');

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
