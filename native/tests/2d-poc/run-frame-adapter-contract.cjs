'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const crypto = require('node:crypto'), ts = require('typescript'), { spawnSync } = require('node:child_process');
const [binaryArg, outputArg, dataArg] = process.argv.slice(2);
assert.ok(binaryArg && outputArg);
const binary = path.resolve(binaryArg), output = path.resolve(outputArg);
assert.ok(!fs.existsSync(output), 'Preserve earlier evidence'); fs.mkdirSync(output, { recursive: true });
const file = path.resolve(__dirname, '../../../cocos/scene-graph/component.jsb.ts');
const source = fs.readFileSync(file, 'utf8'), start = source.indexOf('    const dispatch =', source.indexOf('if (nativeFrames) {'));
const end = source.indexOf('    if (!jsb.Node._installComponentFrames(', start);
assert.ok(start > 0 && end > start);
const events = /const enum FrameHook \{[^}]+\}/.exec(source)[0];
const probe = `try { (function () {
    const check = (v, label) => { if (!v) throw Error(label); };
    const original = Symbol('original query'), reported = Symbol('reporter failure');
    const reports = []; let reportFails = false, queryFails = true, lateReads = 0, updates = 0, lates = 0;
    const legacyCC = { _throw(value) { reports.push(value); if (reportFails) throw reported; } };
    ${events}
    ${source.slice(start, end)}
    jsb.Node._installComponentActivation(() => true);
    jsb.Node._installComponentFrames(dispatch, dispatch.invokeBatch);
    function mount(name) {
        const owner = new jsb.Node(name), receiver = jsb.Node._createScriptComponent(name, 0);
        Object.defineProperty(receiver, 'internalUpdate', { get() { if (queryFails) throw original; return function () { check(this === receiver, 'update receiver'); ++updates; }; } });
        Object.defineProperty(receiver, 'internalLateUpdate', { get() { ++lateReads; return function () { check(this === receiver, 'late receiver'); ++lates; }; } });
        check(owner._mountComponent(receiver, 16 | 32), 'mount actual frame receiver'); return owner;
    }
    const first = mount('reported query');
    check(jsb.Node._componentActivation(first, true, false) && reports[0] === original && lateReads === 0, 'reported query keeps original Symbol and stops later getters');
    const second = mount('failed reporter'); reportFails = true;
    let caught; try { jsb.Node._componentActivation(second, true, false); } catch (e) { caught = e; }
    check(caught === reported && reports[1] === original && lateReads === 0, 'reporter original Symbol reaches caller');
    queryFails = reportFails = false;
    jsb.Node._componentActivation(second, false, false);
    check(jsb.Node._componentActivation(second, true, false), 'query recovery');
    const third = mount('batch peer'); check(jsb.Node._componentActivation(third, true, false), 'batch peer activation');
    jsb.Node._componentFramePhase(8); jsb.Node._componentFramePhase(16, 0.1); jsb.Node._componentFramePhase(32, 0.1);
    check(updates === 2 && lates === 2, 'actual thin batch preserves callback identity and ordering');
    jsb.Node._componentFramePhase(0);
    console.log('FRAME_ADAPTER_CONTRACT_OK originalSymbol=true reporterSymbol=true noLaterGetter=true batchReceivers=2');
    return 'OK';
})(); } catch (e) { console.log('FRAME_ADAPTER_CONTRACT_FAILED ' + String(e.stack || e)); throw e; }`;
const compiled = ts.transpileModule(probe, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }).outputText;
const probeFile = path.join(output, 'actual-frame-dispatch.js'); fs.writeFileSync(probeFile, compiled);
let executable = binary, cwd = path.resolve(__dirname, '../../..'), args = ['--component-activation-protocol', probeFile];
if (dataArg) {
    cwd = path.join(output, 'player'); fs.mkdirSync(cwd);
    fs.cpSync(path.resolve(dataArg), path.join(cwd, 'Resources'), { recursive: true });
    for (const name of fs.readdirSync(path.dirname(binary))) if (name.endsWith('.dll') || name === path.basename(binary)) fs.copyFileSync(path.join(path.dirname(binary), name), path.join(cwd, name));
    executable = path.join(cwd, path.basename(binary)); args = [];
    fs.writeFileSync(path.join(cwd, 'Resources/main.js'), compiled + '\nconsole.log("FRAME_ADAPTER_PROBE_DONE"); __exit();\n');
}
const samples = [];
for (let i = 0; i < (dataArg ? 2 : 1); ++i) {
    const log = path.join(output, 'player-' + i + '.log'), fd = fs.openSync(log, 'w'); let result;
    try { result = spawnSync(executable, args, { cwd, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 30000 }); } finally { fs.closeSync(fd); }
    if (result.error) throw result.error;
    assert.equal(result.status, 0, log); assert.match(fs.readFileSync(log, 'utf8'), /FRAME_ADAPTER_CONTRACT_OK/);
    samples.push({ exitCode: result.status, log });
}
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ source: file, sourceSHA256: hash(source), probeSHA256: hash(compiled), binarySHA256: hash(fs.readFileSync(binary)), backend: dataArg ? 'V8 Director ON, fresh processes' : 'V8 generic se, Director OFF', samples, actualProductionDispatcher: true }, null, 2) + '\n');
console.log('FRAME_ADAPTER_CONTRACT_VERIFIED ' + output);
