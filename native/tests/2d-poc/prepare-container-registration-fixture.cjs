'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [fixture, output] = process.argv.slice(2);
assert.ok(fixture && output, 'expected exported data and a new output directory');
assert.ok(!fs.existsSync(output), 'use a new output directory');

const bundle = path.join('src', 'cocos-js', 'cc.js');
let source = fs.readFileSync(path.join(fixture, bundle), 'utf8');
const pool = /poolConstructor: \{\s+type: Pool\$1,\s+parent: ScalableContainer,\s+manager: scalableContainerManager,\s+max: max\$9/gu;
assert.equal([...source.matchAll(pool)].length, 1);
source = source.replace(pool, '$&,\n                  registered: true');
const maintenance = /jsb\.Director\._installFrameMaintenance\(manager,[\s\S]*?\}\), elapsed, interval\);/gu;
assert.equal([...source.matchAll(maintenance)].length, 1);
source = source.replace(maintenance, call => call.replace('_installFrameMaintenance', '_registerFrameMaintenance')
    .replace('elapsed, interval);', 'elapsed, interval, nativeEventCalls);'));

fs.cpSync(fixture, output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, bundle), source);
