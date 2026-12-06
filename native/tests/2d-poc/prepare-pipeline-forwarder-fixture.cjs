'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
const callback = /jsb\.buildRenderPipeline = function \(\) \{\s+const director = cclegacy\.director;\s+director\.buildRenderPipeline\(\);\s+\};/gu;
assert.equal([...source.matchAll(callback)].length, 1);
// Rewrite the implementation while keeping the same Director receiver.
source = source.replace(callback, [
    'const defaultBuildRenderPipeline = (jsb.buildRenderPipeline = function pipelineForwarderFixture() {',
    '              const director = cclegacy.director;',
    '              Reflect.apply(director.buildRenderPipeline, director, []);',
    '            });',
].join('\n'));
const descriptor = "pipelineBuildDescriptor: Object.getOwnPropertyDescriptor(jsb, 'buildRenderPipeline')";
assert.equal(source.split(descriptor).length, 2);
source = source.replace(descriptor, descriptor + ', pipelineBuildDefault: defaultBuildRenderPipeline');

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
