'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [sourceArg, destinationArg] = process.argv.slice(2); assert.ok(sourceArg && destinationArg);
const source = path.resolve(sourceArg), destination = path.resolve(destinationArg), engine = path.resolve(__dirname, '../../..');
assert.notEqual(source, destination); assert.ok(!fs.existsSync(destination), 'Use a new project directory');
fs.mkdirSync(destination, { recursive: true });
for (const name of ['assets', 'settings', 'package.json', 'tsconfig.json', 'build-config.json']) fs.cpSync(path.join(source, name), path.join(destination, name), { recursive: true });
const resources = path.join(destination, 'assets/resources/NativePost'); fs.mkdirSync(resources, { recursive: true });
const effects = [
    ['FXAA', 'fxaa-hq1', 'aaa41e94-51b3-4a42-a4d5-5135f8910031'],
    ['FSR', 'fsr1', 'aaa41e94-51b3-4a42-a4d5-5135f8910032'],
    ['BloomKawase', 'bloom-kawase-dual', 'aaa41e94-51b3-4a42-a4d5-5135f8910033'],
    ['BloomMipmap', 'bloom-mipmap-blur', 'aaa41e94-51b3-4a42-a4d5-5135f8910034'],
];
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const manifest = [];
for (const [name, effect, uuid] of effects) {
    const file = path.join(engine, 'editor/assets/effects/pipeline/post-process', effect + '.effect'), meta = JSON.parse(fs.readFileSync(file + '.meta', 'utf8'));
    const material = { __type__: 'cc.Material', _name: name, _objFlags: 0, _native: '', _effectAsset: { __uuid__: meta.uuid }, _techIdx: 0, _defines: [], _props: [] };
    fs.writeFileSync(path.join(resources, name + '.mtl'), JSON.stringify(material, null, 2) + '\n');
    fs.writeFileSync(path.join(resources, name + '.mtl.meta'), JSON.stringify({ ver: '1.0.21', importer: 'material', imported: true, uuid, files: ['.json'], subMetas: {}, userData: {} }, null, 2) + '\n');
    manifest.push({ name, uuid, effect: path.relative(engine, file).replaceAll('\\', '/'), effectUUID: meta.uuid, effectSHA256: hash(file) });
}
fs.writeFileSync(path.join(destination, 'native-post-assets.json'), JSON.stringify({ engine, source, effects: manifest }, null, 2) + '\n');
console.log('POST_PROCESS_PROJECT_READY', destination);
