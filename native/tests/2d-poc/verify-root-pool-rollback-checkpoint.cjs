'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const cases = { defaults: ['root-factory', 38], users: ['root-user-factory', 17], shrink: ['root-shrink', 4], lifecycle: ['pool-lifecycle', 10], mutation: ['root-factory-mutation', 39] };
const variants = {
    ON: { player: 'root-factory-mutation-signed-ON', component: 'ON', director: 'ON', diagnostic: true },
    OFF: { player: 'root-pools-rollback-signed-OFF', component: 'OFF', director: 'OFF', diagnostic: true },
    'components-only': { player: 'root-pools-rollback-components-only', component: 'ON', director: 'OFF', diagnostic: true },
    'release-ON': { player: 'root-pools-rollback-release-ON', component: 'ON', director: 'ON', diagnostic: false },
    'release-OFF': { player: 'root-pools-rollback-release-OFF', component: 'OFF', director: 'OFF', diagnostic: false },
};
const artifact = (name, variant) => variant === 'ON' && ['defaults', 'users'].includes(name)
    ? 'root-factory-mutation-' + (name === 'users' ? 'users' : name) + '-ON'
    : 'root-pools-rollback-' + name + '-' + variant;
const behavior = sample => Object.fromEntries(Object.entries(sample).filter(([key]) => !['mode', 'native', 'cycleCollected'].includes(key)));
const oldUsers = read('root-user-factory-before');
assert.equal(oldUsers.player, hash(path.join(directory, 'pool-lifecycle-signed-ON/native-2d-m6-gpu.exe')));
assert.equal(oldUsers.samples[0].cycleCollected, false, 'original TS factory cycle calibration');
const evidence = {}, checks = [];
evidence['root-user-factory-before'] = { artifact: 'root-user-factory-before.json', sha256: hash(path.join(directory, 'root-user-factory-before.json')) };
for (const [variant, config] of Object.entries(variants)) {
    const player = path.join(directory, config.player, 'native-2d-m6-gpu.exe'), playerHash = hash(player);
    const cache = fs.readFileSync(path.join(directory, config.player, 'CMakeCache.txt'), 'utf8');
    for (const [flag, value] of [['CC_NATIVE_COMPONENT_API', config.component], ['CC_NATIVE_DIRECTOR', config.director]]) assert.ok(cache.includes(flag + ':BOOL=' + value), variant + ':' + flag);
    const flags = cache.match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=(.*)$/m)?.[1]; assert.ok(flags);
    assert.equal(flags.includes('RECORD_JSB_INVOKING'), config.diagnostic, variant + ':diagnostic flags');
    for (const [name, [fixture, operationCount]] of Object.entries(cases)) {
        const file = artifact(name, variant), value = read(file), reference = read(artifact(name, 'ON'));
        assert.equal(value.player, playerHash, file + ':player');
        assert.equal(value.fixture, hash(path.join(__dirname, fixture + '-fixture.js')), file + ':fixture');
        assert.equal(value.runner, hash(path.join(__dirname, 'run-' + fixture + '.cjs')), file + ':runner');
        assert.equal(value.engineJS, reference.engineJS, file + ':engine');
        assert.equal(value.samples.length, config.director === 'ON' ? 2 : 1, file + ':VM count');
        for (const sample of value.samples) assert.deepEqual(behavior(sample), behavior(reference.samples[0]), file + ':behavior');
        const native = config.director === 'ON';
        for (const sample of value.samples) if ('native' in sample) assert.equal(sample.native, native, file + ':selection');
        if (name === 'users') {
            assert.equal(value.fixture, oldUsers.fixture);
            for (const sample of value.samples) assert.equal(sample.cycleCollected, native ? true : oldUsers.samples[0].cycleCollected, file + ':Root factory cycle');
        }
        assert.equal(value.records.length, config.diagnostic ? operationCount * value.samples.length : 0, file + ':observed intervals');
        const engineIntervals = value.records.filter(record => record.scripts.some(script => /(?:^|\/)cc\.js$/.test(script.url))).length;
        if (config.diagnostic) assert.equal(engineIntervals, native ? 0 : value.records.length, file + ':engine calibration');
        if (['shrink', 'lifecycle'].includes(name)) {
            assert.equal(value.managerStaging, hash(path.join(__dirname, 'stage-root-pool-manager.cjs')));
            assert.equal(value.managerExposure, native ? 'existing native hook' : 'staged singleton only');
            assert.equal(value.stagedEngineJS === value.engineJS, native, file + ':staged SDK identity');
        }
        checks.push({ variant, case: name, samples: value.samples.length, intervals: value.records.length, engineIntervals: config.diagnostic ? engineIntervals : null, behaviorParity: true, ...(name === 'users' ? { cycleCollected: value.samples[0].cycleCollected } : {}) });
        evidence[file] = { artifact: file + '.json', sha256: hash(path.join(directory, file + '.json')) };
    }
}
for (const name of ['shrink', 'lifecycle', 'mutation']) {
    const file = 'root-pools-rollback-' + name + '-before', value = read(file), current = read(artifact(name, 'ON'));
    assert.equal(value.player, hash(path.join(directory, 'root-pools-signed-ON/native-2d-m6-gpu.exe')));
    assert.equal(value.fixture, current.fixture); assert.equal(value.runner, current.runner);
    assert.deepEqual(behavior(value.samples[0]), behavior(current.samples[0]));
    assert.ok(value.records.every(record => record.scripts.some(script => /(?:^|\/)cc\.js$/.test(script.url))), file + ':TS calibration');
    evidence[file] = { artifact: file + '.json', sha256: hash(path.join(directory, file + '.json')) };
}
const parent = 'docs/acceptance/native-2d-20261129/native-root-factory-mutation-checkpoint.json';
const cleanups = ['root-pools-rollback-duplicate-cleanup', 'root-pools-rollback-duplicate-cleanup-2'].map(name => {
    const value = read(name);
    assert.equal(value.deleted.length, 40); assert.equal(value.bytes, 1149521920);
    return { artifact: name + '.json', sha256: hash(path.join(directory, name + '.json')), files: value.deleted.length, bytes: value.bytes };
});
const sources = ['stage-root-pool-manager.cjs', 'run-root-shrink.cjs', 'root-shrink-fixture.js', 'run-pool-lifecycle.cjs', 'run-root-pool-gc.cjs', 'run-root-factory-mutation.cjs', 'root-factory-mutation-fixture.js', 'verify-root-pool-rollback-checkpoint.cjs'];
const report = {
    date: '2026-11-29', phase: 87, status: 'Root pool rollback checkpoint; full phase and full-frame goal remain unaccepted', allGatesAccepted: false, goalComplete: false,
    parent: { file: parent, sha256: hash(parent) },
    scope: 'Five Root/pool API fixtures on current-source diagnostic ON/OFF/components-only and ordinary Release ON/OFF, plus original TS factory calibration. OFF fixtures preserve absent native hooks and invoke the actual TS maintenance entry.',
    configurations: checks.length, checks, evidence,
    noNewScriptExports: true, webChanged: false, jsbChanged: false, cppChangedInThisCheckpoint: false,
    diagnosticOnly: true, performanceComparable: false,
    temporaryDuplicateDLLCleanup: cleanups,
    interruptedRun: 'Release OFF completed lifecycle/shrink/mutation, then failed staging the default fixture v8.dll with ENOSPC before launch. After duplicate-only cleanup, only defaults and users were resumed.',
    cycleScope: 'C++ user-factory pools collect Root/factory/view cycles in both ON configurations. OFF/components-only retain the original TS factory cycle, matching the preserved pre-migration calibration; this is recorded separately from API trace parity.',
    pending: ['Complete inherited Windows configurations, current-source rendering and ON/OFF/ON release-switch gates', 'Root remaining VM fallback maps and generic pool operations', 'Invalid factory contracts, mixed native/script allocation and complete VM destruction reentry', 'Remaining Native runtime authority, private export removal and full-frame default promotion'],
    sources: Object.fromEntries(sources.map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))])),
};
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('ROOT_POOL_ROLLBACK_CHECKPOINT_OK configurations=' + checks.length + ' allGatesAccepted=false');
