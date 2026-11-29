'use strict';
// Run players serially: independent GL hosts can interfere with pixel baselines.
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directory, resume, artifactPrefix = 'builtin-shadow', baselineDirectory = directory] = process.argv.slice(2); assert.ok(directory);
assert.match(artifactPrefix, /^[a-z][a-z0-9-]*$/);
assert.ok(resume === undefined || ['--all', '--direct-only', '--from-inherited', '--from-camera-components-only'].includes(resume));
let skipping = resume === '--from-inherited' ? 'bloom-ON' : resume === '--from-camera-components-only' ? 'camera-components-only' : null;
const base = path.resolve(directory), data = path.join(base, 'builtin-post-draw-data');
const gpuData = path.join(base, 'builtin-shadow-data'), previousGPU = path.join(base, 'builtin-post-gpu-data');
const baselineData = path.resolve(baselineDirectory);
const outputNames = new Set();
const player = (name, release = false) => path.join(base, artifactPrefix + '-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
function run(name, runner = name, args = ['ON'], configuration = 'ON', bundle = data, executable = player(configuration)) {
    if (skipping && name !== skipping) return;
    skipping = null;
    assert.ok(!outputNames.has(name), 'duplicate regression output: ' + name); outputNames.add(name);
    console.log('BUILTIN_SHADOW_REGRESSION', name);
    const result = spawnSync(process.execPath, [path.join(__dirname, 'run-' + runner + '.cjs'), executable, bundle,
        path.join(base, artifactPrefix + '-' + name + '.json'), ...args], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: name.startsWith('gpu-release-') ? '0' : '1' },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, name);
}
for (const profile of ['normal', 'loader', 'shadow-override', 'sdk', 'unknown']) run(profile === 'normal' ? 'ON' : profile === 'shadow-override' ? 'override' : profile, 'builtin-shadow', ['ON', profile], 'ON', gpuData);
run('before', 'builtin-shadow', ['BEFORE'], 'ON', path.join(baselineData, 'builtin-shadow-data'), path.join(base, 'builtin-bloom-signed-ON/native-2d-m6-gpu.exe'));
run('OFF', 'builtin-shadow', ['OFF'], 'OFF', gpuData);
run('components-only', 'builtin-shadow', ['OFF'], 'components-only', gpuData);
for (const name of ['ON', 'OFF']) run('gpu-release-' + name, 'builtin-shadow', [name], name, gpuData, player(name, true));
if (resume === '--direct-only') { console.log('BUILTIN_SHADOW_DIRECT_OK'); process.exit(0); }
for (const name of ['ON', 'loader']) run('bloom-' + name, 'builtin-bloom', ['ON', ...(name === 'loader' ? ['loader'] : [])], 'ON', previousGPU);
for (const name of ['ON', 'loader']) run('post-gpu-' + name, 'builtin-post-gpu', ['ON', ...(name === 'loader' ? ['loader'] : [])], 'ON', previousGPU);
for (const name of ['ON', 'loader']) run('post-draw-' + name, 'builtin-post-draw', ['ON', ...(name === 'loader' ? ['--unknown-loader'] : [])]);
for (const name of ['ON', 'loader']) run('geometry-' + name, 'builtin-geometry', ['ON', ...(name === 'loader' ? ['--unknown-loader'] : [])]);
run('parent-ON', 'object-commit');
run('parent-getter', 'object-commit', ['ON', '--prototype-getter']);
run('parent-before', 'object-commit', ['ON'], 'ON', path.join(baselineData, 'builtin-post-draw-data'), path.join(base, 'builtin-post-draw-signed-ON/native-2d-m6-gpu.exe'));
run('parent-old', 'object-commit', ['ON'], 'ON', path.join(base, 'builtin-forward-data'));
run('parent-OFF', 'object-commit', ['OFF'], 'OFF');
run('parent-components-only', 'object-commit', ['OFF'], 'components-only');
for (const name of ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup',
    'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback',
    'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance']) run(name);
for (const [name, profile] of [['normal'], ['override', '--prototype-override'], ['getter', '--prototype-getter']])
    run('methods-' + name, 'source-methods', ['ON', ...(profile ? [profile] : [])]);
run('source-dispatch');
run('bootstrap-ON', 'native-bootstrap');
run('bootstrap-getter', 'native-bootstrap', ['ON', '--prototype-getter']);
run('director-init-ON', 'director-initialization');
run('director-init-getter', 'director-initialization', ['ON', '--prototype-getter']);
run('root-init-ON', 'root-initialization');
run('root-init-getter', 'root-initialization', ['ON', '--prototype-getter']);
run('decode-ON', 'pipeline-decode');
run('decode-getter', 'pipeline-decode', ['ON', '--prototype-getter']);
run('forward-ON', 'builtin-forward');
run('forward-loader', 'builtin-forward', ['ON', '--unknown-loader']);
run('render-ON', 'builtin-render');
run('render-loader', 'builtin-render', ['ON', '--unknown-loader']);
run('camera-config-ON', 'builtin-camera');
run('camera-config-loader', 'builtin-camera', ['ON', '--unknown-loader']);
run('control-ON', 'builtin-control');
run('control-unknown', 'builtin-control', ['ON', '--unknown-module']);
run('build-ON', 'pipeline-build');
run('build-getter', 'pipeline-build', ['ON', '--prototype-getter']);
run('services-ON', 'pipeline-services');
run('services-getter', 'pipeline-services', ['ON', '--prototype-getter']);
run('setup-ON', 'pipeline-setup');
run('setup-getter', 'pipeline-setup', ['ON', '--prototype-getter']);
run('startup-ON', 'director-startup');
run('startup-getter', 'director-startup', ['ON', '--prototype-getter']);
run('startup-unknown', 'director-startup', ['ON', '--unknown-canvas']);
run('construction-ON', 'director-constructors');
run('construction-getter', 'director-constructors', ['ON', '--prototype-getter']);
run('base-ON', 'base-constructors');
run('base-getter', 'base-constructors', ['ON', '--prototype-getter']);
run('transition-ON', 'transition-dispatch');
run('transition-getter', 'transition-dispatch', ['ON', '--prototype-getter']);
run('active-ON', 'node-active');
run('active-getter', 'node-active', ['ON', '--prototype-getter']);
run('entry-ON', 'scene-runtime');
run('entry-getter', 'scene-runtime', ['ON', '--prototype-getter']);
run('director-ON', 'director-api');
run('director-getter', 'director-api', ['ON', '--prototype-getter']);
run('system-ON', 'system-runtime');
run('system-getter', 'system-runtime', ['ON', '--prototype-getter']);
run('scheduler-ON', 'scheduler-api');
run('scheduler-getter', 'scheduler-api', ['ON', '--prototype-getter']);
run('constructors-ON', 'scheduler-constructor');
run('constructors-getter', 'scheduler-constructor', ['ON', '--prototype-getter']);
run('cleanup-ON', 'runtime-cleanup');
run('cleanup-getter', 'runtime-cleanup', ['ON', '--prototype-getter']);
run('scene-ON', 'scene-release');
run('scene-getter', 'scene-release', ['ON', '--prototype-getter']);
run('release-ON', 'release-runtime');
run('release-getter', 'release-runtime', ['ON', '--prototype-getter']);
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
    path.join(base, artifactPrefix + '-release-rollback.json')], { stdio: 'inherit', windowsHide: true });
if (rollback.error) throw rollback.error;
assert.equal(rollback.status, 0, 'Release rollback');
console.log('BUILTIN_SHADOW_REGRESSIONS_OK');




