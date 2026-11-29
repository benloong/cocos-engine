'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = '44c10b0a7c', predecessorFile = 'docs/acceptance/native-2d-20261129/native-builtin-bloom.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'builtin-shadow-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'builtin-shadow-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'builtin-bloom-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'builtin-post-draw-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'builtin-forward-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.oldEngineJS); assert.equal(engineJS, baseline.engineJS);
assert.equal(engineJS, hash(path.join(directory, 'builtin-geometry-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'builtin-forward-data/src/cocos-js/cc.js'), 'utf8');
const diagnosticFunctionAliases = [];
for (const match of engineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)) {
    const canonical = match[2] === 'ccDebug' ? 'debug' : 'log';
    const previous = [...previousEngineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)].find(value => value[2] === match[2]);
    assert.ok(previous); assert.equal(match[0].replace(match[1], canonical), previous[0].replace(previous[1], canonical));
    diagnosticFunctionAliases.push({ actual: match[1], canonical, start: match.index, sha256: crypto.createHash('sha256').update(match[0]).digest('hex') });
}
assert.equal(diagnosticFunctionAliases.length, 2);
const recordAliases = new WeakMap();
const functionName = (script, fn, aliases) => {
    const name = fn.functionName ?? fn.name;
    const alias = script.url === 'src/cocos-js/cc.js' && fn.ranges && aliases.find(value => value.start === fn.ranges[0].startOffset && value.actual === name);
    return alias ? alias.canonical : name;
};
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: functionName(script, fn, recordAliases.get(record) || diagnosticFunctionAliases), count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const record of value.records || []) recordAliases.set(record, bundle === oldEngineJS ? baseline.predecessorDiagnosticFunctionAliases : diagnosticFunctionAliases);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}


