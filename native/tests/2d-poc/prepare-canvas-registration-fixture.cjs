'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const addRegistration = require('../../../scripts/native-canvas-size-registration.cjs');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const adapter = path.join('jsb-adapter', 'web-adapter.js');
const source = fs.readFileSync(path.join(fixture, adapter), 'utf8');
fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, adapter), addRegistration(source));
