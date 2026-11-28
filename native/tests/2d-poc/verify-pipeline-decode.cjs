'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const [directory, output] = process.argv.slice(2); assert.ok(directory && output);
const parent = 'd9b9e3581f', predecessorFile = 'docs/acceptance/native-2d-20261128/native-pipeline-services.json';
const baseline = JSON.parse(fs.readFileSync(predecessorFile, 'utf8'));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(fs.readFileSync(path.join(directory, 'pipeline-decode-' + name + '.json'), 'utf8'));
const player = (name, release = false) => path.join(directory, 'pipeline-decode-' + (release ? 'release-' : 'signed-') + name, 'native-2d-m6-gpu.exe');
const players = Object.fromEntries(['ON', 'OFF', 'components-only'].map(name => [name, hash(player(name))]));
const previousPlayer = hash(path.join(directory, 'pipeline-services-signed-ON/native-2d-m6-gpu.exe'));
const engineFile = path.join(directory, 'pipeline-decode-data/src/cocos-js/cc.js'), engineJS = hash(engineFile), oldEngineJS = hash(path.join(directory, 'pipeline-services-data/src/cocos-js/cc.js'));
const probeFile = 'native/tests/2d-poc/component-perf-probe.h', probe = hash(probeFile);
assert.equal(previousPlayer, baseline.players.ON); assert.equal(oldEngineJS, baseline.engineJS); assert.equal(engineJS, oldEngineJS);
assert.equal(engineJS, hash(path.join(directory, 'pipeline-decode-engine/cc.js'))); assert.equal(probe, baseline.probe);
const testSources = Object.fromEntries(fs.readdirSync(__dirname).filter(file => /(?:-fixture\.js$|^run-.*\.cjs$)/.test(file)).map(file => ['native/tests/2d-poc/' + file, hash(path.join(__dirname, file))]));
const engineSource = fs.readFileSync(engineFile, 'utf8'), previousEngineSource = fs.readFileSync(path.join(directory, 'pipeline-services-data/src/cocos-js/cc.js'), 'utf8');
const diagnosticFunctionAliases = [];
for (const match of engineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)) {
    const canonical = match[2] === 'ccDebug' ? 'debug' : 'log';
    const previous = [...previousEngineSource.matchAll(/function (debug(?:\$\d+)?|log(?:\$\d+)?)\(\.\.\.data\) \{\s*return \(0, diagnosticState\.(ccDebug|ccLog)\)\(\.\.\.data\);\s*\}/g)].find(value => value[2] === match[2]);
    assert.ok(previous); assert.equal(match[0].replace(match[1], canonical), previous[0].replace(previous[1], canonical));
    diagnosticFunctionAliases.push({ actual: match[1], canonical, start: match.index, sha256: crypto.createHash('sha256').update(match[0]).digest('hex') });
}
assert.equal(diagnosticFunctionAliases.length, 2);
const functionName = (script, fn) => {
    const name = fn.functionName ?? fn.name;
    const alias = script.url === 'src/cocos-js/cc.js' && fn.ranges && diagnosticFunctionAliases.find(value => value.start === fn.ranges[0].startOffset && value.actual === name);
    return alias ? alias.canonical : name;
};
const scripts = record => record.scripts.filter(script => script.url !== 'main.js').map(script => ({ url: script.url,
    functions: script.functions.map(fn => ({ name: functionName(script, fn), count: fn.count ?? fn.ranges[0].count })) }));