const direct = {}, calibration = {}, directNames = ['ON', 'loader', 'override', 'sdk', 'unknown', 'before', 'OFF', 'components-only', 'gpu-release-ON', 'gpu-release-OFF'];
const gpuDirectory = path.join(directory, 'builtin-shadow-data'), gpuEngine = path.join(gpuDirectory, 'src/cocos-js/cc.js'), gpuProject = path.join(gpuDirectory, 'src/chunks/bundle.js');
assert.equal(hash(gpuEngine), engineJS);
const bloomNames = ['setup', '_addPass', '_addKawaseDualFilterBloomPasses', '_addMipmapFilterBloomPasses'];
const profiles = ['forward', 'fxaa', 'fsr', 'combined-hdr', 'kawase', 'mipmap', 'kawase-hdr', 'mipmap-hdr', 'kawase-combined', 'mipmap-combined'];
for (const name of directNames) {
    const release = name.startsWith('gpu-release-'), off = ['OFF', 'components-only', 'gpu-release-OFF'].includes(name), before = name === 'before';
    const binary = before ? previousPlayer : release ? hash(player(name.slice('gpu-release-'.length), true)) : players[off ? name : 'ON'];
    const value = direct[name] = checked(name, binary), profile = name === 'override' ? 'shadow-override' : ['loader', 'sdk', 'unknown'].includes(name) ? name : 'normal';
    assert.equal(value.fixture, hash(path.join(__dirname, 'builtin-shadow-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-builtin-shadow.cjs')));
    assert.equal(value.diagnosticOnly, true); assert.equal(value.performanceComparable, false);
    assert.equal(value.observedEngineJS, profile === 'sdk' ? crypto.createHash('sha256').update(engineSource + '\n// native geometry view SDK calibration\n').digest('hex') : engineJS);
    const projectSource = fs.readFileSync(gpuProject, 'utf8');
    assert.equal(value.observedProjectJS, profile === 'unknown' ? crypto.createHash('sha256').update(projectSource.replace('// Setup camera configs', '// Setup camera configs changed module')).digest('hex') : hash(gpuProject));
    assert.equal(value.samples.length, off || before ? 1 : 2);
    const known = !['sdk', 'unknown'].includes(profile), native = !off && known;
    for (const sample of value.samples) {
        assert.equal(sample.mode, off ? 'OFF' : before ? 'BEFORE' : 'ON'); assert.equal(sample.profile, profile); assert.equal(sample.observations.length, 200); assert.equal(sample.parityCases, 58);
        assert.equal(new Set(sample.observations).size, 200); assert.equal(sample.sourceProbeCalls, 0); assert.equal(sample.loaderCalls, 0);
        assert.equal(sample.bloomOverridePreserved, false); assert.equal(sample.shadowOverridePreserved, profile === 'shadow-override'); assert.equal(sample.shadowParityCases, 54);
        assert.deepEqual(sample.shadowSelection, Object.fromEntries(['_addCascadedShadowMapPass', '_buildReflectionProbePass'].map(key => [key, native && !before && !(profile === 'shadow-override' && key === '_addCascadedShadowMapPass')]))); assert.equal(sample.usesRawNativeModel, true); assert.equal(sample.addsRendererComponents, false);
        assert.deepEqual(sample.bloomSelection, Object.fromEntries(bloomNames.map(key => [key, native])));
        assert.deepEqual(sample.selection, Object.fromEntries(['_toneMappingPass', '_fxaaPass', '_fsrPass'].map(key => [key, native])));
        assert.deepEqual(sample.viewSelection, Object.fromEntries(['Plane.n', 'Plane.d', 'Plane._arraybuffer', 'Frustum.planes', 'Capsule.radius', 'Capsule.axis'].map(key => [key, native])));
        assert.equal(sample.assets.BloomKawase.effect, 'pipeline/post-process/bloom-kawase-dual'); assert.equal(sample.assets.BloomMipmap.effect, 'pipeline/post-process/bloom-mipmap-blur');
        assert.deepEqual(sample.assets.BloomKawase.programs, ['prefilter-fs', 'downsample-fs', 'upsample-fs', 'combine-fs'].map(name => 'pipeline/post-process/bloom-kawase-dual|bloom-vs|' + name));
        assert.deepEqual(sample.assets.BloomMipmap.programs, ['base-vs:vert|prefilter-fs:frag', 'downsample-vs:vert|downsample-fs:frag', 'upsample-vs:vert|upsample-fs:frag', 'base-vs:vert|combine-fs:frag'].map(name => 'pipeline/post-process/bloom-mipmap-blur|' + name));
        assert.deepEqual(Object.keys(sample.profiles), profiles);
        for (const kind of ['kawase', 'mipmap']) assert.notDeepEqual(sample.profiles[kind].first.bytes, sample.profiles.forward.first.bytes, kind + ': actual pixel contribution');
        for (const kind of ['kawase-hdr', 'mipmap-hdr']) assert.ok(sample.profiles[kind].first.count > sample.profiles.forward.first.count, kind + ': actual glow footprint');
        for (const [kind, image] of Object.entries(sample.profiles)) {
            const bloom = kind.startsWith('kawase') || kind.startsWith('mipmap'), mipmap = kind.startsWith('mipmap');
            const fxaa = kind === 'fxaa' || kind === 'combined-hdr' || kind.endsWith('-combined'), fsr = kind === 'fsr' || kind === 'combined-hdr' || kind.endsWith('-combined'), hdr = kind === 'combined-hdr' || kind.endsWith('-hdr') || kind.endsWith('-combined');
            assert.equal(image.fxaa, fxaa); assert.equal(image.fsr, fsr); assert.equal(image.hdr, hdr); assert.equal(image.lightCount, 2); assert.equal(image.bloomKind, bloom ? (mipmap ? 1 : 0) : undefined);
            const bloomPasses = bloom ? mipmap ? ['cc-bloom-mipmap-prefilter', 'cc-bloom-mipmap-downsample', 'cc-bloom-mipmap-downsample', 'cc-bloom-mipmap-upsample', 'cc-bloom-mipmap-combine'] : ['cc-bloom-prefilter', 'cc-bloom-downsample', 'cc-bloom-downsample', 'cc-bloom-upsample', 'cc-bloom-upsample', 'cc-bloom-combine'] : [];
            assert.deepEqual(image.passes, ['default', ...bloomPasses, ...(hdr || bloom ? ['cc-tone-mapping'] : []), ...(fxaa ? ['cc-fxaa'] : []), ...(fsr ? ['cc-fsr-easu', 'cc-fsr-rcas'] : [])]);
            assert.ok(image.first.count > 0 && image.first.count < 4096); assert.equal(image.black, 0); assert.equal(image.restored, image.first.count); assert.equal(image.first.bytes.length, 64 * 64 * 4); assert.equal(image.first.corner[3], 255);
            const bytes = image.first.bytes; let count = 0; for (let i = 0; i < bytes.length; i += 4) if (Math.max(bytes[i], bytes[i + 1], bytes[i + 2]) > 100) ++count; assert.equal(count, image.first.count);
        }
        const lighting = sample.lighting, point = lighting.point, csm = lighting.csm, reflection = lighting.reflection;
        const energy = image => { assert.equal(image.bytes.length, 64*64*4); for (const value of image.bytes) assert.ok(Number.isInteger(value) && value>=0 && value<=255); return image.bytes.reduce((sum,value,index)=>sum+(index%4===3?0:value),0); };
        assert.equal(point.effect,'builtin-standard'); assert.equal(point.programs.length,6); assert.ok(point.programs.some(name=>name.endsWith('reflect-map-fs'))); assert.equal(energy(point.dark),point.darkEnergy); assert.equal(energy(point.lit),point.litEnergy); assert.equal(point.darkEnergy,0); assert.ok(point.litEnergy>1000); assert.equal(point.removed,point.dark.count); assert.equal(point.restored,point.lit.count);
        energy(csm.off); energy(csm.on); assert.equal(csm.csmSupported,true); assert.equal(csm.levels,4); assert.deepEqual(csm.passes,['default','default']);
        assert.equal(csm.difference,csm.on.bytes.filter((value,index)=>value!==csm.off.bytes[index]).length); assert.ok(csm.difference>0);
        assert.equal(reflection.nativeProbe,true); assert.equal(reflection.cameraScene,true); assert.equal(reflection.width,64); assert.equal(reflection.height,64);
        assert.equal(energy(reflection.lit),reflection.lit.sum); assert.equal(energy(reflection.black),reflection.black.sum);
        assert.equal(reflection.reflectionColorObserved,reflection.lit.bytes.some((value,index)=>value!==reflection.black.bytes[index])); assert.equal(reflection.reflectionColorObserved,!before);
        const legacy = off || before || profile==='unknown'; assert.equal(reflection.legacyAdapter,legacy); assert.equal(reflection.managerAbsent,!legacy); assert.equal(reflection.registryRendered,!legacy);
        assert.deepEqual(reflection.registryPasses,legacy?['default','default']:['default','default','default']); assert.deepEqual(reflection.passes,['default','default','default']);
        assert.equal(reflection.projectionChecks.length,6); assert.deepEqual(reflection.projectionChecks.map(value=>value.type),[0,0,0,1,1,1]);
        for(const test of reflection.projectionChecks) { assert.equal(test.clipMin,-1); const fixed=Math.abs(test.nearNdc-test.clipMin)<0.0001&&Math.abs(test.farNdc-1)<0.0001&&test.inverseError<0.0001&&test.combinedError<0.0001&&test.combinedInverseError<0.001; assert.equal(test.fixed,fixed); assert.equal(fixed,!before); }
    }
    assert.equal(value.records.length, release ? 0 : value.samples.length * 200);
    for (const [index, record] of value.records.entries()) assert.equal(record.operation, value.samples[0].observations[index % 200]);
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    if (['ON', 'loader'].includes(name)) for (const record of value.records) {
        if (record.operation !== 'bloom-parity-2') assert.deepEqual(scripts(record), [], name + ':' + record.operation);
        else assert.deepEqual(scripts(record), [{ url: 'src/cocos-js/cc.js', functions: [{ name: 'formatString', count: 1 }, { name: '', count: 1 }, { name: 'formatStr', count: 1 }] }]);
    }
    calibration[name] = Object.fromEntries(value.records.map(record => [record.operation, scripts(record)]));
}
for (const name of directNames) for (const sample of direct[name].samples) assert.deepEqual(sample.profiles, direct.before.samples[0].profiles, name + ': full GPU pixel bytes agree with previous player');
for (const name of directNames) for (const sample of direct[name].samples) {
    assert.deepEqual(sample.lighting.point,direct.before.samples[0].lighting.point,name+': point pixel bytes'); assert.deepEqual(sample.lighting.csm,direct.before.samples[0].lighting.csm,name+': CSM pixel bytes');
    if(name!=='before') for(const field of ['lit','black','projectionChecks']) assert.deepEqual(sample.lighting.reflection[field],direct.ON.samples[0].lighting.reflection[field],name+': corrected mirror '+field);
}
for (const name of ['sdk', 'unknown', 'before', 'OFF', 'components-only']) for (const kind of ['csm-caster','reflection-lit']) assert.ok(calibration[name][kind].some(script => script.url === 'src/chunks/bundle.js'), name + ': shadow/reflection script calibration');
assert.ok(calibration.override['csm-caster'].some(script => script.url === 'src/chunks/bundle.js' && script.functions.some(fn => fn.name === '_addCascadedShadowMapPass')));
const inherited = {}, reducedExecution = {};
function compare(name, value, previous) {
    for (const record of previous.records || []) recordAliases.set(record, previous.engineJS === oldEngineJS ? baseline.predecessorDiagnosticFunctionAliases : baseline.diagnosticFunctionAliases);
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(compact(value).samples, previous.samples, name);
    }
    if (previous.records) {
        assert.equal(value.records.length, previous.records.length, name);
        const counts = record => { const map = new Map(); for (const script of scripts(record)) for (const fn of script.functions) { const key = script.url + ':' + fn.name; map.set(key, (map.get(key) || 0) + fn.count); } return map; };
        for (const [index, record] of value.records.entries()) {
            const prior = previous.records[index]; assert.equal(record.operation, prior.operation, name); const before = counts(prior);
            for (const [key, count] of counts(record)) assert.ok(before.has(key) && count <= before.get(key), name + ':' + record.operation + ':' + key + ':' + count);
            if (JSON.stringify(scripts(record)) !== JSON.stringify(scripts(prior))) (reducedExecution[name] ||= []).push({ operation: record.operation, before: scripts(prior), after: scripts(record) });
        }
    }
}

