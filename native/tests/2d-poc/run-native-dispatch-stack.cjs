'use strict';
// MSVC x64 regression for stack growth in the native runtime dispatcher.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const [directoryArg, buildArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && buildArg && outputArg);
const directory = path.resolve(directoryArg), build = path.resolve(buildArg), output = path.resolve(outputArg);
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
const source = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const ninja = fs.readFileSync(path.join(build, 'build.ninja'), 'utf8'), position = ninja.indexOf('NativeNodeRuntime.cpp.obj:'); assert.ok(position >= 0);
const header = ninja.slice(ninja.lastIndexOf('\nbuild ', position) + 7, position + 'NativeNodeRuntime.cpp.obj'.length);
const currentObject = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' ')); assert.ok(fs.existsSync(currentObject));
const block = ninja.slice(position, ninja.indexOf('\n\n', position));
const flags = ['FLAGS', 'DEFINES', 'INCLUDES'].map(key => new RegExp('^  ' + key + ' = (.*)$', 'm').exec(block)?.[1] || '').join('\n');
assert.match(flags, /CC_NATIVE_DIRECTOR=1/); assert.match(flags, /\/O2/); assert.match(flags, /\/DNDEBUG/);
const cache = fs.readFileSync(path.join(build, 'CMakeCache.txt'), 'utf8');
const compiler = /^CMAKE_CXX_COMPILER:FILEPATH=(.*)$/m.exec(cache)?.[1]; assert.ok(compiler);
const vcIndex = compiler.replaceAll('\\', '/').indexOf('/VC/Tools/MSVC/'); assert.ok(vcIndex >= 0);
const install = compiler.replaceAll('\\', '/').slice(0, vcIndex), vcvars = path.join(install, 'VC/Auxiliary/Build/vcvars64.bat');
const dumpbin = path.join(path.dirname(compiler), 'dumpbin.exe'); assert.ok(fs.existsSync(dumpbin));
const objects = {}, compilation = {};
for (const [name, commit] of [['before', 'f064a288c1'], ['baseline', '33141cda50'], ['cloneBefore', '43b094d8a0']]) {
    const text = execFileSync('git', ['show', commit + ':' + source], { encoding: 'utf8' });
    const cpp = path.join(directory, 'builtin-camera-stack-' + name + '.cpp'), obj = path.join(directory, 'builtin-camera-stack-' + name + '.obj'), rsp = path.join(directory, 'builtin-camera-stack-' + name + '.rsp');
    const response = flags + '\n/nologo /c /Fo"' + obj + '"\n"' + cpp + '"\n';
    const reusable = fs.existsSync(cpp) && fs.existsSync(rsp) && fs.existsSync(obj) && fs.readFileSync(cpp, 'utf8') === text && fs.readFileSync(rsp, 'utf8') === response
        && fs.statSync(obj).mtimeMs >= fs.statSync(cpp).mtimeMs && fs.statSync(obj).mtimeMs >= fs.statSync(rsp).mtimeMs;
    if (!reusable) {
        fs.writeFileSync(cpp, text); fs.writeFileSync(rsp, response);
        const log = execFileSync('cmd', ['/d', '/c', 'call "' + vcvars + '" >nul && cl @"' + rsp + '"'], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true, timeout: 180000 });
        fs.writeFileSync(path.join(directory, 'builtin-camera-stack-' + name + '-compile.log'), log);
    }
    objects[name] = obj; compilation[name] = { commit, source: hash(text), object: fileHash(obj), response: fileHash(rsp), compiledNow: !reusable };
}
objects.current = currentObject;
function allocation(file, name) {
    const symbols = execFileSync(dumpbin, ['/symbols', file], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const symbol = symbols.split(/\r?\n/).find(line => line.includes('| ?' + name + '@')); assert.ok(symbol, name);
    const section = parseInt(/SECT([0-9A-F]+)/.exec(symbol)[1], 16), bytes = fs.readFileSync(file);
    const big = bytes.readUInt16LE(0) === 0 && bytes.readUInt16LE(2) === 0xffff;
    assert.equal(bytes.readUInt16LE(big ? 6 : 0), 0x8664, 'x64 COFF');
    const offset = bytes.readUInt32LE((big ? 56 : 20) + (section - 1) * 40 + 20), code = bytes.subarray(offset, offset + 96);
    for (let i = 0; i < 70; ++i) if (code[i] === 0xb8 && code[i + 5] === 0xe8) return { bytes: code.readUInt32LE(i + 1), prologue: code.subarray(0, i + 13).toString('hex') };
    for (let i = 0; i < 70; ++i) {
        if (code[i] === 0x48 && code[i + 1] === 0x81 && code[i + 2] === 0xec) return { bytes: code.readUInt32LE(i + 3), prologue: code.subarray(0, i + 7).toString('hex') };
        if (code[i] === 0x48 && code[i + 1] === 0x83 && code[i + 2] === 0xec) return { bytes: code[i + 3], prologue: code.subarray(0, i + 4).toString('hex') };
    }
    throw Error('Unrecognized MSVC stack probe prologue: ' + name);
}
const frames = Object.fromEntries(Object.entries(objects).map(([name, file]) => [name, allocation(file, 'run')]));
let prefabPlan;
let prefabCore;
let cloneProgram;
let cloneContext;
let cloneTopology;
const topologyPosition = ninja.indexOf('NodeCloneTopology.cpp.obj:');
if (topologyPosition >= 0) {
    const header = ninja.slice(ninja.lastIndexOf('\nbuild ', topologyPosition) + 7, topologyPosition + 'NodeCloneTopology.cpp.obj'.length);
    const object = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' '));
    frames.topologyImport = allocation(object, 'import');
    frames.componentTransaction = allocation(object, 'replaceComponents');
    const topologySymbols = execFileSync(dumpbin, ['/symbols', object], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (topologySymbols.includes('| ?walkTopology@')) {
        frames.topologyWalk = allocation(object, 'walkTopology');
        assert.ok(frames.topologyWalk.bytes < 16384, 'shared native topology traversal stack bounded');
    }
    assert.ok(frames.topologyImport.bytes < 16384 && frames.componentTransaction.bytes < 16384, 'native topology services stack bounded');
    const frozen = path.join(directory, 'NodeCloneTopology-current.obj'); fs.copyFileSync(object, frozen);
    cloneTopology = { source: fileHash('native/cocos/core/scene-graph/NodeCloneTopology.cpp'), object: fileHash(object), frozen };
}
const contextPosition = ninja.indexOf('NodeCloneContext.cpp.obj:');
if (contextPosition >= 0) {
    const header = ninja.slice(ninja.lastIndexOf('\nbuild ', contextPosition) + 7, contextPosition + 'NodeCloneContext.cpp.obj'.length);
    const object = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' '));
    frames.cloneGraph = allocation(object, 'cloneGraph');
    assert.ok(frames.cloneGraph.bytes < 16384, 'native source graph plan stack bounded');
    const frozen = path.join(directory, 'NodeCloneContext-current.obj'); fs.copyFileSync(object, frozen);
    cloneContext = { source: fileHash('native/cocos/core/scene-graph/NodeCloneContext.cpp'), object: fileHash(object), frozen };
}
const programPosition = ninja.indexOf('NodeCloneProgram.cpp.obj:');
if (programPosition >= 0) {
    const header = ninja.slice(ninja.lastIndexOf('\nbuild ', programPosition) + 7, programPosition + 'NodeCloneProgram.cpp.obj'.length);
    const object = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' '));
    frames.cloneProgramExecute = allocation(object, 'execute');
    assert.ok(frames.cloneProgramExecute.bytes < 16384, 'shared native clone program stack bounded');
    const frozen = path.join(directory, 'NodeCloneProgram-current.obj'); fs.copyFileSync(object, frozen);
    cloneProgram = { source: fileHash('native/cocos/core/scene-graph/NodeCloneProgram.cpp'), object: fileHash(object), frozen };
}
const corePosition = ninja.indexOf('Prefab.cpp.obj:');
if (corePosition >= 0) {
    const header = ninja.slice(ninja.lastIndexOf('\nbuild ', corePosition) + 7, corePosition + 'Prefab.cpp.obj'.length);
    const object = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' '));
    const symbols = execFileSync(dumpbin, ['/symbols', object], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (symbols.includes('| ?executeCache@')) {
        frames.prefabCoreExecute = allocation(object, 'executeCache');
        assert.ok(frames.prefabCoreExecute.bytes < 16384, 'native cache scheduler stack bounded');
        const frozen = path.join(directory, 'Prefab-current.obj'); fs.copyFileSync(object, frozen);
        prefabCore = { source: fileHash('native/cocos/core/assets/Prefab.cpp'), object: fileHash(object), frozen };
    }
}
const planPosition = ninja.indexOf('NativePrefabPlan.cpp.obj:');
if (planPosition >= 0) {
    const header = ninja.slice(ninja.lastIndexOf('\nbuild ', planPosition) + 7, planPosition + 'NativePrefabPlan.cpp.obj'.length);
    const object = path.resolve(build, header.replaceAll('$:', ':').replaceAll('$ ', ' '));
    for (const [name, symbol] of [['prefabCapture', 'object'], ['prefabExecute', 'execute'], ['prefabCompile', 'compileNativePrefabPlan']]) {
        frames[name] = allocation(object, symbol);
        assert.ok(frames[name].bytes < 16384, name + ' stack bounded independently');
    }
    const symbols = execFileSync(dumpbin, ['/symbols', object], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const inlinedInto = {};
    for (const [name, symbol, owner] of [['prefabExecuteBody', 'executeBody', 'prefabExecute'], ['prefabExpression', 'expression', 'prefabCapture']]) {
        if (symbols.includes('| ?' + symbol + '@')) {
            frames[name] = allocation(object, symbol);
            assert.ok(frames[name].bytes < 16384, name + ' stack bounded independently');
        } else inlinedInto[name] = owner;
    }
    const frozen = path.join(directory, 'NativePrefabPlan-current.obj'); fs.copyFileSync(object, frozen);
    prefabPlan = { source: fileHash('native/cocos/bindings/manual/NativePrefabPlan.cpp'), object: fileHash(object), frozen, inlinedInto };
}
frames.body = allocation(currentObject, 'runBody');
frames.bodyBefore = allocation(objects.cloneBefore, 'runBody');
assert.ok(frames.body.bytes <= frames.bodyBefore.bytes + 256 && frames.body.bytes < 32768,
    'dispatcher body stayed within its pre-clone stack allocation');
if (fs.readFileSync(source, 'utf8').includes('bool scriptComponentConstruct(')) {
    frames.scriptConstructor = allocation(currentObject, 'scriptComponentConstruct');
    assert.ok(frames.scriptConstructor.bytes < 16384, 'script constructor stack bounded independently');
}
if (fs.readFileSync(source, 'utf8').includes('bool nodeAddComponent(')) {
    frames.nodeAddition = allocation(currentObject, 'nodeAddComponent');
    frames.nodeAdditionError = allocation(currentObject, 'nodeAdditionError');
    assert.ok(frames.nodeAddition.bytes < 16384 && frames.nodeAdditionError.bytes < 16384,
        'component addition handlers bounded independently');
}
frames.camera = allocation(currentObject, 'builtinCameraCall');
for (const [name, symbol] of [['cloneConstruct', 'cloneConstruct'], ['cloneDefaultValue', 'cloneDefaultValue'], ['cloneMathEquals', 'cloneMathEquals']]) {
    if (!fs.readFileSync(source, 'utf8').includes('bool ' + symbol + '(')) continue;
    frames[name] = allocation(currentObject, symbol);
    assert.ok(frames[name].bytes < 16384, name + ' stack bounded independently');
}
for (const [name, symbol] of [['canvasView', 'canvasViewCall'], ['rendererCleanup', 'rendererShellCleanup'], ['componentPublic', 'componentPublicCall'], ['prefab', 'prefabCall']]) {
    if (!fs.readFileSync(source, 'utf8').includes('bool ' + symbol + '(')) continue;
    frames[name] = allocation(currentObject, symbol);
    assert.ok(frames[name].bytes < 16384, name + ' handler stack bounded independently');
}
if (fs.readFileSync(source, 'utf8').includes('bool builtinRenderCall(')) {
    frames.render = allocation(currentObject, 'builtinRenderCall');
    assert.ok(frames.render.bytes < 16384, 'render handler stack bounded independently');
}
for (const [name, symbol] of [['forward', 'builtinForwardCall'], ['lighting', 'builtinLightingCall'], ['geometry', 'geometryCall'], ['postDraw', 'builtinPostDrawCall'], ['nativeGeometryViews', 'nativeGeometryViewCall'], ['bloom', 'builtinBloomCall'], ['shadowReflection', 'builtinShadowReflectionCall'], ['reflectionMath', 'reflectionMathCall'], ['rootOwner', 'directorRootCall'], ['poolOperations', 'poolOperationCall'], ['rootInitialization', 'rootInitializationCall'], ['poolShrink', 'poolShrinkCall'], ['poolDestroy', 'poolDestroyCall'], ['releaseWarning', 'nativeReleaseWarning'], ['frameMaintenance', 'frameMaintenanceCall'], ['poolConstructor', 'poolConstructorCall'], ['coordinates', 'coordinateCall'], ['cameraShell', 'cameraShellCall'], ['rendererRestoration', 'rendererRestoreCall'], ['vec2Constructor', 'vec2ConstructorCall'], ['spritePublic', 'spritePublicCall'], ['labelPublic', 'labelPublicCall'], ['graphicsPublic', 'graphicsPublicCall'], ['spriteAtlas', 'spriteAtlasCall']]) {
    if (!fs.readFileSync(source, 'utf8').includes('bool ' + symbol + '(')) continue;
    frames[name] = allocation(currentObject, symbol);
    assert.ok(frames[name].bytes < 16384, name + ' handler stack bounded independently');
}
assert.ok(frames.before.bytes > frames.baseline.bytes * 2, 'original failing growth reproduced');
for (const symbol of ['diagnosticCall', 'diagnosticFormat', 'diagnosticIDCall', 'diagnosticAssertFailure']) {
    if (!fs.readFileSync(source, 'utf8').includes('bool ' + symbol + '(')) continue;
    frames[symbol] = allocation(currentObject, symbol);
    assert.ok(frames[symbol].bytes < 16384, symbol + ' handler stack bounded independently');
}
for (const [name, symbol] of [['vec3Value', 'vec3ValueCall'], ['vec3Static', 'vec3StaticCall'], ['vec3Interpolation', 'vec3InterpolationCall']]) {
    if (!fs.readFileSync(source, 'utf8').includes('bool ' + symbol + '(')) continue;
    frames[name] = allocation(currentObject, symbol);
    assert.ok(frames[name].bytes < 16384, name + ' handler stack bounded independently');
}
console.log('NATIVE_DISPATCH_STACK_SIZES', JSON.stringify(Object.fromEntries(Object.entries(frames).map(([name, frame]) => [name, frame.bytes]))));
assert.ok(frames.current.bytes <= frames.baseline.bytes + 256, 'dispatcher stayed within baseline ABI bookkeeping');
assert.ok(frames.camera.bytes < 16384, 'camera handler stack bounded independently');
const report = { platform: 'Windows MSVC x64 / Release', compiler, flags: hash(flags), runner: fileHash(__filename), source: fileHash(source), currentObject: fileHash(currentObject), frames, compilation, prefabPlan, prefabCore, cloneProgram, cloneContext, cloneTopology,
    limitations: 'COFF prologue allocations exclude caller/register frames; actual Camera/Canvas and full player regressions remain required. No linker stack increase or runtime depth cap.' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('NATIVE_DISPATCH_STACK_OK ' + JSON.stringify(Object.fromEntries(Object.entries(frames).map(([name, frame]) => [name, frame.bytes]))));
