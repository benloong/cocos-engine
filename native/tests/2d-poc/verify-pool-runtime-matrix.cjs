'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directoryArg, outputArg] = process.argv.slice(2); assert.ok(directoryArg && outputArg);
const directory = path.resolve(directoryArg), previous = path.dirname(directory);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const parentFile = 'docs/acceptance/native-2d-20261129/native-root-runtime-cohort-checkpoint.json';
const parent = read(parentFile);
const constructorFile = 'docs/acceptance/native-2d-20261129/native-pool-constructor-checkpoint.json', constructor = read(constructorFile);
const variants = ['OFF', 'components-only', 'ON', 'release-OFF', 'release-ON'];
const cases = {
    'public-shrink': ['pool-shrink', 25, 'public-shrink'], constructor: ['pool-constructor', 21, null],
    state: ['root-pool-state', 13, 'root-state'], operations: ['pool-operations', 24, 'operations'],
    defaults: ['root-factory', 38, 'defaults'], users: ['root-user-factory', 17, 'users'],
    shrink: ['root-shrink', 4, 'shrink'], lifecycle: ['pool-lifecycle', 10, 'lifecycle'],
    mutation: ['root-factory-mutation', 39, 'mutation'], detach: ['root-detach', 13, 'detach'],
};
const onlyNativeOperations = ['maintenance-user-ffi', 'maintenance-user-ffi-failure'];
const ffiTrace = ['get', 'call:0:2', 'get', 'call:1:1'];
const engine = record => record.scripts.filter(script => /(?:^|\/)cc\.js$/.test(script.url));
function behavior(sample, name) {
    const result = { ...sample }; delete result.mode; delete result.native;
    if (name === 'users') delete result.cycleCollected;
    if (name === 'state') delete result.absent;
    if (name === 'public-shrink') {
        delete result.managerNative;
        result.observations = result.observations.filter(operation => !onlyNativeOperations.includes(operation));
        result.results = result.results.filter(value => JSON.stringify(value) !== JSON.stringify(ffiTrace));
    }
    return result;
}
const historical = {};
for (const [name, [, , artifact]] of Object.entries(cases)) {
    const key = artifact ? 'pool-constructor-' + artifact + '-ON' : 'pool-constructor-ON';
    const evidence = constructor.evidence[key]; assert.ok(evidence || key === 'pool-constructor-ON');
    const file = path.join(previous, key + '.json');
    assert.equal(hash(file), (evidence || constructor.evidence['pool-constructor-ON']).sha256, key);
    historical[name] = read(file);
}
const usersCalibrationFile = path.join(previous, 'root-user-factory-before.json');
const rollbackCheckpoint = read('docs/acceptance/native-2d-20261129/native-root-pool-rollback-checkpoint.json');
assert.equal(hash(usersCalibrationFile), rollbackCheckpoint.evidence['root-user-factory-before'].sha256);
assert.equal(read(usersCalibrationFile).samples[0].cycleCollected, false);
const checks = [], evidence = {}, players = {}, counts = {};
for (const variant of variants) {
    const release = variant.startsWith('release-'), native = ['ON', 'release-ON'].includes(variant);
    const playerKey = (release ? '' : 'signed-') + variant;
    const manifest = parent.playersManifest.players[playerKey]; assert.ok(manifest);
    const folder = path.join(directory, 'pool-runtime-' + playerKey);
    assert.equal(hash(path.join(folder, 'native-2d-m6-gpu.exe')), manifest.executable);
    assert.equal(hash(path.join(folder, 'CMakeCache.txt')), manifest.cache);
    players[variant] = manifest;
    for (const [name, [fixture, total]] of Object.entries(cases)) {
        const file = path.join(directory, 'pool-api-' + name + '-' + variant + '.json'), value = read(file);
        assert.equal(value.player, manifest.executable, name + ':' + variant);
        assert.equal(value.engineJS, constructor.sdk.sha256);
        assert.equal(value.engineJS, hash(path.join(directory, 'builtin-post-draw-data/src/cocos-js/cc.js')));
        assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')));
        assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')));
        assert.equal(value.samples.length, native ? 2 : 1);
        if (native) assert.deepEqual(value.samples[0], value.samples[1]);
        const nativeOnly = name === 'public-shrink' && !native ? 2 : 0, operations = total - nativeOnly;
        for (const sample of value.samples) {
            assert.equal(sample.mode, native ? 'ON' : 'OFF');
            if ('native' in sample) assert.equal(sample.native, native);
            if (name === 'public-shrink') assert.equal(sample.managerNative, native);
            if (name === 'state') { assert.equal(sample.absent, native); assert.equal(sample.tableAccesses, 0); }
            if (name === 'users') assert.equal(sample.cycleCollected, native);
            if (name === 'constructor') assert.equal(sample.cycleCollected, true);
            const observed = sample.observations || sample.operations;
            assert.equal(observed.length, operations);
            assert.deepEqual(behavior(sample, name), behavior(historical[name].samples[0], name), name + ':' + variant + ':TS/native contract');
            if (native) assert.deepEqual(sample, historical[name].samples[0], name + ':' + variant + ':complete native contract');
        }
        assert.equal(value.records.length, release ? 0 : operations * value.samples.length);
        let zeroEngineIntervals = 0;
        for (const [index, record] of value.records.entries()) {
            const operations = value.samples[0].observations || value.samples[0].operations;
            assert.equal(record.operation, operations[index % operations.length]);
            const scripts = engine(record);
            if (!scripts.length) ++zeroEngineIntervals;
            if (native) assert.deepEqual(scripts, [], name + ':' + record.operation);
            else assert.equal(scripts.length > 0, !(name === 'constructor' && record.operation === 'constructor-without-new'), name + ':' + record.operation + ':actual fallback calibration');
        }
        if (['constructor', 'state', 'public-shrink'].includes(name)) {
            assert.equal(value.fallbackStaging, hash(path.join(__dirname, 'stage-pool-fallback.cjs')));
            assert.equal(value.stagedEngineJS === value.engineJS, native, name + ':' + variant + ':staged resource identity');
        }
        if (['shrink', 'lifecycle'].includes(name)) {
            assert.equal(value.managerStaging, hash(path.join(__dirname, 'stage-root-pool-manager.cjs')));
            assert.equal(value.managerExposure, native ? 'existing native hook' : 'staged singleton only');
            assert.equal(value.stagedEngineJS === value.engineJS, native);
        }
        if (name === 'public-shrink') {
            assert.equal(value.maintenance.length, !release && native ? 4 : 0);
            for (const record of value.maintenance) assert.deepEqual(engine(record), []);
        }
        counts[variant] = (counts[variant] || 0) + value.records.length;
        checks.push({ variant, case: name, samples: value.samples.length, operations, intervals: value.records.length,
            zeroEngineIntervals: release ? null : zeroEngineIntervals, nativeOnlyOperationsExcluded: nativeOnly,
            ...(name === 'users' ? { cycleCollected: value.samples[0].cycleCollected } : {}) });
        evidence[path.basename(file)] = { sha256: hash(file), fixture: value.fixture, runner: value.runner,
            ...(value.stagedEngineJS ? { stagedEngineJS: value.stagedEngineJS } : {}) };
    }
}
assert.equal(checks.length, 50);
assert.deepEqual(counts, { OFF: 202, 'components-only': 202, ON: 408, 'release-OFF': 0, 'release-ON': 0 });
const log = fs.readFileSync(path.join(directory, 'pool-api-matrix.log'), 'utf8');
assert.match(log, /POOL_RUNTIME_MATRIX_OK completed=50/);
assert.equal([...log.matchAll(/^POOL_RUNTIME_MATRIX /gm)].length, 50);
assert.equal(execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'editor', 'cc.config.json'], { encoding: 'utf8' }).trim(), '');
const sourceFiles = ['stage-pool-fallback.cjs', 'stage-root-pool-manager.cjs', 'run-pool-runtime-matrix.cjs', 'verify-pool-runtime-matrix.cjs', 'pool-shrink-fixture.js',
    ...Object.values(cases).flatMap(([name]) => ['run-' + name + '.cjs', name + '-fixture.js'])];