for (const [name, prior] of Object.entries(baseline.inherited)) {
    const portable = ['parent-OFF', 'parent-components-only'].includes(name), value = inherited[name] = checked(name,
        name === 'parent-before' ? baseline.inherited['parent-before'].player : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, ['parent-before', 'parent-old'].includes(name) ? baseline.inherited['parent-ON'] : prior);
}
for (const name of ['ON', 'loader']) { const value = inherited['bloom-' + name] = checked('bloom-' + name); compare('bloom-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 152);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
for (const name of ['ON', 'getter']) for (const record of inherited['build-' + name].records) assert.deepEqual(scripts(record), [], 'actual build and all prior control scopes:' + name + ':' + record.operation);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], baseline.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'builtin-post-draw-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=2'], regressions: ['BUILTIN_SHADOW_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'builtin-shadow-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}

const regressionLog = fs.readFileSync(path.join(directory, 'builtin-shadow-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
logs.fixtureBeforeFix = hash(path.join(directory, 'builtin-shadow-fixture-off-failed.log'));
const regressionNames = [...regressionLog.matchAll(/^BUILTIN_SHADOW_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]);
assert.deepEqual(regressionNames.sort(), [...Object.keys(inherited), ...Object.keys(direct), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());

const cpp = ['native/cocos/bindings/manual/NativeNodeRuntime.cpp', 'native/cocos/scene/Camera.cpp'];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/).filter(Boolean).sort(), cpp.slice().sort());
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json', 'editor').split(/\r?\n/).filter(Boolean), []);
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
for (const file of cpp) assert.doesNotMatch(additions(file), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString\(|compileScript|setBorrowedNode|isManagedComponent/);
assert.equal(git('diff', '--name-only', parent, '--', 'native/CMakeLists.txt'), '');
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), ...cpp, 'native/CMakeLists.txt'])];
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (![...cpp, 'native/CMakeLists.txt'].includes(file)) assert.equal(hash(file), expected, file);
const stack = read('stack'); assert.equal(stack.source, hash(cpp[0])); assert.equal(stack.runner, hash(path.join(__dirname, 'run-native-dispatch-stack.cjs')));
assert.ok(stack.frames.current.bytes <= stack.frames.baseline.bytes + 256);
for (const key of ['camera', 'render', 'forward', 'lighting', 'geometry', 'postDraw', 'nativeGeometryViews', 'bloom', 'shadowReflection', 'reflectionMath']) assert.ok(stack.frames[key].bytes < 16384, key);
for (const key of ['before', 'baseline']) assert.equal(stack.compilation[key].source, crypto.createHash('sha256').update(execFileSync('git', ['show', stack.compilation[key].commit + ':' + cpp[0]])).digest('hex'));
const gpuSource = fs.readFileSync(gpuProject, 'utf8'), moduleStart = gpuSource.indexOf('System.register("chunks:///_virtual/builtin-pipeline.js"'), moduleEnd = gpuSource.indexOf('\nSystem.register(', moduleStart + 1);
assert.ok(moduleStart >= 0); const moduleBytes = Buffer.from(gpuSource.slice(moduleStart, moduleEnd < 0 ? undefined : moduleEnd));
assert.equal(moduleBytes.length, 71991); assert.equal(crypto.createHash('sha256').update(moduleBytes).digest('hex'), '2911e32fd420a028b98c4b4bb816dad73d4cfffc016d19477b978d13270ba4f2');
const project = path.resolve('native/tests/2d-poc/build/lighting-gpu-project'), manifestFile = path.join(project, 'native-lighting-assets.json'), manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
assert.equal(hash(manifest.effect), manifest.effectSHA256); assert.equal(manifest.effectUUID, 'c8f66d17-351a-48da-a12c-0212d28575c4');
const exportLog = path.join(directory, 'lighting-project-export.log'), exportText = fs.readFileSync(exportLog, 'utf8'); assert.match(exportText, /Build completed successfully for windows/);
const inheritedBuildChecks = { rerun: false, source: predecessorFile, logs: baseline.inheritedBuildChecks.logs,
    reason: 'TS/JSB/Web sources and SDK/Web artifacts unchanged; prior TSC/Jest/SDK/HTML5 evidence inherited. New lighting resource project exported; all C++ configurations and runtime/format/stack gates rerun.' };
