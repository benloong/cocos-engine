'use strict';
// Collects a reviewable baseline, including failures. It does not grant release gates.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
process.chdir(root);
const directory = path.resolve(process.argv[2] || 'native/tests/2d-poc/build/native-director-stage3/r0-candidate-baseline-20261201');
const output = path.resolve(process.argv[3] || 'docs/acceptance/native-r0-20261201/current-baseline.json');
const read = file => JSON.parse(fs.readFileSync(file));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const artifact = file => ({ path: path.relative(root, file).replaceAll('\\', '/'), sha256: hash(file) });
const session = read(path.join(directory, 'r0-results.json'));
assert.equal(session.status, 'finished; review failures and differences before acceptance');
assert.equal(session.candidateProductDiff, '');
assert.equal(session.productDiffAfter, '');
assert.equal(execFileSync('git', ['rev-parse', 'HEAD:native/cocos'], { encoding: 'utf8' }).trim(), session.nativeTree);
const review = read(path.join(directory, 'candidate-review.json'));
assert.equal(review.preservedEntries, 19);
assert.equal(review.registryEntries, 21);
for (const sdk of session.sdk) assert.equal(hash(sdk.file), sdk.sha256);
for (const sdk of review.sdk) assert.equal(hash(sdk.file), sdk.sha256);
for (const row of session.results) assert.equal(hash(row.log), row.logSHA256, row.name);
for (const row of session.builds) {
    assert.equal(row.exitCode, 0);
    assert.equal(row.sourceCommit, session.sourceCommit);
    assert.equal(row.nativeTree, session.nativeTree);
}
for (const name of ['signed-ON', 'signed-OFF', 'signed-components-only', 'release-ON', 'release-OFF']) {
    const record = read(path.join(directory, name, 'build-result.json'));
    assert.equal(hash(path.join(directory, name, 'native-2d-m6-gpu.exe')), record.player);
}
const cohort = path.join(directory, 'cohort');
const tasks = read(path.join(cohort, 'tasks.json')).tasks;
assert.equal(tasks.length, 178);
const transcript = fs.readFileSync(path.join(cohort, 'regressions.log'), 'utf8');
const attempted = new Set([...transcript.matchAll(/^FRAME_RUNTIME_COHORT ([\w-]+)$/gm)].map(match => match[1]));
assert.ok(tasks.every(task => attempted.has(task.name)), 'Every original task must be attempted.');
const results = tasks.map(task => {
    const exists = fs.existsSync(task.output);
    const value = exists ? read(task.output) : null;
    if (value?.player) assert.equal(value.player, hash(task.args[0]), task.name + ':player');
    if (value?.runner) assert.equal(value.runner, hash(task.runner), task.name + ':runner');
    return { name: task.name, coverage: task.coverage, runner: artifact(task.runner), arguments: task.args,
        output: exists ? artifact(task.output) : null, records: value?.records?.length ?? null,
        engineIntervals: value?.records ? value.records.filter(row => row.scripts?.some(script => script.url !== 'main.js' && script.functions?.length)).length : null };
});
const auditFile = path.join(cohort, 'audit.json');
const audit = fs.existsSync(auditFile) ? read(auditFile) : null;
const candidateNames = ['shadow-no-jit', 'shadow-old-sdk', 'vector-identity', 'vec3-constructor', 'vec3-static', 'vec3-values', 'vec3-interpolation', 'vec3-cache-owner'];
const candidates = candidateNames.map(name => {
    const file = path.join(directory, name + '.json');
    if (!fs.existsSync(file)) return { name, output: null };
    const value = read(file);
    assert.equal(value.player, hash(path.join(directory, 'signed-ON/native-2d-m6-gpu.exe')));
    return { name, output: artifact(file), samples: value.samples?.length ?? null, records: value.records?.length ?? null,
        engineIntervals: value.records ? value.records.filter(row => row.scripts?.some(script => script.url !== 'main.js' && script.functions?.length)).length : null,
        vectorIdentityPreserved: name === 'vector-identity' ? value.samples.every(sample => sample.vectorIdentityPreserved === true) : null };
});
for (const row of session.core) assert.equal(hash(row.path), row.sha256, row.name);
const formatFile = path.join(directory, 'format-check.log');
assert.match(fs.readFileSync(formatFile, 'utf8'), /clang-format version 12\.0\.1[\s\S]*PASS/);
const failed = session.results.filter(row => row.exitCode !== 0);
const recheckFile = path.join(directory, 'path-fix-rechecks.json');
const rechecks = fs.existsSync(recheckFile) ? read(recheckFile).map(row => ({ ...row, evidence: artifact(path.resolve(row.log)) })) : [];
const queue = session.results.find(row => row.name === 'cohort-initial');
const artifacts = ['r0-results.json', 'candidate-review.json', 'builds.json', 'format-check.log', 'cohort/tasks.json', 'cohort/resources.json', 'cohort/players.json', 'cohort/regressions.log']
    .map(file => artifact(path.join(directory, file)));
