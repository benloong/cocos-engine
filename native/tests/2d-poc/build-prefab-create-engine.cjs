'use strict';
const path = require('node:path');
const [outArg, jitMode = 'ON'] = process.argv.slice(2);
if (!outArg || !['ON', 'OFF'].includes(jitMode)) throw Error('Expected output directory and optional JIT ON/OFF');
const out = path.resolve(outArg), root = path.resolve(__dirname, '../../..'); process.chdir(root);
require(path.join(root, 'scripts/ensure-pal.cjs'))();
const { buildEngine } = require(path.join(root, 'node_modules/@cocos/ccbuild'));
buildEngine({ engine: root, out, platform: 'WINDOWS', mode: 'BUILD',
    features: ['base', '2d', 'rich-text', 'graphics', 'mask', 'ui', 'affine-transform', 'custom-pipeline', 'custom-pipeline-builtin-scripts'],
    flags: { DEBUG: false, SUPPORT_JIT: jitMode === 'ON', NET_MODE: 0, SERVER_MODE: false }, moduleFormat: 'system', compress: false, sourceMap: false, inlineEnum: true, nativeCodeBundleMode: 'wasm', targets: 'chrome 80',
}).then(() => {
    require('./verify-native-sdk-fingerprint.cjs').verify(path.join(out, 'cc.js'));
    process.stdout.write('PREFAB_CREATE_SDK_READY JIT=' + jitMode + '\n', () => process.exit(0));
})
    .catch(error => process.stderr.write(String(error.stack || error) + '\n', () => process.exit(1)));
