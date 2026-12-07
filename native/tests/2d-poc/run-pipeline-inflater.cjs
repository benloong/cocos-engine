'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Inflate } = require('../../../external/compression/zlib.min.js').default;
const createCorpus = require('./pipeline-layout-corpus.cjs');
assert.equal(process.platform, 'win32'); const [output] = process.argv.slice(2); assert.ok(output);
const build = fs.mkdtempSync(path.join(__dirname, 'build/pipeline-inflater-')), root = path.resolve(__dirname, '../../..');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files = ['native/cocos/renderer/pipeline/custom/NativePipelineInflater.cpp', 'native/cocos/renderer/pipeline/custom/NativePipelineInflater.h', 'native/tests/2d-poc/native-pipeline-inflater-test.cpp', 'native/tests/2d-poc/pipeline-layout-corpus.cjs', 'native/tests/2d-poc/run-pipeline-inflater.cjs', 'external/compression/zlib.min.js'];
const compile = path.join(build, 'compile.cmd'), executable = path.join(build, 'driver.exe'), compileLog = path.join(build, 'compile.log');
fs.writeFileSync(compile, '@echo off\r\ncall "C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat" >nul\r\nif errorlevel 1 exit /b 1\r\ncl /nologo /EHsc /std:c++17 /O2 /MD /I "' + path.join(root, 'native/cocos') + '" /I "' + path.join(root, 'native/external/win64/include/zlib') + '" "' + path.join(root, files[0]) + '" "' + path.join(root, files[2]) + '" /Fo:./ /Fe:"' + executable + '" /link "' + path.join(root, 'native/external/win64/libs/zlib.lib') + '"\r\n');
const compiled = spawnSync('cmd.exe', ['/d', '/c', compile], { encoding: 'utf8', windowsHide: true, cwd: build });
fs.writeFileSync(compileLog, String(compiled.stdout) + String(compiled.stderr)); if (compiled.error) throw compiled.error; assert.equal(compiled.status, 0, compileLog);
const cases = createCorpus(), input = Buffer.concat(cases.flatMap(value => { const header = Buffer.alloc(4); header.writeUInt32LE(value.bytes.length); return [header, value.bytes]; }));
const result = spawnSync(executable, [], { input, maxBuffer: 512 * 1024 * 1024, windowsHide: true }); if (result.error) throw result.error; assert.equal(result.status, 0, String(result.stderr));
let offset = 0, native = 0, fallback = 0;
const records = [];
for (const value of cases) {
    const ok = result.stdout.readUInt32LE(offset), length = result.stdout.readUInt32LE(offset + 4), capacity = result.stdout.readUInt32LE(offset + 8); offset += 12;
    let legacy, error; try { legacy = new Inflate(new Uint8Array(value.bytes)).decompress(); } catch (caught) { error = caught; }
    const label = { ...value, bytes: undefined };
    if (ok) {
        assert.ok(!error, JSON.stringify(label)); const bytes = result.stdout.subarray(offset, offset + capacity); offset += capacity;
        assert.equal(length, legacy.length, JSON.stringify(label)); assert.equal(capacity, legacy.buffer.byteLength, JSON.stringify(label)); assert.deepEqual(bytes, Buffer.from(legacy.buffer), JSON.stringify(label)); ++native;
    } else ++fallback;
    records.push({ ...label, inputSHA256: crypto.createHash('sha256').update(value.bytes).digest('hex'), native: Boolean(ok), length: ok ? length : undefined,
        capacity: ok ? capacity : undefined, legacyError: error ? { name: error.name, message: error.message } : undefined });
}
assert.equal(offset, result.stdout.length); assert.equal(cases.length, 514); assert.equal(native, 473); assert.equal(fallback, 41);
fs.writeFileSync(output, JSON.stringify({ cases: cases.length, native, fallback, records, noVM: true, sourceHashes: Object.fromEntries(files.map(file => [file, hash(path.join(root, file))])), executable: hash(executable), compileLog: hash(compileLog) }, null, 2) + '\n');
console.log('PIPELINE_INFLATER_VERIFIED', output);