const report = { date: '2026-11-29', phase: 87, status: 'Current-source Pool and Root API five-configuration checkpoint',
    allGatesAccepted: false, goalComplete: false, parent: { file: parentFile, sha256: hash(parentFile) },
    constructorCheckpoint: { file: constructorFile, sha256: hash(constructorFile) }, nativeSourceCommit: parent.nativeSourceCommit,
    sdk: constructor.sdk, players, configurations: checks.length, checks, evidence, intervals: counts,
    logs: { matrix: hash(path.join(directory, 'pool-api-matrix.log')) },
    sourceHashes: Object.fromEntries([...new Set(sourceFiles)].map(name => [name, hash(path.join(__dirname, name))])),
    runtimeChanged: false, webChanged: false, newScriptExports: false, performanceComparable: false,
    limitations: ['Native FFI override behavior has no OFF equivalent; its two operations remain required on ON',
        'Generic Pool backing storage remains VM state', 'Mixed allocation/VM cleanup reentry and invalid factory contracts remain pending',
        'Remaining UI controls, Root services/pipeline authority, internal hiding and supported platform/full-frame gates remain unaccepted'],
};
fs.writeFileSync(path.resolve(outputArg), JSON.stringify(report, null, 2) + '\n');
console.log('POOL_RUNTIME_MATRIX_VERIFIED configurations=50 nativeIntervals=408');
