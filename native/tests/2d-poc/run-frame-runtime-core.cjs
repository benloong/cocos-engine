'use strict';
// Run only after the player cohort has stopped: several no-VM cases use GLES.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');
const [directoryArg] = process.argv.slice(2); assert.ok(directoryArg);
const directory = path.resolve(directoryArg), core = path.join(directory, 'core');
assert.match(fs.readFileSync(path.join(directory, 'regressions.log'), 'utf8'), /FRAME_RUNTIME_COHORT_OK configurations=177/,
    'finish the serial player cohort before starting GLES core cases');
const resources = JSON.parse(fs.readFileSync(path.join(directory, 'resources.json'), 'utf8'));
assert.equal(execFileSync('git', ['diff', resources.nativeSourceCommit, '--name-only', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'cc.config.json'], { encoding: 'utf8' }).trim(), '');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const log = fs.openSync(path.join(directory, 'core.log'), 'w'), results = [];
try {
    for (const name of ['root_object_pools', 'director_state', 'runtime_events', 'pointer_dispatcher', 'node_pointer', 'touch',
        'touch_claims', 'pointer_input', 'widget_core', 'button_core', 'button_input', 'toggle_core']) {
        const player = path.join(core, 'cc2d_' + name + '.exe');
        fs.writeSync(log, 'CORE_TEST ' + name + '\n');
        const value = spawnSync(player, [], { cwd: core, stdio: ['ignore', log, log], windowsHide: true, timeout: 120000 });
        if (value.error) throw value.error;
        assert.equal(value.status, 0, name);
        results.push({ name, player: hash(player), status: value.status });
        console.log('CORE_TEST_OK ' + name);
    }
} finally { fs.closeSync(log); }
fs.writeFileSync(path.join(directory, 'core-results.json'), JSON.stringify(results, null, 2) + '\n');
console.log('FRAME_RUNTIME_CORE_OK tests=12');
