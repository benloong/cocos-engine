'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'chunks', 'bundle.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
const moduleStart = 'System.register("chunks:///_virtual/builtin-pipeline.js"';
const start = source.indexOf(moduleStart);
assert.ok(start >= 0 && source.indexOf(moduleStart, start + 1) < 0);
const end = source.indexOf('\nSystem.register(', start + 1);
let builtin = source.slice(start, end < 0 ? undefined : end);

// The frozen export predates explicit registration. Apply the two Native
// notifications from the asset source to its compiled builder.
function replaceOnce(before, after) {
    assert.equal(builtin.split(before).length, 2, before);
    builtin = builtin.replace(before, after);
}
replaceOnce('_defineProperty(this, "_passBuilders", []);', [
    '_defineProperty(this, "_passBuilders", []);',
    '            jsb._registerBuiltin2D(this, this._pipelineEvent,',
    '              PipelineEventType.RENDER_CAMERA_BEGIN, PipelineEventType.RENDER_CAMERA_END);',
].join('\n'));
replaceOnce('this._initialized = true;', 'this._initialized = true;\n              jsb._registerBuiltin2D(this);');
source = '\n// Shift the frozen module coordinates.\n' + source.slice(0, start) + builtin +
    (end < 0 ? '' : source.slice(end));

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