for (const [name, expected] of Object.entries(inheritedBuildChecks.logs)) assert.equal(hash(path.join(directory, 'builtin-geometry-' + name + '.log')), expected, name);
function compact(value) {
    const result = JSON.parse(JSON.stringify(value));
    for (const record of result.records || []) record.scripts = record.scripts.filter(script => script.url !== 'main.js');
    for (const sample of result.samples || []) for (const image of Object.values(sample.profiles || {})) {
        image.first.pixelSHA256 = crypto.createHash('sha256').update(Buffer.from(image.first.bytes)).digest('hex'); delete image.first.bytes;
    }
    const imageHash = object => { if (!object || typeof object !== 'object') return; if (Array.isArray(object.bytes)) { object.pixelSHA256 = crypto.createHash('sha256').update(Buffer.from(object.bytes)).digest('hex'); delete object.bytes; } for (const child of Object.values(object)) imageHash(child); };
    for (const sample of result.samples || []) imageHash(sample.lighting);
    return result;
}
const report = { date: '2026-11-29', phase: 84, parent, implementationCommit: 'b06a49fdd2', verifier: hash(__filename), platform: baseline.platform,
    realFXAAAndFSRGPUPathsAcceptedGate: true, actualForwardModelBeforePostGate: true, actualHDRCombinedPostChainGate: true,
    nativePointLightCullingAndQueueContextGate: true, actualPointLightShadingGate: true,
    nativeGeometryCacheAndScalarViewsGate: true, cacheAndUnderlyingBufferIdentityGate: true, scalarConversionAndRawExceptionOrderGate: true,
    copiedGetterAndMetadataFallbackGate: true, privateCanonicalLoaderCaptureGate: true, noUserSourceMetadataOrLoaderProbesGate: true, fieldMetadataCapturedInCPPBindingGate: true,
    cppNativeStyleGate: true, nativeDispatcherStackWithinBaselineGate: true, vmRestartGate: true, oldPlayerGate: true, offAndComponentsOnlyGate: true, ordinaryReleasePostRenderingGate: true,
    webUnchangedGate: true, jsbUnchangedGate: true, noNewPlayerTypesGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    allGeometryAPIsNativeGate: false, actualLocalLightShadingAndShadowGPUPathsAcceptedGate: true, cascadedShadowAndReflectionSubmissionNativeGate: true, obliqueProjectionAndDerivedCachesGate: true, nativeProbeRegistryWithoutScriptManagerGate: true, fullReflectionComponentAndManagerLifecycleGate: false,
    bloomSetupNativeGate: true, actualKawaseAndMipmapGPUPathsGate: true, postIncrementNumericConversionOrderGate: true, fullBuiltinSetupAcceptedGate: false, fullPipelineNativeGate: false, fullRootNativeStateGate: false, fullDirectorNativeStateGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, releasePlayers: Object.fromEntries(['ON', 'OFF'].map(name => [name, hash(player(name, true))])), previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile),
    predecessor: { file: predecessorFile, sha256: hash(predecessorFile) }, diagnosticFunctionAliases, predecessorDiagnosticFunctionAliases: baseline.predecessorDiagnosticFunctionAliases,
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    direct: Object.fromEntries(Object.entries(direct).map(([name, value]) => [name, compact(value)])), calibration,
    inherited: Object.fromEntries(Object.entries(inherited).map(([name, value]) => [name, compact(value)])), reducedExecution, cameras, rollback, stack, logs, inheritedBuildChecks,
    resourceExport: { rerun: true, project, manifestSHA256: hash(manifestFile), manifest, logSHA256: hash(exportLog), gpuDataSHA256: treeHash(gpuDirectory), inheritedDataSHA256: treeHash(path.join(directory, 'builtin-post-draw-data')), projectJS: hash(gpuProject), moduleBytes: moduleBytes.length, moduleSHA256: crypto.createHash('sha256').update(moduleBytes).digest('hex') },
    inheritedGeometryFallbackChecks: { rerun: false, source: predecessorFile, cases: ['copied', 'override', 'metadata'], reason: 'Prior geometry accessor/metadata negative proofs inherited; current override profile checks Bloom override. Geometry parity and real draw paths rerun.' },
    evidenceStorage: 'All assertions use full original run outputs and pixel bytes. This report omits only main.js coverage and replaces verified pixel byte arrays with SHA256; engine coverage, operations and image statistics are retained.',
    inheritedCoreChecks: { rerun: false, previous: baseline.inheritedCoreChecks, reason: 'No no-VM component/event/codec implementation changed; binding code and source gating exercised by rebuilt players.' },
    limitations: ['Normal and loader each restart twice with 200 scopes per VM. Only the deliberate Bloom assertion retains three diagnostic functions; all other scopes, including actual point/CSM/planar reflection GPU work, contain no engine script. Ordinary Release pixels/behavior measured without execution coverage',
        '54 shadow/reflection and inherited 58 Bloom parity cases, six nondegenerate projection cases per VM. Windows GL clipSpaceMinZ=-1 measured; other graphics backends not accepted. Old player fails projection/cache checks and reflected model color; a legacy getProbes adapter is used only for old/fallback reference paths',
        'Native probe registry is consumed when script manager is absent. Full reflection component/manager lifecycle, other internal state/hiding, whole-frame and default promotion remain incomplete. No renderer components or experimental components introduced',
        '165 configurations and ordinary Release ON/OFF/ON rerun. Unchanged TS/JSB/SDK/Web/TSC/Jest/HTML5 evidence inherited; lighting assets newly exported. No performance claim'],
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log('BUILTIN_SHADOW_ACCEPTED ' + output);
