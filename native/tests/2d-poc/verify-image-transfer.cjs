'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'ee840724c6', predecessorFile = 'docs/acceptance/native-2d-20261128/native-asset-runtime.json';
const predecessor = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'image-transfer-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'image-transfer-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const engineJS = hash(path.join(directory, 'image-transfer-data/src/cocos-js/cc.js')), oldEngineJS = hash(path.join(directory, 'asset-runtime-data/src/cocos-js/cc.js'));
const previousPlayer = hash(path.join(directory, 'asset-runtime-signed-ON/native-2d-m6-gpu.exe'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, predecessor.players.ON); assert.equal(oldEngineJS, predecessor.engineJS); assert.notEqual(engineJS, oldEngineJS); assert.equal(probe, predecessor.probe);
function checked(name, fixture, binary = players.ON, bundle = engineJS, runner = fixture) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    assert.equal(value.fixture, hash('native/tests/2d-poc/' + fixture + '-fixture.js'), name);
    if (value.probe) assert.equal(value.probe, probe, name);
    if (value.runner) assert.equal(value.runner, hash('native/tests/2d-poc/run-' + runner + '.cjs'), name);
    return value;
}
const source = fs.readFileSync(path.join(directory, 'image-transfer-data/src/cocos-js/cc.js'), 'utf8');
const engineFunctions = record => record.scripts.filter(script => script.url === 'src/cocos-js/cc.js').flatMap(script => script.functions);
const bodies = record => engineFunctions(record).map(fn => ({ name: fn.functionName, body: source.slice(fn.ranges[0].startOffset, fn.ranges[0].endOffset).replace(/\s/g, ''), count: fn.ranges[0].count }));
const allEngineFunctions = record => record.scripts.filter(script => script.url !== 'main.js').flatMap(script => script.functions.map(fn => ({ url: script.url, name: fn.functionName, count: fn.ranges[0].count })));
const direct = {}, residualCalibration = {}, residualInitialization = {};
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter'].includes(name), portable = ['OFF', 'components-only'].includes(name), override = name === 'getter';
    const value = checked(name, 'image-transfer', name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS); direct[name] = value;
    assert.equal(value.getterOverride, override); assert.equal(value.samples.length, native || name === 'old' ? 2 : 1);
    assert.equal(value.observedEngineJS, name === 'old' ? oldEngineJS : engineJS);
    for (const sample of value.samples) {
        assert.equal(sample.collected, name !== 'before'); assert.equal(sample.cases.legacyDestroyRetention, name === 'before'); assert.equal(sample.getterNotProbed, true);
        assert.equal(sample.observations.length, name === 'OFF' ? 45 : name === 'components-only' ? 108 : name === 'old' ? 224 : 269);
        assert.equal(sample.cases.liveAtShutdown, true);
        assert.equal(sample.cases.math, true); assert.equal(sample.cases.opacity, true);
        if (!portable) assert.equal(sample.cases.view, true);
        if (['ON', 'getter', 'before'].includes(name)) { assert.equal(sample.cases.materialRuntime, true); assert.equal(Object.keys(sample.cases.assetRuntime).length, 11); }
        if (!portable) { assert.equal(sample.cases.assetInitialization, true); assert.ok(sample.cases.assetNative.every(value => value === !portable)); }
        if (name !== 'OFF') assert.equal(sample.cases.api, true);
        if (name !== 'OFF') assert.equal(sample.cases.renderers, true);
        if (name !== 'OFF') assert.equal(sample.cases.sprite, true);
        if (!portable) { assert.equal(sample.cases.materials, true); assert.ok(sample.cases.materialNative.every(value => value === !portable)); }
        assert.ok(sample.cases.valueShapes.every(shape => shape === !portable));
        if (!portable) { assert.deepEqual(sample.cases.cameraDefaults, direct.ON.samples[0].cases.cameraDefaults); assert.deepEqual(sample.cases.richDefaults, direct.ON.samples[0].cases.richDefaults); }
    }
    if (value.samples.length === 2) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, value.samples.length * value.samples[0].observations.length);
}
const residualTypes = [];
const preservedApplyResidual = {};
for (const name of ['ON', 'getter']) {
    residualInitialization[name] = {};
    for (const record of direct[name].records) {
        if (residualTypes.some(type => record.operation === 'factory:' + type)) { assert.ok(allEngineFunctions(record).length > 0); residualInitialization[name][record.operation] = bodies(record); }
        else if (['materialApplyOverride', 'textureApplyOverride', 'assetNamedURL', 'assetDeferredFlush'].includes(record.operation)) { assert.ok(allEngineFunctions(record).length > 0); (preservedApplyResidual[name] ||= {})[record.operation] = bodies(record); }
        else assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
    }
}
for (const operation of ['imageResetMemory', 'imageMemoryData', 'imageNativeSetter', 'realImageSource', 'realTextureImage', 'textureDependencyCleanup', 'assetFileGet', 'realTextureDestroy']) {
    const record = direct.before.records.find(record => record.operation === operation);
    residualCalibration[operation] = bodies(record); assert.ok(residualCalibration[operation].length > 0, operation);
}
function sameCases(actual, expected) {
    assert.deepEqual(actual, expected);
}
const runtimeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('runtime-' + name, 'asset-runtime'); runtimeProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.direct.ON.samples[0].cases);
    for (const record of value.records) {
        if (['materialApplyOverride', 'textureApplyOverride'].includes(record.operation)) assert.deepEqual(bodies(record), predecessor.preservedApplyResidual.ON[record.operation]);
        else assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
    }
}
const initializationProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('init-' + name, 'asset-init'); initializationProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.initializationProfiles.ON.samples[0].cases);
    for (const record of value.records) {
        if (record.operation === 'materialApplyOverride') assert.deepEqual(bodies(record), predecessor.preservedApplyResidual.ON.materialApplyOverride);
        else assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
    }
}
const materialAPIProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('api-' + name, 'material-api'); materialAPIProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.materialAPIProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const slotProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('slots-' + name, 'material-slots'); slotProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.slotProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const spriteProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('sprite-' + name, 'sprite-init'); spriteProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.spriteProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const rendererProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('renderer-' + name, 'renderer-init'); rendererProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.rendererProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const colorProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('color-' + name, 'color-views'); colorProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.colorProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const valueProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('values-' + name, 'component-values'); valueProfiles[name] = value; residualInitialization[name] = {};
    for (const sample of value.samples) sameCases(sample.cases, predecessor.valueProfiles.ON.samples[0].cases);
    for (const record of value.records) {
        if (residualTypes.some(type => record.operation === 'factory:' + type)) {
            assert.ok(allEngineFunctions(record).length > 0); residualInitialization[name][record.operation] = bodies(record);
        } else assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
    }
}
const componentFieldProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('component-fields-' + name, 'component-fields'); componentFieldProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.componentFieldProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const constructorProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('component-constructors-' + name, 'component-constructors'); constructorProfiles[name] = value;
    for (const sample of value.samples) sameCases(sample.cases, predecessor.constructorProfiles.ON.samples[0].cases);
    for (const record of value.records) if (!residualTypes.some(type => record.operation === 'factory:' + type)) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}
