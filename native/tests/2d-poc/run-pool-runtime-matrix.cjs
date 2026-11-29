'use strict';
const path = require('node:path'), assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [directoryArg, resume] = process.argv.slice(2); assert.ok(directoryArg);
const directory = path.resolve(directoryArg), data = path.join(directory, 'builtin-post-draw-data');
const cases = [
    ['public-shrink', 'pool-shrink'], ['constructor', 'pool-constructor'], ['state', 'root-pool-state'],
    ['operations', 'pool-operations'], ['defaults', 'root-factory'], ['users', 'root-user-factory'],
    ['shrink', 'root-shrink'], ['lifecycle', 'pool-lifecycle'], ['mutation', 'root-factory-mutation'], ['detach', 'root-detach'],
];
const variants = ['OFF', 'components-only', 'ON', 'release-OFF', 'release-ON'];
assert.ok(resume === undefined || variants.some(variant => cases.some(([name]) => resume === variant + ':' + name)), 'explicit resume case');
let skipping = Boolean(resume), completed = 0;
for (const variant of variants) for (const [name, runner] of cases) {
    const identity = variant + ':' + name;
    if (skipping && resume !== identity) continue;
    skipping = false;
    const release = variant.startsWith('release-'), native = ['ON', 'release-ON'].includes(variant);
    const executable = path.join(directory, 'pool-runtime-' + (release ? '' : 'signed-') + variant, 'native-2d-m6-gpu.exe');
    console.log('POOL_RUNTIME_MATRIX', identity);
    // GL hosts run strictly one at a time; spawnSync must reach terminal status.
    const result = spawnSync(process.execPath, [path.join(__dirname, 'run-' + runner + '.cjs'), executable, data,
        path.join(directory, 'pool-api-' + name + '-' + variant + '.json'), native ? 'ON' : 'OFF'], {
        stdio: 'inherit', windowsHide: true, env: { ...process.env, CC_NATIVE_FRAME_COVERAGE: release ? '0' : '1' },
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, identity); ++completed;
}
console.log('POOL_RUNTIME_MATRIX_OK completed=' + completed);