function checked(name, binary = players.ON, bundle = engineJS) {
    const value = read(name); assert.equal(value.player, binary, name); assert.equal(value.engineJS, bundle, name);
    for (const field of ['fixture', 'runner', 'probe']) if (value[field]) assert.ok(field === 'probe' ? value[field] === probe : Object.values(testSources).includes(value[field]), name + ':' + field);
    return value;
}
const inflaterFile = path.join(directory, 'pipeline-decode-inflater.json'), inflater = JSON.parse(fs.readFileSync(inflaterFile, 'utf8'));
assert.equal(inflater.noVM, true); assert.equal(inflater.cases, 514); assert.equal(inflater.native, 473); assert.equal(inflater.fallback, 41);
assert.equal(inflater.records.length, 514);
for (const [file, expected] of Object.entries(inflater.sourceHashes)) assert.equal(hash(file), expected, file);
for (const value of inflater.records.filter(value => !value.native)) assert.ok(value.legacyError, 'fallback is explicit malformed input');
const overrides = ['bufferGetterOrder', 'typedSetOverride', 'subarrayGetterFailure', 'typedSpeciesOverride', 'numberGlobalGetter', 'decompressGetter', 'inflaterFieldSetter', 'inheritedOptionGetter', 'inflaterProxy', 'nativeConstructorOverride'];
const fallbackOverrides = new Set(overrides.filter(name => !['bufferGetterOrder', 'nativeConstructorOverride'].includes(name)));
const direct = {}, calibration = {}, directReductions = {}, adapter = hash(path.join(directory, 'pipeline-decode-data/jsb-adapter/web-adapter.js'));
for (const name of ['ON', 'getter', 'before', 'old', 'OFF', 'components-only']) {
    const native = ['ON', 'getter', 'old'].includes(name), portable = ['OFF', 'components-only'].includes(name), observed = !portable;
    const value = direct[name] = checked(name, name === 'before' ? previousPlayer : players[portable ? name : 'ON'], name === 'old' ? oldEngineJS : engineJS);
    assert.equal(value.fixture, hash(path.join(__dirname, 'pipeline-decode-fixture.js'))); assert.equal(value.runner, hash(path.join(__dirname, 'run-pipeline-decode.cjs')));
    assert.equal(value.corpusSource, hash(path.join(__dirname, 'pipeline-layout-corpus.cjs'))); assert.equal(value.pipelineSource, hash('cocos/rendering/custom/index.jsb.ts'));
    assert.equal(value.corpus, direct.ON.corpus); assert.equal(value.getterOverride, name === 'getter');
    assert.equal(value.samples.length, ['ON', 'getter'].includes(name) ? 2 : 1);
    const operations = [...(observed ? ['actualPipelineInit'] : []), ...Array.from({ length: 514 }, (_, index) => 'corpus-' + index), ...overrides];
    for (const sample of value.samples) {
        assert.equal(sample.mode, name === 'getter' ? 'ON' : name === 'before' ? 'BEFORE' : name === 'old' ? 'OLD' : portable ? 'OFF' : 'ON');
        assert.equal(sample.override, name === 'getter'); assert.equal(sample.publicNative, observed); assert.equal(sample.overrides, true);
        assert.deepEqual(sample.observations, operations); assert.equal(sample.outcomes.length, 514); assert.deepEqual(sample.outcomes, direct.ON.samples[0].outcomes);
        assert.equal(sample.outcomes.filter(value => value.error).length, 41);
    }
    if (['ON', 'getter'].includes(name)) assert.deepEqual(value.samples[0], value.samples[1]);
    assert.equal(value.records.length, operations.length * value.samples.length);
    let zero = 0, residual = 0;
    for (const record of value.records) {
        const executed = scripts(record), index = record.operation.startsWith('corpus-') ? Number(record.operation.slice(7)) : -1;
        const fallback = fallbackOverrides.has(record.operation) || (index >= 0 && !inflater.records[index].native);
        if (native && !fallback) { assert.deepEqual(executed, [], name + ':' + record.operation); ++zero; }
        else if (observed && record.operation !== 'nativeConstructorOverride') { assert.ok(executed.length > 0, name + ':' + record.operation); ++residual; }
    }
    if (native) { assert.equal(zero, 476 * value.samples.length); assert.equal(residual, 49 * value.samples.length); }
    calibration[name] = { zero, residual, mainOnlyFixture: portable };
}
for (const record of direct.ON.records.slice(0, 525)) {
    const previous = direct.before.records.find(value => value.operation === record.operation); assert.ok(previous);
    if (record.operation === 'actualPipelineInit' || record.operation === 'bufferGetterOrder' || (record.operation.startsWith('corpus-') && inflater.records[Number(record.operation.slice(7))].native)) {
        assert.ok(scripts(previous).length > 0); assert.deepEqual(scripts(record), []);
        directReductions[record.operation] = { before: scripts(previous), after: [] };
    }
}
const inherited = {}, reducedExecution = {};
function compare(name, value, previous) {
    if (previous.samples) {
        if (name === 'native-frame-sample') {
            const relative = samples => samples.map(({ id, ...sample }, index) => { assert.equal(id, samples[0].id + index); return sample; });
            assert.equal(value.samples.length, 60); assert.deepEqual(relative(value.samples), relative(previous.samples), name);
        } else assert.deepEqual(value.samples, previous.samples, name);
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
        name === 'parent-before' ? previousPlayer : players[portable ? name.slice('parent-'.length) : 'ON'], name === 'parent-old' ? oldEngineJS : engineJS);
    compare(name, value, ['parent-before', 'parent-old'].includes(name) ? baseline.inherited['parent-ON'] : prior);
}
for (const name of ['ON', 'getter']) { const value = inherited['services-' + name] = checked('services-' + name); compare('services-' + name, value, baseline.direct[name]); }
assert.equal(Object.keys(inherited).length, 132);
for (const name of ['component-timers', 'native-systems', 'native-scheduler']) for (const [field, expected] of Object.entries(baseline.inherited[name])) if (!['player', 'fixture', 'engineJS'].includes(field)) assert.deepEqual(inherited[name][field], expected, name + ':' + field);
for (const sample of inherited['native-frame-sample'].samples) for (const phase of ['end', 'gap']) { assert.equal(sample[phase].v8Entries, 0); assert.equal(sample[phase].promiseReactions, 0); assert.deepEqual(sample[phase].executedFunctions, []); }
assert.equal(inherited['native-frame-sample'].entries.max, 0);
for (const count of inherited['pointer-ingress'].osCounts) { assert.equal(count.entries, 0); assert.equal(count.observed, 1); }
for (const record of inherited['pointer-ingress'].osRecords) assert.deepEqual(record, []);
const cameras = {};
for (const [name, component, director] of [['ON', 'ON', 'ON'], ['OFF', 'OFF', 'OFF'], ['components-only', 'ON', 'OFF']]) {
    const value = cameras[name] = checked('camera-' + name, players[name]), cache = fs.readFileSync(path.join(path.dirname(player(name)), 'CMakeCache.txt'), 'utf8');
    assert.match(cache, /^CMAKE_BUILD_TYPE:STRING=Release$/m); assert.match(cache, new RegExp('^CC_NATIVE_COMPONENT_API:BOOL=' + component + '$', 'm')); assert.match(cache, new RegExp('^CC_NATIVE_DIRECTOR:BOOL=' + director + '$', 'm'));
    for (const field of ['ui', 'renderers', 'composite', 'cameraCanvas']) assert.deepEqual(value[field], baseline.cameras[name][field], name + ':' + field);
}
function treeHash(directory) { const entries = fs.readdirSync(directory, { withFileTypes: true }).map(entry => [entry.name, entry.isDirectory() ? treeHash(path.join(directory, entry.name)) : hash(path.join(directory, entry.name))]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0); return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'); }
const rollback = read('release-rollback'); assert.deepEqual(rollback.launches.map(value => value.option), ['ON', 'OFF', 'ON']); assert.equal(rollback.exportedDataSHA256, treeHash(path.join(directory, 'pipeline-decode-data')));
for (const [index, launch] of rollback.launches.entries()) assert.deepEqual(launch, baseline.rollback.launches[index]);
for (const name of ['ON', 'OFF']) { assert.equal(rollback.players[name], hash(player(name, true))); assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(player(name, true)), 'CMakeCache.txt'), 'utf8').match(/^CMAKE_CXX_FLAGS_RELEASE:STRING=.*$/m)[0], /RECORD_JSB_INVOKING/); }
const logs = {};
for (const [name, markers] of Object.entries({ format: ['clang-format version 12.0.1', 'NATIVE_FORMAT_OK files=4'], regressions: ['PIPELINE_DECODE_REGRESSIONS_OK'] })) {
    const file = path.join(directory, 'pipeline-decode-' + name + '.log'), text = fs.readFileSync(file, 'utf8'); for (const marker of markers) assert.ok(text.includes(marker), name + ':' + marker); logs[name] = hash(file);
}
const regressionLog = fs.readFileSync(path.join(directory, 'pipeline-decode-regressions.log'), 'utf8'); assert.doesNotMatch(regressionLog, /FAILED|AssertionError|FRAME_COVERAGE_ERROR/);
assert.deepEqual([...regressionLog.matchAll(/^PIPELINE_DECODE_REGRESSION ([^\r\n]+)/gm)].map(match => match[1]).sort(), [...Object.keys(inherited), 'camera-ON', 'camera-OFF', 'camera-components-only'].sort());
const cppFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp', helper = 'native/cocos/bindings/manual/NativePipelineInflater.cpp', header = 'native/cocos/bindings/manual/NativePipelineInflater.h', cmake = 'native/CMakeLists.txt';
const nativeFiles = [...new Set([...git('diff', '--name-only', parent, '--', 'native/cocos').split(/\r?\n/), ...git('ls-files', '--others', '--exclude-standard', '--', 'native/cocos').split(/\r?\n/)].filter(Boolean))];
assert.deepEqual(nativeFiles.sort(), [cppFile, helper, header].sort());
assert.equal(git('diff', '--name-only', parent, '--', 'cocos', 'exports', 'pal', 'cc.config.json'), '');
for (const [file, expected] of Object.entries(baseline.sourceHashes)) if (file !== cppFile) assert.equal(hash(file), expected, file);
const additions = file => git('diff', '--unified=0', parent, '--', file).split(/\r?\n/).filter(line => line.startsWith('+') && !line.startsWith('+++')).join('\n');
for (const file of [cppFile, helper, header]) assert.doesNotMatch(file === cppFile ? additions(file) : fs.readFileSync(file, 'utf8'), /defineFunction\(|se::Class::create|unique_ptr|shared_ptr|evalString|compileScript|setBorrowedNode|isManagedComponent/);
assert.equal(fs.readFileSync(cmake, 'utf8').replace(/    cocos\/bindings\/manual\/NativePipelineInflater\.(?:cpp|h)\r?\n/g, '').replace(/\r\n/g, '\n').trimEnd(), git('show', parent + ':' + cmake).replace(/\r\n/g, '\n').trimEnd());
const webFile = 'native/tests/2d-poc/build/richtext-gpu-project/build/web-mobile/cocos-js/cc.js'; assert.equal(hash(webFile), baseline.webEngineJS);
const sourceFiles = [...new Set([...Object.keys(baseline.sourceHashes), cppFile, helper, header, cmake, ...Object.keys(inflater.sourceHashes)])];
const report = { date: '2026-11-28', phase: 74, parent, platform: baseline.platform,
    defaultValidCompressedLayoutNativeGate: true, legacyPaddedBufferCapacityGate: true, legacyNoAdlerVerificationGate: true,
    codecOverrideAndOrderGate: true, passiveGuardNoGetterProbeGate: true, nativeCPPFormatGate: true, noVMCodecDifferentialGate: true,
    actualPipelineInitEngineJSZeroGate: true, richTextConfigDirectorInitEngineJSZeroGate: true, richTextConfigSetPipelineEngineJSZeroGate: true,
    vmRestartGate: true, oldPlayerGate: true, oldBundleGate: true, unchangedBundleGate: true, webUnchangedGate: true,
    noJSBAlgorithmAddedGate: true, noNewPlayerTypesGate: true, noNewInternalEntryPointsGate: true, publicPlayerAPIDelta: [], bindingDelta: [],
    malformedCodecErrorsNativeGate: false, allOverriddenCodecPathsNativeGate: false, fullPipelineNativeGate: false,
    fullRootNativeStateGate: false, fullDirectorNativeStateGate: false, fullPrivateServiceAPINativeGate: false,
    allInternalBindingsHiddenGate: false, wholeFrameGate: false, defaultDirectorEnabled: false, diagnosticOnly: true, performanceComparable: false,
    players, previousPlayer, engineJS, oldEngineJS, probe, adapter, webEngineJS: hash(webFile), predecessor: { file: predecessorFile, sha256: hash(predecessorFile) },
    sourceHashes: Object.fromEntries(sourceFiles.map(file => [file, hash(file)])), testSourceHashes: testSources,
    inflater, direct, calibration, directReductions, diagnosticFunctionAliases, inherited, reducedExecution, cameras, rollback, logs,
    inheritedUnchangedTSChecks: { rerun: false, reason: 'No TS/JSB/Web/config implementation changed; exact source and equal bundle hashes checked', previousLogs: { tsc: baseline.logs.tsc, jest: baseline.logs.jest, engine: baseline.logs.engine, web: baseline.logs.web }, evidence: hash(predecessorFile) },
    inheritedCoreChecks: { rerun: false, reason: 'Existing component/event no-VM core unchanged; new codec no-VM differential rerun separately', previous: baseline.inheritedCoreChecks },
    limitations: ['Current Windows/V8/richtext actual compressed pipeline init executes no non-main.js script. Normal/getter profiles each restart twice. Every VM has 525 scopes: 476 zero-engine scopes and 49 visible residuals (41 malformed inputs, 8 custom environment fallbacks)',
        '514 no-VM differential inputs compare full decoded bytes, logical length and padded backing capacity against the original codec. 473 successes match exactly; all 41 native rejections are legacy errors. Runtime corpus checks the same inputs, capacities, digests and error messages',
        'Default codec uses raw native zlib after legacy header validation, ignores Adler verification as the original default did, and reproduces the old output-buffer growth points. Invalid/unknown streams preserve original errors through the legacy path and remain unsigned',
        'Canonical optimization passively checks complete bundled constructor/decompress source identities, TypedArray constructors/prototypes/methods/length/species and inherited option/constructor fields. Unknown versions, Proxy constructors and custom getters/setters retain their actual behavior. Guard inspection does not invoke getters',
        'The supported decoder identity belongs to this internal bundled codec. Mutation of its private RawInflate prototype or lexical internals through test/private hooks is outside the signed public configuration and is not claimed supported',
        'The decoded buffer getter remains after Factory/init callee lookup; typed buffer getter, set/subarray/species overrides, Number getter, inherited input/options setters/getters, decompressor getter, Proxy/native constructors are exercised. Native constructor without an engine script origin safely falls back',
        'OFF/components-only isolated fallback and codec source are copied unchanged into main.js for semantic comparison. These are not positive engine-zero calibrations; previous native player with the identical bundle provides actual engine-codec positive calibration',
        '132 inherited profiles, three camera configurations and ordinary Release ON/OFF/ON rerun serially. Four C++/header files pass Cocos Native clang-format 12.0.1. TS/Jest/engine/Web checks inherited explicitly because those implementations and bundle bytes are unchanged',
        'No new script type, internal binding, JSB algorithm, smart pointer or C++ serialization. Malformed/custom codec engine fallbacks, Director builder, framework resize, Root/private API/state authority, other diagnostics, optional modules, internal hiding and other platforms/backends remain unsigned; whole-frame/default promotion false'] };
fs.writeFileSync(output, JSON.stringify(report, (name, value) => name === 'scripts' ? value.map(script => ({ url: script.url, functions: script.functions.map(fn => ({ name: functionName(script, fn), ...(functionName(script, fn) !== (fn.functionName ?? fn.name) ? { originalName: fn.functionName ?? fn.name } : {}), count: fn.count ?? fn.ranges[0].count })) })) : value, 2) + '\n');
console.log('PIPELINE_DECODE_VERIFIED', output);