const invokerProfiles = {}, eventifyProfiles = {};
for (const name of ['ON', 'getter']) {
    const invoker = checked('invoker-' + name, 'invoker'); invokerProfiles[name] = invoker;
    for (const sample of invoker.samples) { assert.deepEqual(sample.cases, predecessor.invokerProfiles.ON.samples[0].cases); assert.deepEqual(sample.storage, predecessor.invokerProfiles.ON.samples[0].storage); }
    for (const record of invoker.records) if (record.operation !== 'legacyConstruct') assert.equal(engineFunctions(record).length, 0);
    const eventify = checked('eventify-' + name, 'eventify'); eventifyProfiles[name] = eventify;
    for (const sample of eventify.samples) assert.deepEqual(sample.cases, predecessor.eventifyProfiles.ON.samples[0].cases);
    for (const record of eventify.records) assert.equal(engineFunctions(record).length, 0);
}
const windowProfiles = {}, policyProfiles = {}, coordination = {}, palProfiles = {}, facadeProfiles = {}, sourceMethodProfiles = {};
for (const name of ['window', 'window-getter']) { const value = checked(name, 'window-notify'); windowProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.windowProfiles.window.samples[0].cases); for (const record of value.records) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['policy', 'policy-getter']) { const value = checked(name, 'view-policy'); policyProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.policyProfiles.policy.samples[0].cases); for (const record of value.records) if (['realDesign', 'realAdapt'].includes(record.operation)) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['coordination', 'coordination-getter']) { const value = checked(name, 'view-adapt'); coordination[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.coordination.coordination.samples[0].cases); for (const record of value.records) if (['realDesign', 'realAdapt'].includes(record.operation)) assert.equal(engineFunctions(record).length, 0); }
for (const name of ['pal', 'pal-getter']) { const value = checked(name, 'screen-services'); palProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.palProfiles.pal.samples[0].cases); }
for (const name of ['facade', 'facade-getter']) { const value = checked(name, 'screen-facade'); facadeProfiles[name] = value; for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.facadeProfiles.facade.samples[0].cases); }
for (const name of ['normal', 'override', 'getter']) { const value = checked('methods-' + name, 'source-methods'); sourceMethodProfiles[name] = value; for (const record of value.records) assert.equal(engineFunctions(record).length, 0); for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.sourceMethodProfiles.normal.samples[0].cases); }
const sourceDispatch = checked('source-dispatch', 'source-dispatch'); for (const record of sourceDispatch.records) assert.equal(engineFunctions(record).length, 0);
const fixtureNames = ['callback-storage', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'input-forward', 'pointer-source', 'input-dispatch', 'input-api', 'input-invoke', 'input-callback', 'pointer-cache', 'pointer-callback', 'pointer-ingress', 'input-frame', 'pointer-input', 'touch-manager', 'touch-state', 'node-touch', 'node-touch-state', 'frame-maintenance'];
const fixtures = Object.fromEntries(fixtureNames.map(name => [name, name]));
Object.assign(fixtures, { 'storage-preinit': 'callback-storage', 'touch-source': 'pointer-source', 'mouse-role': 'source-role', 'touch-role': 'source-role',
    'event-target': 'event-target', 'target-touch': 'event-target', 'target-alias': 'event-target', 'native-frame-sample': 'native-frame-sample',
    'native-scheduler': 'native-scheduler', 'native-systems': 'native-systems', 'node-events': 'native-node-events', 'component-timers': 'native-component-timers', widgets: 'native-widget' });
