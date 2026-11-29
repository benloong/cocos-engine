'use strict';
// Each GL process is terminal before starting the next one.
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directory, artifactPrefix = 'director-state', resume, baselineDirectory = directory] = process.argv.slice(2); assert.ok(directory);
assert.match(artifactPrefix, /^[a-z][a-z0-9-]*$/);
assert.ok(resume === undefined || ['--all', '--from-camera-components-only'].includes(resume));
const base = path.resolve(directory), data = path.join(base, 'builtin-post-draw-data');
function run(runner, args, coverage = true) {
    const result = spawnSync(process.execPath, [path.join(__dirname, runner), ...args], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: coverage ? '1' : '0' },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, runner + ':' + args.join(' '));
}
for (const [name, configuration, mode, release] of resume === '--from-camera-components-only' ? [] : [
    ['ON', 'ON', 'ON'], ['before', 'ON', 'BEFORE'], ['OFF', 'OFF', 'OFF'], ['components-only', 'components-only', 'OFF'],
    ['release-ON', 'ON', 'ON', true], ['release-OFF', 'OFF', 'OFF', true],
]) {
    const prefix = name === 'before' ? 'builtin-shadow' : artifactPrefix;
    const player = path.join(base, prefix + '-' + (release ? 'release-' : 'signed-') + configuration, 'native-2d-m6-gpu.exe');
    run('run-director-state.cjs', [player, data, path.join(base, artifactPrefix + '-loading-' + name + '.json'), mode], !release);
}
run('run-builtin-shadow-regressions.cjs', [base, resume || '--all', artifactPrefix, baselineDirectory]);
console.log('DIRECTOR_STATE_REGRESSIONS_OK');
