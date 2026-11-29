'use strict';
// Compare current players/SDK with the accepted 177-configuration cohort.
// A checkpoint never signs off the full phase, other platforms or full-frame gates.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const [directoryArg, outputArg] = process.argv.slice(2);
assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), previousDirectory = path.dirname(directory);
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const hash = file => digest(fs.readFileSync(file));
function treeHash(folder) {
    return digest(JSON.stringify(fs.readdirSync(folder, { withFileTypes: true }).map(item => {
        const file = path.join(folder, item.name);
        return [item.name, item.isDirectory() ? treeHash(file) : hash(file)];
    }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
}
function resourceFiles(folder, relative = '') {
    return fs.readdirSync(folder, { withFileTypes: true }).flatMap(item => {
        const file = path.join(folder, item.name), name = relative + item.name;
        return item.isDirectory() ? resourceFiles(file, name + '/') : [[name, hash(file)]];
    }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const currentFile = name => path.join(directory, 'pool-runtime-' + name + '.json');
const previousFile = name => path.join(previousDirectory, 'root-owner-' + name + '.json');
const baselineFile = 'docs/acceptance/native-2d-20261129/native-root-owner.json';
const baseline = read(baselineFile), playersManifest = read(path.join(directory, 'players.json'));
const constructorCheckpointFile = 'docs/acceptance/native-2d-20261129/native-pool-constructor-checkpoint.json';
const constructorCheckpoint = read(constructorCheckpointFile);
const maintenancePath = path.join(previousDirectory, 'pool-constructor-maintenance-ON.json');
assert.equal(hash(maintenancePath), constructorCheckpoint.evidence['pool-constructor-maintenance-ON'].sha256);
const maintenanceCheckpoint = read(maintenancePath);
const resources = read(path.join(directory, 'resources.json'));
assert.equal(playersManifest.nativeSourceCommit, resources.nativeSourceCommit);
assert.equal(playersManifest.nativeSourceCommit, execFileSync('git', ['rev-parse', '75c5572e21'], { encoding: 'utf8' }).trim());
const players = {};
for (const [name, evidence] of Object.entries(playersManifest.players)) {
    const folder = path.join(directory, 'pool-runtime-' + name);
    assert.equal(hash(path.join(folder, 'native-2d-m6-gpu.exe')), evidence.executable, name);
    assert.equal(hash(path.join(folder, 'CMakeCache.txt')), evidence.cache, name);
    const cache = fs.readFileSync(path.join(folder, 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release\r?$/m);
    for (const [key, value] of [['CC_NATIVE_COMPONENT_API', evidence.component], ['CC_NATIVE_DIRECTOR', evidence.director]]) {
        assert.match(cache, new RegExp('^' + key + ':BOOL=' + value + '\\r?$', 'm'));
    }
    assert.equal(/^CMAKE_CXX_FLAGS(?:_RELEASE)?:STRING=.*RECORD_JSB_INVOKING/m.test(cache), evidence.diagnostic);
    players[name] = evidence.executable;
}
assert.equal(Object.keys(players).length, 5);
const packaging = {};
assert.equal(treeHash(path.join(previousDirectory, 'builtin-post-draw-data')), baseline.rollback.exportedDataSHA256);
for (const [name, expected] of Object.entries(resources.sdk)) {
    assert.equal(hash(path.join(directory, name, 'src/cocos-js/cc.js')), expected, name);
    const old = resourceFiles(path.join(previousDirectory, name)), current = resourceFiles(path.join(directory, name));
    assert.deepEqual(current.filter(([file]) => file !== 'src/cocos-js/cc.js'), old.filter(([file]) => file !== 'src/cocos-js/cc.js'), name + ':only SDK replaced');
    packaging[name] = { sha256: treeHash(path.join(directory, name)), previousSHA256: treeHash(path.join(previousDirectory, name)), files: current.length };
    if (name === 'builtin-forward-data') assert.deepEqual(current, old, name + ':preserved old SDK calibration');
    if (['builtin-shadow-data', 'builtin-post-draw-data'].includes(name)) assert.equal(treeHash(path.join(directory, 'historical', name)), packaging[name].previousSHA256, name + ':historical pairing');
}
const sdk = fs.readFileSync(path.join(directory, 'builtin-shadow-data/src/cocos-js/cc.js'), 'utf8');
const oldSDK = fs.readFileSync(path.join(previousDirectory, 'builtin-shadow-data/src/cocos-js/cc.js'), 'utf8');
assert.equal(digest(Buffer.from(oldSDK)), baseline.inherited.ON.engineJS);
const lazySource = oldSDK.slice(469559, 469733);
const lazySHA256 = '91832d69c56c7e87c367525877adea374b096b121d40344607dfca649c6e17b2';
assert.equal(digest(Buffer.from(lazySource)), lazySHA256);
assert.equal(sdk.split(lazySource).length, 2, 'identify unchanged cache source without fixed new SDK offsets');
const lazyOffsets = { current: sdk.indexOf(lazySource), previous: 469559 };
const managerDeclaration = 'const scalableContainerManager = new ScalableContainerManager();';
const stageMaintenanceSDK = source => {
    assert.equal(source.split(managerDeclaration).length, 2);
    return source.replace(managerDeclaration, managerDeclaration + '\nglobalThis.__frameMaintenanceTestManager = scalableContainerManager;');
};
const maintenanceSDK = { current: stageMaintenanceSDK(sdk), previous: stageMaintenanceSDK(oldSDK) };
function testSDK(source, name, value) {
    if (name === 'touch-manager') {
        const anchor = 'const touchManager = new TouchManager();';
        assert.equal(source.split(anchor).length, 2);
        return source.replace(anchor, anchor + '\n globalThis.__touchManager = touchManager;');
    }
    if (value.touchProfile || value.samples?.[0]?.touchProfile) {
        for (const [from, to] of [
            ['if (sys.hasFeature(sys.Feature.INPUT_TOUCH))', 'if (true)'],
            ['const shouldSimulateTouch = !sys.hasFeature(sys.Feature.INPUT_TOUCH);', 'const shouldSimulateTouch = false;'],
            ['simulate: !sys.hasFeature(sys.Feature.INPUT_TOUCH)', 'simulate: false'],
        ]) { assert.equal(source.split(from).length, 2); source = source.replace(from, to); }
        const feature = 'inputTouch: sys.hasFeature(sys.Feature.INPUT_TOUCH)';
        if (source.includes(feature)) { assert.equal(source.split(feature).length, 2); source = source.replace(feature, 'inputTouch: true'); }
    }
    return source;
}
function observedSDK(source, name) {
    if (name === 'sdk') return source + '\n// native geometry view SDK calibration\n';
    const role = name.replace(/-(?:ON|getter)$/, '');
    const prefixes = { window: 'window', policy: 'policy', coordination: 'view', pal: 'screen', facade: 'screen', invoker: 'invoker', eventify: 'eventify' };
    const prefix = prefixes[role];
    if (prefix) {
        const anchor = 'const screenAdapter = new ScreenAdapter();';
        assert.equal(source.split(anchor).length, 2);
        source = source.replace(anchor, anchor + '\n globalThis.__' + prefix + 'Adapter = screenAdapter;');
        if (role !== 'pal') {
            const legacy = 'legacyCC.screen = screen;'; assert.equal(source.split(legacy).length, 2);
            source = source.replace(legacy, legacy + '\n globalThis.__' + prefix + 'Legacy = legacyCC;');
        }
    }
    if (role === 'pointer-facade') {
        const anchor = 'const pointerEventDispatcher = new PointerEventDispatcher();';
        const callbacks = source.match(/const globalCallbacksInvoker = new [\w$]+\(\);/g);
        assert.equal(source.split(anchor).length, 2); assert.equal(callbacks?.length, 1);
        source = source.replace(anchor, anchor + '\n globalThis.__pointerFacadeSource = pointerEventDispatcher;')
            .replace(callbacks[0], callbacks[0] + '\n globalThis.__pointerFacadeCallbacks = globalCallbacksInvoker;');
    }
    return source;
}
const lazyVariations = [];
function execution(record, name, revision) {
    const eligible = ['OFF', 'components-only', 'sdk', 'unknown'].includes(name)
        && /^(forward-|fxaa-|fsr-|combined-hdr-|mipmap-|kawase-|csm-|reflection-|point-restored$)/.test(record.operation);
    let lazy = 0;
    const scripts = record.scripts.filter(script => script.url !== 'main.js').map(script => ({
        url: script.url,
        functions: script.functions.filter(fn => {
            const range = fn.ranges[0], start = lazyOffsets[revision];
            if (!eligible || script.url !== 'src/cocos-js/cc.js' || range.startOffset !== start || range.endOffset !== start + lazySource.length) return true;
            assert.equal(fn.functionName, ''); assert.equal(fn.ranges.length, 1); assert.equal(range.count, 6);
            lazy += range.count;
            return false;
        }).map(fn => ({ name: fn.functionName ?? fn.name, count: fn.count ?? fn.ranges[0].count })),
    })).filter(script => script.functions.length);
    assert.ok(lazy === 0 || lazy === 6);
    return { scripts, lazy };
}
const frameNormalizations = [];
function sourceCoverage(value, revision, sources = maintenanceSDK) {
    if (Array.isArray(value)) return value.map(item => sourceCoverage(item, revision, sources));
    if (!value || typeof value !== 'object') return value;
    if (value.url === 'src/cocos-js/cc.js' && Array.isArray(value.functions)) {
        const source = sources[revision];
        return { ...value, functions: value.functions.map(fn => {
            const start = fn.ranges[0].startOffset;
            return { ...fn, ranges: fn.ranges.map(range => ({ ...range,
                sourceSHA256: digest(Buffer.from(source.slice(range.startOffset, range.endOffset))),
                startOffset: range.startOffset - start, endOffset: range.endOffset - start,
            })) };
        }) };
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sourceCoverage(item, revision, sources)]));
}
function maintenance(value, name) {
    assert.equal(value.records.length, 28, name);
    const frames = [value.records[0].frame, value.records[14].frame];
    for (const [i, record] of value.records.entries()) {
        assert.ok(Number.isInteger(record.frame) && record.frame > 0, name);
        assert.equal(record.frame, frames[i < 14 ? 0 : 1], name);
    }
    frameNormalizations.push({ name, frames });
    return sourceCoverage({ ...value, records: value.records.map(({ frame, ...record }) => record) }, name);
}
function batcher(value, owner, name, revision) {
    assert.deepEqual(value.records.map(record => record.operation), ['query', 'sort', 'query', 'sort', 'destroy']);
    const frames = [owner.records[0].frame, owner.records[14].frame];
    const records = value.records.map((record, i) => ({ ...record, frame: record.frame - frames[i < 2 ? 0 : 1] }));
    assert.deepEqual(records.map(record => record.frame), [0, 0, 0, 0, 3], name);
    return sourceCoverage({ ...value, records }, revision);
}
function layout(value, sessions, name, revision) {
    assert.equal(value.records.length, sessions === 1 ? 0 : 8, name);
    for (const [i, record] of value.records.entries()) {
        assert.ok(Number.isInteger(record.frame) && record.frame > 0, name);
        assert.equal(record.frame, value.records[i < 4 ? 0 : 4].frame, name);
    }
    frameNormalizations.push({ name, frames: value.records.filter((_, i) => i % 4 === 0).map(record => record.frame) });
    return sourceCoverage({ ...value, records: value.records.map(({ frame, ...record }) => record) }, revision, { current: sdk, previous: oldSDK });
}
function relativeSamples(value) {
    return value.map(({ id, ...sample }, i) => { assert.equal(id, value[0].id + i); return sample; });
}
function expectedSDK(name, old) {
    if (['before', 'parent-before', 'parent-old'].includes(name)) return old.engineJS;
    return resources.sdk['builtin-post-draw-data'];
}
const sourceFields = new Set(['engineJS', 'observedEngineJS', 'log', 'player']);
const inherited = {};
assert.equal(Object.keys(baseline.inherited).length, 165);
for (const name of Object.keys(baseline.inherited).sort()) {
    const priorPath = previousFile(name), file = currentFile(name);
    assert.equal(hash(priorPath), baseline.inherited[name].sha256, name + ':preserve accepted evidence');
    const old = read(priorPath), value = read(file), expectedEngine = expectedSDK(name, old);
    assert.equal(value.engineJS, expectedEngine, name + ':SDK attribution');
    if (old.observedEngineJS) {
        if (expectedEngine === resources.sdk['builtin-post-draw-data']) {
            assert.equal(old.engineJS, digest(Buffer.from(oldSDK)), name + ':previous SDK source');
            assert.equal(old.observedEngineJS, digest(Buffer.from(observedSDK(oldSDK, name))), name + ':previous observed SDK');
            assert.equal(value.observedEngineJS, digest(Buffer.from(observedSDK(sdk, name))), name + ':observed SDK');
        } else assert.equal(value.observedEngineJS, old.observedEngineJS, name + ':historical observed SDK');
    }
    if (name === 'native-frame-sample') for (const observed of [old, value]) {
        assert.equal(observed.samples.length, 60); assert.equal(observed.after.length, 10);
        assert.ok(Number.isInteger(observed.completedFrames) && observed.completedFrames >= 60);
        assert.ok(observed.calibration.id > observed.samples[59].id);
        for (const [i, frame] of observed.after.entries()) assert.equal(frame.id, observed.calibration.id + i + 1);
    }
    assert.deepEqual(Object.keys(value).sort(), Object.keys(old).sort(), name + ':schema');
    for (const key of Object.keys(old)) {
        if (sourceFields.has(key) || key === 'records') continue;
        if (name === 'frame-maintenance' && key === 'samples') {
            // Native Root pools join the existing registry through one private
            // maintenance view, already checked by the constructor checkpoint.
            assert.deepEqual(value.samples, maintenanceCheckpoint.samples, name + ':current checkpoint');
            const withoutNativeView = value.samples.map(sample => {
                assert.equal(sample.registered.length, 6);
                assert.deepEqual(sample.registered[5], { type: 'Object', destructor: false, finalizer: null });
                return { ...sample, registered: sample.registered.slice(0, 5) };
            });
            assert.deepEqual(withoutNativeView, old.samples, name + ':preserve prior behavior');
        }
        else if (name === 'frame-maintenance' && key === 'stagedEngineJS') {
            assert.equal(old[key], digest(Buffer.from(maintenanceSDK.previous)), name + ':old staged SDK');
            assert.equal(value[key], digest(Buffer.from(maintenanceSDK.current)), name + ':current staged SDK');
        }
        else if (key === 'testBundle') {
            assert.equal(old.engineJS, digest(Buffer.from(oldSDK)), name + ':previous SDK source');
            assert.equal(old[key], digest(Buffer.from(testSDK(oldSDK, name, old))), name + ':old test SDK');
            assert.equal(value[key], digest(Buffer.from(testSDK(sdk, name, value))), name + ':current test SDK');
        }
        else if (name === 'frame-maintenance' && key === 'execution') assert.deepEqual(maintenance(value[key], 'current'), maintenance(old[key], 'previous'), name + ':' + key);
        else if (name === 'frame-maintenance' && key === 'batcherExecution') assert.deepEqual(batcher(value[key], value.execution, name, 'current'), batcher(old[key], old.execution, name, 'previous'), name + ':' + key);
        else if (name.startsWith('camera-') && key === 'layoutExecution') assert.deepEqual(layout(value[key], value.executionObserverSessions, name, 'current'), layout(old[key], old.executionObserverSessions, name, 'previous'), name + ':' + key);
        else if (name === 'native-frame-sample' && key === 'completedFrames') { /* Wall-clock window validated above. */ }
        else if (name === 'native-frame-sample' && key === 'samples') assert.deepEqual(relativeSamples(value[key]), relativeSamples(old[key]), name);
        else if (name === 'native-frame-sample' && key === 'calibration') {
            const { id: currentId, ...current } = value[key], { id: previousId, ...previous } = old[key];
            assert.deepEqual(current, previous, name);
        } else if (name === 'native-frame-sample' && key === 'after') {
            const relative = item => item.after.map(frame => ({ ...frame, id: frame.id - item.calibration.id }));
            assert.deepEqual(relative(value), relative(old), name);
        } else assert.deepEqual(value[key], old[key], name + ':' + key);
    }
    assert.equal(value.records?.length, old.records?.length, name + ':coverage count');
    for (const [i, record] of (value.records || []).entries()) {
        assert.equal(record.operation, old.records[i].operation, name);
        const current = execution(record, name, 'current'), previous = execution(old.records[i], name, 'previous');
        assert.deepEqual(current.scripts, previous.scripts, name + ':' + record.operation);
        if (current.lazy !== previous.lazy) lazyVariations.push({ name, index: i, operation: record.operation, current: current.lazy, previous: previous.lazy });
    }
    const expectedPlayer = name.startsWith('gpu-release-') ? players['release-' + name.slice(12)]
        : ['camera-ON', 'camera-OFF', 'camera-components-only'].includes(name) ? players['signed-' + name.slice(7)]
        : ['OFF', 'components-only'].includes(name) ? players['signed-' + name]
        : ['parent-OFF', 'parent-components-only'].includes(name) ? players['signed-' + name.slice(7)]
        : ['before', 'parent-before'].includes(name) ? old.player : players['signed-ON'];
    assert.equal(value.player, expectedPlayer, name + ':player');
    inherited[name] = { sha256: hash(file), previousSHA256: hash(priorPath), player: value.player, engineJS: value.engineJS,
        records: value.records?.length ?? null, samples: value.samples?.length ?? null };
}
const rootState = {}, loading = {};
for (const [kind, target, original] of [['state', rootState, baseline.rootState], ['loading', loading, baseline.loading]]) {
    for (const name of ['ON', 'before', 'OFF', 'components-only', 'release-ON', 'release-OFF']) {
        const file = currentFile(kind + '-' + name), value = read(file), old = original[name];
        assert.deepEqual(value.samples, old.samples, kind + ':' + name + ':behavior');
        assert.equal(value.engineJS, resources.sdk['builtin-post-draw-data']);
        assert.equal(value.fixture, old.fixture); assert.equal(value.runner, old.runner);
        assert.equal(value.records.length, old.records.length, kind + ':' + name);
        const expectedPlayer = name === 'before' ? old.player : players[(name.startsWith('release-') ? '' : 'signed-') + name];
        assert.equal(value.player, expectedPlayer);
        for (const [i, record] of value.records.entries()) {
            assert.equal(record.operation, old.records[i].operation);
            assert.deepEqual(execution(record, name, 'current').scripts, old.records[i].engineScripts, kind + ':' + name + ':' + record.operation);
        }
        target[name] = { sha256: hash(file), player: value.player, engineJS: value.engineJS, records: value.records.length };
    }
}
const rollback = read(currentFile('release-rollback'));
assert.deepEqual(rollback.launches, baseline.rollback.launches);
assert.deepEqual(rollback.players, { ON: players['release-ON'], OFF: players['release-OFF'] });
assert.equal(rollback.exportedDataSHA256, packaging['builtin-post-draw-data'].sha256);
const log = fs.readFileSync(path.join(directory, 'regressions-retry.log'), 'utf8');
assert.match(log, /ROOT_RUNTIME_REGRESSIONS_OK/);
assert.deepEqual([...log.matchAll(/^BUILTIN_SHADOW_REGRESSION (\S+)/gm)].map(match => match[1]).sort(), Object.keys(inherited).sort());
const core = fs.readFileSync(path.join(directory, 'core.log'), 'utf8');
for (const marker of ['NATIVE_ROOT_OBJECT_POOLS_OK', 'NATIVE_ROOT_OWNERSHIP_OK', 'NATIVE_DIRECTOR_STATE_OK', 'NATIVE_RUNTIME_EVENTS_OK']) assert.ok(core.includes(marker));
assert.match(fs.readFileSync(path.join(directory, 'format.log'), 'utf8'), /NATIVE_FORMAT_OK files=10/);
const formatFiles = read(path.join(directory, 'format-files.json'));
assert.equal(formatFiles.length, 10);
for (const item of formatFiles) assert.equal(hash(item.path), item.sha256, item.path + ':formatted source');
const changedNative = git('diff', '--name-only', '33688ebb2f', 'HEAD', '--', 'native').split(/\r?\n/).filter(file => /\.(cpp|h)$/.test(file));
assert.deepEqual(changedNative.sort(), formatFiles.map(item => item.path).sort());
for (const file of changedNative) {
    const additions = git('diff', '--unified=0', '33688ebb2f', 'HEAD', '--', file).split(/\r?\n/)
        .filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
    assert.doesNotMatch(additions, /unique_ptr|shared_ptr|setBorrowedNode|isManagedComponent|\bserialize\(|\bdeserialize\(/, file);
}
assert.deepEqual(git('diff', '--name-only', '33688ebb2f', 'HEAD', '--', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json').split(/\r?\n/).sort(),
    ['cc.config.json', 'cocos/core/memop/pool.jsb.ts', 'cocos/core/memop/pool.legacy.ts']);
assert.deepEqual(fs.readFileSync('cocos/core/memop/pool.ts'), execFileSync('git', ['show', '33688ebb2f:cocos/core/memop/pool.ts']));
assert.equal(hash('cocos/core/memop/pool.ts'), hash('cocos/core/memop/pool.legacy.ts'));
const config = read('cc.config.json'), originalConfig = JSON.parse(git('show', '33688ebb2f:cc.config.json'));
const poolOverride = config.moduleOverrides.filter(item => item.overrides?.['cocos/core/memop/pool.ts']);
assert.equal(poolOverride.length, 1); assert.equal(poolOverride[0].test, 'context.buildTimeConstants.NATIVE');
delete poolOverride[0].overrides['cocos/core/memop/pool.ts']; assert.deepEqual(config, originalConfig);
const coreEvidence = Object.fromEntries(['cc2d_root_object_pools.exe', 'cc2d_director_state.exe', 'cc2d_runtime_events.exe', 'CMakeCache.txt']
    .map(name => [name, hash(path.join(directory, 'core', name))]));
const sourceHashes = Object.fromEntries(['native/tests/2d-poc/run-root-runtime-regressions.cjs',
    'native/tests/2d-poc/run-director-state-regressions.cjs', 'native/tests/2d-poc/run-builtin-shadow-regressions.cjs', __filename,
    'native/.clang-format', 'cc.config.json', 'cocos/core/memop/pool.ts', 'cocos/core/memop/pool.jsb.ts', 'cocos/core/memop/pool.legacy.ts']
    .map(file => [path.relative(process.cwd(), path.resolve(file)).replaceAll('\\', '/'), hash(file)]));
const report = { date: '2026-11-29', phase: 87, status: 'Current-source Windows Release cohort checkpoint',
    allGatesAccepted: false, goalComplete: false, nativeSourceCommit: playersManifest.nativeSourceCommit,
    baseline: { file: baselineFile, sha256: hash(baselineFile) }, playersManifest, resources, packaging,
    maintenanceRegistration: { checkpoint: constructorCheckpointFile, checkpointSHA256: hash(constructorCheckpointFile),
        artifactSHA256: hash(maintenancePath), addedPrivateRootPoolViews: 1 },
    distinctConfigurations: Object.keys(inherited).length + Object.keys(rootState).length + Object.keys(loading).length,
    inherited, rootState, loading, rollback, formatFiles, coreEvidence, sourceHashes,
    webImplementationChanged: false, newSmartPointers: false, nativeSerializationAdded: false,
    lazyCache: { sourceSHA256: lazySHA256, offsets: lazyOffsets, variations: lazyVariations },
    frameNormalizations, logs: Object.fromEntries(['regressions.log', 'regressions-retry.log', 'core-build.log', 'core.log', 'format.log'].map(name => [name, hash(path.join(directory, name))])),
    limitations: ['Full phase and whole-frame goal remain unaccepted', 'Current checkpoint covers Windows x64/V8 Release only',
        'Generic public Pool still uses VM object/storage', 'Root services/pipeline authority and implementation export hiding remain pending'],
};
assert.equal(report.distinctConfigurations, 177);
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_RUNTIME_COHORT_VERIFIED configurations=' + report.distinctConfigurations);