const regressions = Object.fromEntries(Object.entries(fixtures).map(([name, fixture]) => [name, checked(name, fixture, players.ON, engineJS, ['native-frame-sample', 'native-scheduler', 'native-systems', 'native-node-events', 'native-component-timers', 'native-widget'].includes(fixture) ? 'frame-baseline' : fixture)]));
assert.equal(Object.keys(regressions).length, 35); assert.equal(regressions['storage-preinit'].preinitPush, true);
assert.deepEqual(regressions['node-events'].signalEntries, { empty: 0, subscribed: 5, removed: 0, once: 4, complete: 0 });
assert.deepEqual(regressions['node-events'].signalOrder, predecessor.regressions['node-events'].signalOrder);
for (const name of ['callback-storage', 'storage-preinit', 'callback-target', 'cache-methods', 'pointer-constructors', 'pointer-methods', 'source-setup', 'mouse-role', 'touch-role'])
    for (const record of regressions[name].records) assert.ok(record.scripts.every(script => script.url !== 'src/cocos-js/cc.js'), name + ':' + record.operation);
const execution = regressions['native-frame-sample']; assert.equal(execution.entries.max, 0);
for (const frame of execution.samples) for (const phase of ['end', 'gap']) {
    assert.equal(frame[phase].v8Entries, 0); assert.equal(frame[phase].promiseReactions, 0); assert.deepEqual(frame[phase].executedFunctions, []);
}
for (const count of regressions['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const scripts of regressions['pointer-ingress'].osRecords) assert.deepEqual(scripts, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    cameras[name] = checked('camera-' + name, 'component-destruction', players[name], engineJS, 'frame-baseline');
    const cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm'));
    assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
}
for (const value of Object.values(cameras)) {
    for (const sample of value.ui) for (const field of ['full', 'faded', 'sorting']) assert.deepEqual(sample[field], cameras.OFF.ui[0][field]);
    for (const field of ['renderers', 'composite', 'cameraCanvas']) for (const sample of value[field]) assert.deepEqual(sample, cameras.OFF[field][0]);
}
for (const sample of cameras.ON.ui) assert.deepEqual(sample.layoutSignals.counters, { empty: 0, once: 2, after: 0, invalid: 0 });
function treeHash(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']);
for (const launch of rollback.launches) {
    assert.equal(launch.vmRuns, launch.option === 'ON' ? 2 : 1);
    assert.deepEqual(launch.layoutSignals, launch.option === 'ON' ? { direct: true, counters: { empty: 0, once: 2, after: 0, invalid: 0 } } : { direct: false, counters: {} });
}
assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'image-transfer-data')));
for (const name of ['ON', 'OFF']) {
    assert.equal(rollback.players[name], hash(player(name, true)));
    const cache = fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8');
    assert.doesNotMatch(cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/);
    assert.match(cache, /^CMAKE_PROJECT_INCLUDE:FILEPATH=.*component-perf-player\.cmake$/m);
}
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=3'], engine: ['M6_GPU_ENGINE_READY'], tsc: ['TSC_OK'], jest: ['15 passed', '115 passed'], web: ['M6_GPU_ENGINE_READY'] })) {
    const file = path.join(directory, 'image-transfer-' + name + '.log'), content = fs.readFileSync(file, 'utf8');
    for (const marker of markers) assert.ok(content.includes(marker), name + ':' + marker);
    logs[name] = hash(file);
}

const pointerFacadeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('pointer-facade-' + name, 'pointer-facade'); pointerFacadeProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.pointerFacadeProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeProcessorProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-processor-' + name, 'node-processor'); nodeProcessorProfiles[name] = value;
    for (const sample of value.samples) { assert.deepEqual(sample.cases, predecessor.nodeProcessorProfiles.ON.samples[0].cases); assert.deepEqual(sample.raw, { symbol: true, large: true }); }
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeAPIProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-events-api-' + name, 'node-events-api'); nodeAPIProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeAPIProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeRuntimeProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-runtime-' + name, 'node-runtime'); nodeRuntimeProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeRuntimeProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.equal(engineFunctions(record).length, 0);
}

const nodeViewsProfiles = {}, remainingDependencies = {};
for (const name of ['ON', 'getter']) {
    const value = checked('node-views-' + name, 'node-views'); nodeViewsProfiles[name] = value; remainingDependencies[name] = {};
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.nodeViewsProfiles.ON.samples[0].cases);
    for (const record of value.records) {
        if (['uiDuplicate', 'sceneApplyOverride'].includes(record.operation)) {
            const functions = bodies(record); assert.deepEqual(functions, predecessor.remainingDependencies.ON[record.operation]);
            remainingDependencies[name][record.operation] = functions;
        } else assert.equal(engineFunctions(record).length, 0, name + ':' + record.operation);
    }
    assert.deepEqual(Object.keys(remainingDependencies[name]).sort(), ['sceneApplyOverride', 'uiDuplicate']);
    assert.equal(value.records.filter(record => record.operation === 'nativeFirstComponent').length, 2);
}

const uiWrapperProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('ui-transform-wrapper-' + name, 'ui-transform-wrapper'); uiWrapperProfiles[name] = value;
    for (const sample of value.samples) assert.deepEqual(sample.cases, predecessor.uiWrapperProfiles.ON.samples[0].cases);
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
}

const componentStateProfiles = {};
for (const name of ['ON', 'getter']) {
    const value = checked('component-state-' + name, 'component-state'); componentStateProfiles[name] = value;
    for (const sample of value.samples) {
        const { defaultCleanupSource, ...cases } = sample.cases, { defaultCleanupSource: previous, ...expected } = predecessor.componentStateProfiles.ON.samples[0].cases;
        assert.deepEqual(cases, expected); assert.ok(defaultCleanupSource.includes('[native code]'));
    }
    for (const record of value.records) assert.deepEqual(allEngineFunctions(record), [], name + ':' + record.operation);
    assert.equal(value.records.filter(record => record.operation === 'defaultFieldCleanup').length, 2);
}
const inheritedCoreChecks = { evidence: hash(predecessorFile), rerun: false, reason: 'No-VM core unchanged; image transfer/destruction requests move within existing binding services; numeric decrement extends an existing private operator', logs: {} };
for (const name of ['core', 'node-core']) { const file = path.join(directory, 'callback-storage-' + name + '.log'); assert.equal(hash(file), predecessor.inheritedCoreChecks.logs[name]); inheritedCoreChecks.logs[name] = hash(file); }
assert.equal(git('diff', '--name-only', parent, '--', 'native/cocos/core', 'native/CMakeLists.txt', 'exports', 'cc.config.json', 'pal', 'cocos/core/data/object.ts', 'cocos/core/data/class.ts', 'cocos/core/data/utils/attribute.ts', 'cocos/scene-graph/component.ts'), '');
const thinFiles = ["cocos/asset/assets/asset.jsb.ts","cocos/asset/assets/image-asset.jsb.ts","cocos/asset/assets/simple-texture.jsb.ts","cocos/asset/assets/texture-2d.jsb.ts","cocos/asset/assets/texture-base.jsb.ts","cocos/root.jsb.ts","cocos/scene-graph/node.jsb.ts"];
assert.deepEqual(git('diff', '--name-only', parent, '--', 'cocos', 'pal').split(/\r?\n/).filter(Boolean), thinFiles);
const normalize = text => text.replace(/\r\n/g, '\n').trimEnd();
for (const file of thinFiles) {
    let actual = normalize(fs.readFileSync(file, 'utf8')), prior = normalize(git('show', parent + ':' + file));
    if (file.endsWith('/asset.jsb.ts')) {
        const at = actual.lastIndexOf('\n\nif (jsb.Node._installNativeShell?.length === 5) {'); assert.ok(actual.slice(at).includes('assetServices:')); actual = actual.slice(0, at).trimEnd();
        actual = actual.replace('let nativeAssetView: any;\n', '').replace('nativeAssetView = jsb.Node._installNativeShell', 'jsb.Node._installNativeShell').replace(', nativeFile: true,', ',').replace('    },\n    ...nativeAssetView,\n', '    }\n');
    } else if (file.endsWith('/node.jsb.ts')) {
        const at = actual.lastIndexOf('\n\nif (nativeDestruction &&'); assert.ok(actual.slice(at).includes('objectDestruction:')); actual = actual.slice(0, at).trimEnd().replace('const legacyObjectDestroy = CCObject.prototype.destroy;\n\n', '');
    } else if (file.endsWith('/root.jsb.ts')) {
        const at = actual.lastIndexOf('\n\nif (jsb.Node._installNativeShell?.length === 5) {'); assert.ok(actual.slice(at).includes('rootAssetView:')); actual = actual.slice(0, at).trimEnd();
    } else {
        const at = actual.lastIndexOf('\n\nif (jsb.Node._installNativeShell?.length === 5) {'), old = prior.lastIndexOf('\n\nif (jsb.Node._installNativeShell?.length === 5) {'); assert.ok(at >= 0 && old >= 0 && actual.slice(at).includes('assetRuntime:')); actual = actual.slice(0, at).trimEnd(); prior = prior.slice(0, old).trimEnd();
        if (file.endsWith('/image-asset.jsb.ts')) actual = actual.replace("import { systemInfo } from 'pal/system-info';\n", '');
        if (file.endsWith('/simple-texture.jsb.ts')) actual = actual.replace("import Cache from '../asset-manager/cache';\nimport { fastRemoveAt } from '../../core/utils/array';\n", '');
    }
    assert.equal(actual, prior, file);
}
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', cpp = fs.readFileSync(cppFile, 'utf8');
const slotFixture = 'native/tests/2d-poc/material-slots-fixture.js';
assert.equal(normalize(fs.readFileSync(slotFixture, 'utf8')), normalize(git('show', parent + ':' + slotFixture)));
assert.doesNotMatch(cpp, /se::Class::create|unique_ptr|shared_ptr|evalString|compileScript/);
const additions = git('diff', '--unified=0', parent, '--', cppFile).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
assert.doesNotMatch(additions, /defineFunction\(|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js', web = fs.readFileSync(webFile, 'utf8');
assert.equal(hash(webFile), predecessor.webEngineJS); assert.ok(!web.includes('facade: !!(fields.length'));
const testFiles = ['image-transfer-fixture.js', 'run-image-transfer.cjs', 'verify-image-transfer.cjs', 'run-image-transfer-regressions.cjs', 'run-component-release-rollback.cjs', 'component-values-fixture.js', 'component-constructors-fixture.js', 'renderer-init-fixture.js', 'sprite-init-fixture.js', 'material-slots-fixture.js', 'material-api-fixture.js', 'run-material-api.cjs', 'asset-init-fixture.js', 'run-asset-init.cjs', 'asset-runtime-fixture.js', 'run-asset-runtime.cjs'];
const sourceFiles = [cppFile, 'native/cocos/bindings/manual/NativePointerMethods.cpp', 'native/cocos/bindings/manual/NativePointerMethods.h', 'native/.clang-format', probeFile, ...thinFiles, ...testFiles.map(file => 'native/tests/2d-poc/' + file)];
const report = { date: '2026-11-28', parent, platform: 'Windows MSVC x64 / V8 / Release / SUPPORT_JIT enabled',
    status: 'C++ image data/reset/sync, texture transfer, asset URL/reference views, default destruction requests and canonical deferred queue; named URL transform and generic field cleanup remain measured',
    uiRendererBaseInitializationGate: true, materialBindSyncReleaseGate: true, materialAliasOwnershipGate: true, materialInstanceParentOwnerGate: true,
    materialArrayProxyGate: true, materialPublicDefaultPathsGate: true, materialPassCacheUpdateGate: true, imageMemoryDataTransferGate: true, imageDefaultFormatAndFeatureGate: true, nativeImageHostIntegrationGate: false, miniGameImageSourcesGate: false, textureUploadBridgeGate: true, textureMipmapTransferGate: true, imageTextureDestroyBridgeGate: true, assetDefaultDestructionRequestGate: true, assetLegacyQueueRetentionFixedGate: true, assetNativeFileAccessorsGate: true, assetReferenceWrapperGate: true, assetRawCachedURLGate: true, assetNamedURLNativeGate: false, assetDestructionCommitNativeGate: false, fullAssetReleaseManagerGate: false, derived2DAssetConstructorsGate: true, textureCacheMethodsGate: true, textureCacheNotificationsGate: true, sceneAssetCacheGate: true, materialLazyPassCacheGate: true, materialLoadBridgeGate: true, materialInstanceNotificationGate: true, defaultRendererRebuildNoopGate: true, coldMaterialAssetConstructionGate: true, assetDefaultInitializationGate: true, materialDefaultInitializationGate: true, materialInstanceDefaultInitializationGate: true, customConstructorApplyNativeGate: false, allAssetConstructorsNativeGate: false, editorMaterialCopyGate: false, legacyMaterialWarningGate: false, fullMaterialPublicAPIsGate: false,
    spriteNativeConstructorGate: true, spriteWeakDedupGate: true, spriteFrameFieldGate: true, spriteFillCenterViewGate: true, spriteFillCenterReleaseGate: true,
    rendererEntityFactoryGate: true, entitySharedBufferGate: true, rendererColorAccessorsGate: true, labelGraphicsMaskInitializationGate: true,
    sortingEnabledRendererInitializationGate: false,
    nativeColorViewFactoryGate: true, nativeColorViewProxyGate: true, nativeColorViewDetachGate: true, spriteBackendFacadeGate: true, liveSpriteVMShutdownGate: true,
    cameraRichTextFirstWrapperGate: true, nativeColorChannelsGate: true, nativeColorSetCloneBitsGate: true, nativeRectCloneGate: true, colorRectStrictReceiverGate: true,
    allValueConstructorsNativeGate: false, allComponentSpecificInitializersNativeGate: false,
    genericUIComponentConstructorGate: true, backendFacadeNativeDispatchGate: true, opacityValueViewGate: true, canvasRenderRootFirstWrapperGate: true,
    nativeComponentDefaultFieldCleanupGate: true, nativeDefaultFieldCleanupGate: true, nativeComponentFieldRuleCacheGate: true, coldCleanupGeneratedScriptZeroGate: true,
    fieldCategoryAndClassAttributesGate: true, missingAttributeInheritanceGate: true, cachedGetterSetterOrderGate: true, sloppyReadonlyWritesGate: true, proxyEnumerationOrderGate: true,
    nativeComponentStateScopesEngineJSZeroGate: true, selectedScopesEngineJSZeroGate: true, rawErrorCacheTimingGate: true,
    allCCObjectFieldCleanupGate: false, nonJITFieldCleanupGate: false, fullComponentWrapperCleanupGate: false,
    allComponentBoundStateInstallersNativeGate: true, componentDestructionStageDispatchGate: true, nativeUITransformFirstWrapperGate: true,
    vmRestartGate: true, oldBundleGate: true, oldPlayerGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, noJSBAlgorithmAddedGate: true, webUnchangedGate: true, nativeCPPFormatGate: true,
    nativeDiagnosticOutputGate: false, sceneConstructorGate: false, nativeUIPropertiesMethodsGate: false, nativeUITransformPublicAPIGate: false,
    publicNodeEventAPIsGate: false, publicNodeAccessorsGate: false, nativeMathMethodsGate: false, remainingNodeProcessorMethodsGate: false,
    pointerDispatcherConstructorGate: false, nativeInputOwnershipGate: false, allInternalBindingsHiddenGate: false, callbackModuleBootstrapGate: false,
    selectedBaseConstructorsNativeGate: false, fullEventifyGate: false, nativeViewGate: false, widgetModuleInitListenerGate: false, nativeWindowIntegrationGate: false, settingsServiceGate: false,
    fullInputGate: false, fullW3Gate: false, wholeFrameGate: false, defaultDirectorEnabled: false,
    diagnosticOnly: true, performanceComparable: false, publicPlayerAPIDelta: [], bindingDelta: [],
    bootstrapProtocol: 'Existing length-5 metadata adds optional image/transfer service identities, early native-file accessors, assetServices, objectDestruction and rootAssetView; old binaries ignore new fields; no new binding entry',
    players, previousPlayer, engineJS, oldEngineJS, probe, webEngineJS: hash(webFile), sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])),
    direct, runtimeProfiles, initializationProfiles, materialAPIProfiles, slotProfiles, preservedApplyResidual, residualCalibration, residualInitialization, spriteProfiles, rendererProfiles, colorProfiles, valueProfiles, constructorProfiles, componentFieldProfiles, componentStateProfiles, uiWrapperProfiles, nodeViewsProfiles, remainingDependencies, nodeRuntimeProfiles, nodeAPIProfiles, nodeProcessorProfiles, pointerFacadeProfiles, invokerProfiles, eventifyProfiles, windowProfiles, policyProfiles, coordination, palProfiles, facadeProfiles, sourceMethodProfiles, sourceDispatch, regressions, cameras, rollback, logs, inheritedCoreChecks, inheritedStartupRisk: predecessor.inheritedStartupRisk,
    limitations: ['The 11 constructor packets and inherited RenderTexture/LabelAtlas paths are signed; ImageAsset source only signs dispatch to actual reset. Real memory image reset/sync and texture upload now run in C++; host image/canvas implementations, full destruction commits, SpriteFrame/Atlas and font views remain unsigned',
        'Windows/V8 native/getter profiles each verify 269 scopes in two VMs; constructor apply fallbacks, named URL conversion and generic deferred field cleanup retain measured engine scripts; material bindings/owners collect and live unloaded renderers remain through shutdown',
        'Prior Sprite/renderer/value/constructor profiles (116/89/77/30 scopes) now all execute without non-main scripts. This signs default first-wrapper paths, not all component APIs or cleanup',
        'Prior player retains the old destroyed-texture script queue after explicit native flush; current native/getter profiles collect both destroyed assets. Paused Director skips automatic deferred commits, so the fixture explicitly flushes',
        'Native state remains authoritative; raw compatibility arrays preserve holes, alias callback-slot ownership, foreign owners, actual Math/slice/assign calls, iterator closing and partial errors. Array proxy traps and public default material wrappers execute in C++; default cold Asset constructors now run in C++; legacy warning diagnostics and custom parent apply fallback remain unsigned',
        'Actual backend method.apply overrides, receiver evaluation order, raw exceptions, Object.create overrides and borrowed opacity accessors remain active',
        'OFF/component-only compare 45/108 scopes; previous bundle compares 224, previous player compares 269. Old bundle has no image-transfer metadata, so 45 dedicated scopes are omitted',
        'V8 native apply traps preserve strict primitive/null receivers and public signatures; private function/data roots retain class kernels, contain no instances and clear before VM cleanup',
        'Native color proxy callbacks capture per-view bindings locally; only weak tables, write names and class kernels are global roots. Typed-array alias behavior and cached method identity follow the previous shell',
        'USE_SORTING_2D is disabled in this signed bundle; enabled sorting continues actual getDefaultPriority dispatch and is not signed. Arbitrary Reflect.construct overrides retain actual behavior and can delegate to the original TS internal constructor',
        'Prior default field cleanup, ComponentState and UITransform profiles are rerun; Asset field cleanup and other CCObject paths and the non-JIT branch remain unsigned',
        'Native V8 intrinsics remain; no general zero-API-entry, CPU/allocation/GC or startup-performance claim. Existing quiet timer enable/disable zero API baseline is preserved',
        'Cold material-instance construction is measured without non-main scripts; asset loading and other asset-specific initializers remain unsigned. Existing parent/owner descriptors need no new exports; no C++ serialization runs',
        'UI diagnostic functions and observable Scene apply remain the two measured NodeViews dependencies',
        'Node signal entries remain subscribed 5/once 4; layout once remains 2; empty/removed/completed/invalid and sampled empty steady-state frame/gap remain zero',
        'No-VM core logs are inherited and not rerun; prior unexplained 0xC0000008 startup failure remains open',
        'No whole-frame/default promotion, startup reliability, performance or complete public API migration claim'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: fn.functionName, count: fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('NATIVE_IMAGE_TRANSFER_VERIFIED', output);
