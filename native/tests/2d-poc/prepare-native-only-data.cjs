'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [template, engine, output] = process.argv.slice(2);
assert.ok(template && engine && output, 'expected exported resources, a native engine directory, and a new output directory');
assert.ok(!fs.existsSync(output), 'preserve the original exported resources');
fs.cpSync(template, output, { recursive: true, errorOnExist: true, force: false });
fs.cpSync(engine, path.join(output, 'src', 'cocos-js'), { recursive: true });

// The original project preloads a bundle with user components. Keep its
// serialized scene available for the rejection test. The pure Native runners
// each supply their own scene before launching the game.
const scripts = path.join(output, 'assets', 'main', 'index.js');
assert.match(fs.readFileSync(scripts, 'utf8'), /M6StyledRichTextEvents/);
fs.writeFileSync(scripts, 'System.register("virtual:///prerequisite-imports/main", [], function () { return { execute() {} }; });\n');
