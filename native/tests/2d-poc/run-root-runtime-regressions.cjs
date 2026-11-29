'use strict';
// Dedicated output directory preserves all previous SDK/player evidence.
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directory] = process.argv.slice(2); assert.ok(directory);
const base = path.resolve(directory), data = path.join(base, 'builtin-post-draw-data');
function run(runner, args, coverage = true) {
    const result = spawnSync(process.execPath, [path.join(__dirname, runner), ...args], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: coverage ? '1' : '0' },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, runner + ':' + args.join(' '));
}
for (const [name, configuration, mode, release] of [
    ['ON', 'ON', 'ON'], ['before', 'ON', 'BEFORE'], ['OFF', 'OFF', 'OFF'], ['components-only', 'components-only', 'OFF'],
    ['release-ON', 'ON', 'ON', true], ['release-OFF', 'OFF', 'OFF', true],
]) {
    const prefix = name === 'before' ? 'director-state' : 'pool-runtime';
    const player = path.join(base, prefix + '-' + (release ? 'release-' : 'signed-') + configuration, 'native-2d-m6-gpu.exe');
    run('run-root-owner.cjs', [player, data, path.join(base, 'pool-runtime-state-' + name + '.json'), mode], !release);
}
// Historical players retain their matching SDK, including its source guards.
run('run-director-state-regressions.cjs', [base, 'pool-runtime', '--all', path.join(base, 'historical')]);
console.log('ROOT_RUNTIME_REGRESSIONS_OK');
