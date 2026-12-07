'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const [playerArg, dataArg, outputArg, mode, profile] = process.argv.slice(2); assert.ok(playerArg && dataArg && outputArg && ['ON', 'OFF', 'BEFORE', 'OLD'].includes(mode));
assert.ok(profile === undefined || ['--prototype-getter', '--registered-codec', '--registered-codec-getter', '--legacy-codec'].includes(profile));
const getterOverride = profile === '--prototype-getter' || profile === '--registered-codec-getter';
const codecProfile = profile?.includes('codec') ? profile.slice(2) : '';
const player = path.resolve(playerArg), data = path.resolve(dataArg), output = path.resolve(outputArg), restart = mode === 'ON';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = fs.mkdtempSync(path.join(__dirname, 'build/pipeline-decode-')), resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
const bundle=path.join(resources,'src/cocos-js/cc.js'),source=fs.readFileSync(bundle,'utf8');
const fixture = path.join(__dirname, 'pipeline-decode-fixture.js'), entry = path.join(resources, 'main.js'), hook = 'return application.init(cc);'; let main = fs.readFileSync(entry, 'utf8');
const pipelineFile = 'cocos/rendering/custom/index.jsb.ts', pipelineSource = fs.readFileSync(pipelineFile, 'utf8');
const fallback = pipelineSource.slice(pipelineSource.indexOf('function setCustomPipeline ('), pipelineSource.indexOf('const nativePipelineServices ='));
assert.ok(fallback.includes('function completePhaseName')); assert.ok(!fallback.includes('export {'));
const fallbackSource = require('typescript').transpileModule(`function legacyPipelineServices(setup: any) {
const render = setup.namespace, zlib = setup.zlib, customPipelineBuilderMap = setup.builders, forceResizeAllWindows = setup.resize;
const LAYOUT_HEADER_SIZE = 8, INVALID_ID = 0xFFFFFFFF; let _renderModule: any;
${fallback}
return {setBuilder:setCustomPipeline,getBuilder:getCustomPipeline,init,destroy,pass:getPassID,subpass:getSubpassID,phase:getPhaseID,complete:completePhaseName};
}`, { compilerOptions: { target: require('typescript').ScriptTarget.ES2020 } }).outputText;
const codecFile = 'external/compression/zlib.min.js', codecSource = fs.readFileSync(codecFile, 'utf8');
assert.equal(codecSource.split('export default _p;').length, 2);
const codecFixture = 'function fixtureZlib() {\n' + codecSource.replace('export default _p;', 'return _p;') + '\n}\n';
const fixtureSource = fallbackSource + '\n' + codecFixture + fs.readFileSync(fixture, 'utf8');
const { Inflate } = require('../../../external/compression/zlib.min.js').default;
const digest = bytes => { let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return value >>> 0; };
const corpus = require('./pipeline-layout-corpus.cjs')().map(({ bytes, ...label }) => {
    try { const value = new Inflate(new Uint8Array(bytes)).decompress(); return { label, bytes: bytes.toString('base64'), length: value.length, capacity: value.buffer.byteLength, digest: digest(new Uint8Array(value.buffer)) }; }
    catch (error) { return { label, bytes: bytes.toString('base64'), error: { name: error.name, message: error.message } }; }
});
const corpusFile = path.join(resources, 'pipeline-decode-corpus.json'); fs.writeFileSync(corpusFile, JSON.stringify(corpus));
const early = "return System.import('cc').then((cc) => {"; assert.equal(main.split(early).length, 2);
main = main.replace(early, () => [fixtureSource, 'installPipelineDecodeObserver(' + getterOverride + ', ' + JSON.stringify(codecProfile) + ');', early].join('\n'));
assert.equal(main.split(hook).length, 2); const writable = path.join(run, 'writable'); fs.mkdirSync(writable);
fs.writeFileSync(entry, main.replace(hook, () => [fixtureSource, 'jsb.fileUtils.setWritablePath(' + JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');',
    'application.showFPS = false;', 'installPipelineDecodeFixture(cc, ' + JSON.stringify(mode) + ', ' + getterOverride + ');', hook].join('\n')));
const logFile = path.join(run, 'player.log'); console.log('PipelineDecode logs:', logFile); const fd = fs.openSync(logFile, 'w'); let result;
try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true,
    timeout: 120000, env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1' } }); } finally { fs.closeSync(fd); }
if (result.error) throw result.error; assert.equal(result.status, 0, logFile);
const log = fs.readFileSync(logFile, 'utf8'); assert.ok(!/PIPELINE_DECODE_FAILED|FRAME_COVERAGE_ERROR/.test(log), /PIPELINE_DECODE_FAILED[^\r\n]*/.exec(log)?.[0] || logFile);
const samples = [...log.matchAll(/PIPELINE_DECODE (\{.*\})/g)].map(match => JSON.parse(fs.readFileSync(path.join(writable, 'pipeline-decode-restarted.' + JSON.parse(match[1]).id + '.json'), 'utf8'))); assert.equal(samples.length, restart ? 2 : 1);
for (const sample of samples) assert.equal(sample.mode, mode); if (restart) assert.deepEqual(samples[0], samples[1]);
const records = []; let pending = false;
if (process.env.CC_NATIVE_FRAME_COVERAGE === '1') {
    for (const line of log.split(/\r?\n/)) {
        if (!line.startsWith('FRAME_COVERAGE ')) continue; const value = JSON.parse(line.slice('FRAME_COVERAGE '.length));
        if (value.kind === 'callback-before') { assert.equal(pending, false); pending = true; }
        if (value.kind === 'callback-after') { assert.equal(pending, true); records.push({ scripts: value.scripts }); pending = false; }
    }
    assert.equal(pending, false); const names = samples[0].observations; assert.equal(records.length, names.length * samples.length);
    for (const [index, record] of records.entries()) record.operation = names[index % names.length];
}
fs.writeFileSync(output, JSON.stringify({ samples, records, player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), observedEngineJS: hash(bundle), fixture: hash(fixture),
    runner: hash(__filename), corpus: hash(corpusFile), corpusSource: hash(path.join(__dirname, 'pipeline-layout-corpus.cjs')), fallback: crypto.createHash('sha256').update(fallbackSource).digest('hex'), pipelineSource: hash(pipelineFile), getterOverride,
    ...(codecProfile ? { codecProfile } : {}), probe: hash(path.join(__dirname, 'component-perf-probe.h')), diagnosticOnly: true, performanceComparable: false }, null, 2) + '\n');
console.log('Verified PipelineDecode', output);



