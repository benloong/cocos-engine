'use strict';
// Run players serially: independent GL hosts can interfere with pixel baselines.
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directory] = process.argv.slice(2); assert.ok(directory);
const base = path.resolve(directory), data = path.join(base, 'object-commit-data');
const player = (name, release = false) => path.join(base, 'object-commit-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
function run(name, runner = name, args = ['ON'], configuration = 'ON') {
    console.log('OBJECT_COMMIT_REGRESSION', name);
    const result = spawnSync(process.execPath, [path.join(__dirname, 'run-' + runner + '.cjs'), player(configuration), data,
        path.join(base, 'object-commit-' + name + '.json'), ...args], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: '1' },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, name);
}
for (const name of ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup',
    'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback',
    'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance']) run(name);
for (const [name, profile] of [['normal'], ['override', '--prototype-override'], ['getter', '--prototype-getter']])
    run('methods-' + name, 'source-methods', ['ON', ...(profile ? [profile] : [])]);
run('source-dispatch');
run('transfer-ON', 'image-transfer');
run('transfer-getter', 'image-transfer', ['ON', '--prototype-getter']);
run('runtime-ON', 'asset-runtime');
run('runtime-getter', 'asset-runtime', ['ON', '--prototype-getter']);
run('init-ON', 'asset-init');
run('init-getter', 'asset-init', ['ON', '--prototype-getter']);
run('api-ON', 'material-api');
run('api-getter', 'material-api', ['ON', '--prototype-getter']);
run('slots-ON', 'material-slots');
run('slots-getter', 'material-slots', ['ON', '--prototype-getter']);
run('sprite-ON', 'sprite-init');
run('sprite-getter', 'sprite-init', ['ON', '--prototype-getter']);
run('renderer-ON', 'renderer-init');
run('renderer-getter', 'renderer-init', ['ON', '--prototype-getter']);
run('color-ON', 'color-views');
run('color-getter', 'color-views', ['ON', '--prototype-getter']);
run('values-ON', 'component-values');
run('values-getter', 'component-values', ['ON', '--prototype-getter']);
run('component-constructors-ON', 'component-constructors');
run('component-constructors-getter', 'component-constructors', ['ON', '--prototype-getter']);
run('component-fields-ON', 'component-fields');
run('component-fields-getter', 'component-fields', ['ON', '--prototype-getter']);
for (const [name, runner] of [['component-state', 'component-state'], ['ui-transform-wrapper', 'ui-transform-wrapper'], ['node-views', 'node-views'], ['node-runtime', 'node-runtime'], ['node-events-api', 'node-events-api'], ['node-processor', 'node-processor'], ['window', 'window-notify'], ['policy', 'view-policy'], ['coordination', 'view-adapt'], ['pal', 'screen-services'], ['facade', 'screen-facade'],
    ['invoker', 'invoker'], ['eventify', 'eventify'], ['pointer-facade', 'pointer-facade']]) {
    run(name === runner ? name + '-ON' : name, runner);
    run(name + '-getter', runner, ['ON', '--prototype-getter']);
}
for (const [name, runner, args] of [['event-target', 'event-target', ['ON']], ['target-touch', 'event-target', ['ON', '--touch-profile']],
    ['target-alias', 'event-target', ['ON', '--preexpose']], ['storage-preinit', 'callback-storage', ['ON', '--preinit-push']],
    ['touch-source', 'pointer-source', ['ON', '--touch-profile']], ['mouse-role', 'source-role', ['ON']], ['touch-role', 'source-role', ['ON', '--touch-profile']]]) run(name, runner, args);
for (const [name, flag] of [['native-frame-sample', '--native-frame-sample'], ['native-scheduler', '--native-scheduler'], ['native-systems', '--native-systems'],
    ['node-events', '--node-events'], ['component-timers', '--component-timers'], ['widgets', '--widgets']]) run(name, 'frame-baseline', [flag]);
for (const name of ['ON', 'OFF', 'components-only']) run('camera-' + name, 'frame-baseline', [name === 'OFF' ? '--camera-canvas-reference' : '--camera-canvas'], name);
const rollback = spawnSync(process.execPath, [path.join(__dirname, 'run-component-release-rollback.cjs'), player('ON', true), player('OFF', true), data,
    path.join(base, 'object-commit-release-rollback.json')], { stdio: 'inherit', windowsHide: true });
if (rollback.error) throw rollback.error;
assert.equal(rollback.status, 0, 'Release rollback');
console.log('OBJECT_COMMIT_REGRESSIONS_OK');
