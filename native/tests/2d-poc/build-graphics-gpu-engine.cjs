'use strict';
const path=require('path');
const root=path.resolve(__dirname,'../../..');
process.chdir(root);
require(path.join(root,'scripts/ensure-pal.cjs'))();
const { buildEngine }=require(path.join(root,'node_modules/@cocos/ccbuild'));
const platform=process.argv[2]||'WINDOWS';
const mode=process.argv[3]||'graphics';
if(!['graphics','richtext'].includes(mode))throw new Error('Unknown probe mode');
if(!['WINDOWS','HTML5'].includes(platform)) throw new Error('Unknown probe platform');
const isNative=platform==='WINDOWS';
const release = process.argv[4] === '--release-out';
if (process.argv.length > 4 && !(release && isNative && process.argv.length === 6)) {
    throw new Error('Expected a platform and probe mode, optionally --release-out <directory> for Windows');
}
const out = release ? path.resolve(process.argv[5])
    : path.join(__dirname,`build/${mode}-gpu-project/build/${isNative?'windows/data/src':'web-mobile'}/cocos-js`);
const features=['base','2d','rich-text','graphics','mask','ui','affine-transform','custom-pipeline','custom-pipeline-builtin-scripts'];
if(!isNative)features.splice(1,0,'gfx-webgl');
// ccbuild may leave compiler workers alive after its build promise resolves.
// This is a one-shot CLI: finish only after the build and marker write complete.
buildEngine({
    engine:root,out,
    platform,mode:'BUILD',features,
    flags:{DEBUG:!release,NET_MODE:0,SERVER_MODE:false},moduleFormat:'system',compress:false,sourceMap:false,inlineEnum:true,
    nativeCodeBundleMode:'wasm',targets:'chrome 80',
}).then(()=>process.stdout.write('M6_GPU_ENGINE_READY\n',()=>process.exit(0)))
    .catch(error=>process.stderr.write(String(error.stack||error)+'\n',()=>process.exit(1)));
