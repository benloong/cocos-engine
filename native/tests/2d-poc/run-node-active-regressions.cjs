'use strict';
// GL hosts run serially, including ordinary Release rollback launches.
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directory] = process.argv.slice(2); assert.ok(directory);
const base = path.resolve(directory), data = path.join(base, 'transition-dispatch-data');
const player = (name, release = false) => path.join(base, 'node-active-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
function run(name, runner, args = ['ON'], executable = player('ON')) {
    console.log('NODE_ACTIVE_REGRESSION', name);
    const result = spawnSync(process.execPath, [path.join(__dirname, 'run-' + runner + '.cjs'), executable, data,
        path.join(base, 'node-active-' + name + '.json'), ...args], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: '1' },
    });
    if (result.error) throw result.error; assert.equal(result.status, 0, name);
}
run('touch-before', 'node-touch', ['ON'], path.join(base, 'transition-dispatch-signed-ON/native-2d-m6-gpu.exe'));
for (const runner of ['component-state', 'node-runtime', 'scene-runtime']) {
    run(runner, runner); run(runner + '-getter', runner, ['ON', '--prototype-getter']);
}
for (const [name, flag] of [['driver', '--native-driver'], ['native-frame-sample', '--native-frame-sample'],
    ['component-timers', '--component-timers'], ['widgets', '--widgets']]) run(name, 'frame-baseline', [flag]);
for (const name of ['ON', 'OFF', 'components-only']) run('camera-' + name, 'frame-baseline',
    [name === 'OFF' ? '--camera-canvas-reference' : '--camera-canvas'], player(name));
const result = spawnSync(process.execPath, [path.join(__dirname, 'run-component-release-rollback.cjs'), player('ON', true), player('OFF', true), data,
    path.join(base, 'node-active-release-rollback.json')], { stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error; assert.equal(result.status, 0, 'Release rollback');
console.log('NODE_ACTIVE_REGRESSIONS_OK');
