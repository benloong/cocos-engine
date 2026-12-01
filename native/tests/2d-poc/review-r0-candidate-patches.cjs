'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const parser = require('@babel/parser');
const root = path.resolve(__dirname, '../../..');
process.chdir(root);
const directory = path.resolve(process.argv[2] || 'native/tests/2d-poc/build/native-director-stage3/r0-candidate-baseline-20261201');
assert.ok(directory.startsWith(path.join(__dirname, 'build') + path.sep));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const nativeFile = 'native/cocos/bindings/manual/NativeNodeRuntime.cpp';
const bytes = fs.readFileSync(nativeFile);
assert.equal(hash(bytes), hash(execFileSync('git', ['show', 'bc6ce7775a:' + nativeFile])));
const source = bytes.toString('utf8');
const table = /GEOMETRY_SCRIPTS\[\]\{([\s\S]*?)\};/.exec(source)[1];
const pairs = [...table.matchAll(/\{(\d+), UINT64_C\((0x\w+)\)\}/g)].map(row => [Number(row[1]), row[2]]);
const previous = execFileSync('git', ['show', '3e8525a580:' + nativeFile], { encoding: 'utf8' });
const begin = previous.indexOf('    if (length == 2542977');
const old = previous.slice(begin, previous.indexOf('    const auto begin = text.find(', begin));
const lengths = [...old.matchAll(/length == (\d+)/g)].map(row => Number(row[1]));
const hashes = [...old.matchAll(/sdkHash == UINT64_C\((0x\w+)\)/g)].map(row => row[1]);
assert.equal(pairs.length, 21);
assert.equal(lengths.length, 19);
assert.deepEqual(pairs.slice(0, 19), lengths.map((length, index) => [length, hashes[index]]));
const omit = new Set(['start', 'end', 'loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);
function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.keys(value).filter(key => !omit.has(key)).sort().map(key => [key, canonical(value[key])]));
}
const snapshots = [path.join(__dirname, 'build/native-director-stage3/graphics-public-api/engine/cc.js'),
    path.join(directory, 'engine/cc.js'), path.join(directory, 'no-jit-engine/cc.js')].map(file => {
    const data = fs.readFileSync(file);
    const dependencies = {};
    const pending = [parser.parse(data.toString('utf8'))];
    while (pending.length) {
        const node = pending.pop();
        if (!node || typeof node !== 'object') continue;
        if (['FunctionDeclaration', 'VariableDeclarator'].includes(node.type) && /^(clamp|nextPow2|transform_extent_m4|vec3Dot|aabbPlane|spherePlane|mathAbs)(\$.*)?$/.test(node.id?.name)) {
            assert.ok(!Object.hasOwn(dependencies, node.id.name), 'Ambiguous dependency name');
            dependencies[node.id.name] = hash(JSON.stringify(canonical(node)));
        }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) pending.push(...value);
            else if (value && typeof value === 'object') pending.push(value);
        }
    }
    assert.ok(Object.keys(dependencies).length >= 12);
    return { file, sha256: hash(data), ...require('./verify-native-sdk-fingerprint.cjs').fingerprint(data), dependencies };
});
assert.deepEqual(snapshots[1].dependencies, snapshots[0].dependencies);
assert.deepEqual(snapshots[2].dependencies, snapshots[0].dependencies);
const formatter = path.join(__dirname, 'build/clang-format-12/clang_format/data/bin/clang-format.exe');
const diff = execFileSync('git', ['diff', '3e8525a580', '--unified=0', '--', nativeFile], { encoding: 'utf8' });
const ranges = [...diff.matchAll(/^@@ .*?\+(\d+)(?:,(\d+))? @@/gm)].filter(row => row[2] !== '0')
    .map(row => '--lines=' + row[1] + ':' + (Number(row[1]) + Number(row[2] || 1) - 1));
const replacements = execFileSync(formatter, ['--style=file', '--output-replacements-xml', ...ranges, nativeFile], { encoding: 'utf8', windowsHide: true });
assert.ok(!/<replacement /.test(replacements), 'Candidate formatting requires review.');
const formatVersion = execFileSync(formatter, ['--version'], { encoding: 'utf8', windowsHide: true });
assert.match(formatVersion, /clang-format version 12\.0\.1/);
fs.writeFileSync(path.join(directory, 'format-check.log'), formatVersion + 'PASS changed C++ ranges; no source rewrite\n');
const report = { sourceCommit: git('rev-parse', 'HEAD'), candidate: 'bc6ce7775a', nativeFile, nativeSHA256: hash(bytes),
    productDiffFromCandidate: git('diff', 'bc6ce7775a', 'HEAD', '--name-only', '--', 'native/cocos', 'cocos', 'exports', 'pal', 'cc.config.json'),
    registryEntries: pairs.length, preservedEntries: lengths.length, addedPairs: pairs.slice(19), sdk: snapshots,
    dependencyCount: Object.keys(snapshots[0].dependencies).length,
    dependencyLimit: 'Selected helper declaration ASTs only; not a proof of all lexical dependencies, module bindings or semantic equivalence of the entire bundle.',
    format: 'See format-check.log; no C++ source edited.',
    tools: { node: process.version, parser: require('@babel/parser/package.json').version, ccbuild: JSON.parse(fs.readFileSync('node_modules/@cocos/ccbuild/package.json')).version },
    lockfiles: ['package-lock.json', 'native/package-lock.json', 'native/external-config.json'].map(file => ({ file, sha256: hash(fs.readFileSync(file)) })),
    verifier: { file: path.relative(root, __filename), sha256: hash(fs.readFileSync(__filename)) },
    acceptedAsFinalArchitecture: false };
fs.writeFileSync(path.join(directory, 'candidate-review.json'), JSON.stringify(report, null, 2) + '\n');
console.log('R0_CANDIDATE_REVIEWED ' + JSON.stringify({ preservedPairs: lengths.length, addedPairs: pairs.slice(19), sameSelectedHelperASTs: report.dependencyCount }));