const previousComparisonFile = path.join(directory, 'vec3-previous-comparison.json');
function differences(previous, current, at, result) {
    if (Object.is(previous, current)) return;
    if (previous && current && typeof previous === 'object' && typeof current === 'object') {
        for (const key of new Set([...Object.keys(previous), ...Object.keys(current)])) differences(previous[key], current[key], at + '.' + key, result);
    } else result.push({ path: at, previous, current });
}
const previousComparisons = ['constructor', 'static', 'values', 'interpolation', 'cache-owner'].map(name => {
    const previous = path.join(__dirname, 'build/native-director-stage3', 'vec3-' + name, (name === 'cache-owner' ? 'owner' : name) + '-ON.json');
    const current = path.join(directory, 'vec3-' + name + '.json');
    const normalize = sample => {
        if (!sample.snapshots) return sample;
        for (const file of sample.snapshots) assert.ok(fs.existsSync(file));
        return { ...sample, snapshots: sample.snapshots.map(file => path.basename(file)) };
    };
    const delta = [];
    differences(read(previous).samples.map(normalize), read(current).samples.map(normalize), 'samples', delta);
    return { name, previous: artifact(previous), current: artifact(current), differences: delta, equal: delta.length === 0 };
});
fs.writeFileSync(previousComparisonFile, JSON.stringify(previousComparisons, null, 2) + '\n');
for (const row of previousComparisons) {
    assert.equal(hash(row.previous.path), row.previous.sha256);
    assert.equal(hash(row.current.path), row.current.sha256);
}
const report = { date: '2026-12-01', status: 'Current-product baseline collected; acceptance remains explicit',
    testedSourceCommit: session.sourceCommit, nativeTree: session.nativeTree, candidate: session.candidate,
    productDiffFromCandidate: session.candidateProductDiff, productDiffAfter: session.productDiffAfter,
    sourceScope: 'Native/Web product sources unchanged; new test orchestration and documentation only.',
    gates: { candidateSourceReviewed: true, sevenBuildConfigurations: true, originalQueueAllTasksAttempted: true,
        originalQueueExitZero: queue.exitCode === 0, originalQueueAllOutputs: results.every(row => row.output),
        candidateRunsAllExitZero: session.results.filter(row => candidateNames.includes(row.name)).every(row => row.exitCode === 0),
        coreRunsAllExitZero: session.core.every(row => row.exitCode === 0), fullWindowsReleaseAccepted: false,
        noVmCompilationIsolation: false, rttiAndCppExceptionsDisabled: false, realNonV8Validated: false,
        performanceAccepted: false, wholeFrameComplete: false },
    review, sdk: session.sdk, sdkCalibration: session.sdkCalibration, builds: session.builds,
    playerFiles: Object.fromEntries(['signed-ON', 'signed-OFF', 'signed-components-only', 'release-ON', 'release-OFF'].map(name =>
        [name, fs.readdirSync(path.join(directory, name)).filter(file => /\.(?:exe|dll)$/.test(file) || ['CMakeCache.txt', 'build.ninja', 'build.log', 'build-result.json'].includes(file))
            .map(file => artifact(path.join(directory, name, file)))])),
    coreCaches: session.builds.filter(row => row.cache.endsWith('/core') || row.cache.endsWith('component-enable-release'))
        .map(row => ({ cache: artifact(path.resolve(row.cache, 'CMakeCache.txt')), buildGraph: artifact(path.resolve(row.cache, 'build.ninja')) })),
    queue: { expected: tasks.length, attempted: attempted.size, outputs: results.filter(row => row.output).length,
        tasks: results, audit: audit ? { artifact: artifact(auditFile), completed: audit.completed,
            behaviorDifferences: audit.differences, engineChanges: audit.engineChanges,
            coverageChangeCount: audit.coverageChanges.length, lazyVariationCount: audit.lazyVariations.length,
            nativeQueryReductionCount: audit.nativeQueryReductions.length } : null },
    candidates, previousComparisons, previousComparisonEvidence: artifact(previousComparisonFile),
    core: session.core, commands: session.results, failedCommands: failed, rechecks,
    resolvedInfrastructureFailures: rechecks.length === 2 && rechecks.every(row => row.exitCode === 0)
        ? ['cohort-audit', 'cohort-verifier'] : [], artifacts,
    comparisonTools: ['audit-frame-runtime-cohort.cjs', 'verify-frame-runtime-cohort.cjs'].map(file => artifact(path.join(__dirname, file))),
    tooling: ['build-r0-candidate-baseline.ps1', 'review-r0-candidate-patches.cjs', 'run-r0-candidate-baseline.cjs', 'verify-r0-candidate-baseline.cjs'].map(file => artifact(path.join(__dirname, file))),
    limitations: ['Existing exported project, historical resources/players and toolchain are prerequisites; not a clean-room build.',
        'No-VM runtime cases still link the engine/VM; this is not compile isolation or RTTI/EH compliance.',
        'Ordinary Release has no execution probe; zero recorded intervals do not certify zero engine script.',
        'Comparisons/failures remain evidence; the collector exit code and output presence alone are not release acceptance.',
        'The original hardcoded geometry SDK verifier and prior release acceptance are not rewritten.'] };
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log('R0_BASELINE_VERIFIED ' + JSON.stringify({ attempted: attempted.size, outputs: report.queue.outputs, failedCommands: failed.map(row => row.name), architectureAccepted: false }));
