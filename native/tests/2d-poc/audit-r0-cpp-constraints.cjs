#!/usr/bin/env node
'use strict';

// R0 inventory only: this does not replace preprocessing, AST or compile gates.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const output = path.resolve(root, process.argv[2] || 'docs/acceptance/native-r0-20261201/cpp-constraints-inventory.json');
const tracked = execFileSync('git', ['ls-files', '-z', '--', 'native'], { cwd: root, encoding: 'utf8' })
    .split('\0').filter(Boolean).sort();
const generatedRoot = 'native/build/generated/cocos/bindings/auto';
const localGenerated = fs.existsSync(path.join(root, generatedRoot))
    ? fs.readdirSync(path.join(root, generatedRoot)).filter(file => /\.(?:h|cpp)$/.test(file)).map(file => `${generatedRoot}/${file}`).sort()
    : [];
const candidates = [...new Set([...tracked, ...localGenerated])].sort();

function scope(file) {
    if (file.startsWith(`${generatedRoot}/`)) return 'local-generated-unverified';
    if (/^native\/(external|vendor)\//.test(file)) return 'third-party';
    if (/\/editor-support\/dragonbones\//.test(file) || /\/protobuf-lite\//.test(file) || /\/tetgen\.(?:h|cpp)$/.test(file)) return 'embedded-third-party';
    if (/^native\/tests\//.test(file)) return 'tests';
    if (/\/bindings\/auto\//.test(file)) return 'tracked-generated';
    if (/\/bindings\/jswrapper\/(v8|jsvm|jsvm-v8-backend|napi|sm|jsc)\//.test(file)) return 'script-backend';
    if (/\/bindings\/jswrapper\//.test(file)) return 'script-common';
    if (/\/bindings\//.test(file)) return 'binding';
    if (/^native\/tools\//.test(file)) return 'tools-and-generator';
    return 'engine';
}

function maskNonCode(source) {
    // Preserve offsets/newlines, including C++ raw literals containing embedded JS.
    return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|(?:u8|u|U|L)?R"([^\s()\\]{0,16})\([\s\S]*?\)\1"|(?:u8|u|U|L)?"(?:\\[\s\S]|[^"\\])*"|(?:u8|u|U|L)?'(?:\\[\s\S]|[^'\\\r\n])*'/g,
        value => value.replace(/[^\r\n]/g, ' '));
}

const patterns = {
    rtti: /\b(?:dynamic_cast|typeid|type_index|type_info|bad_cast|bad_typeid)\b/g,
    'cpp-exception': /\b(?:try|catch|throw|exception_ptr|current_exception|rethrow_exception|make_exception_ptr|uncaught_exception|uncaught_exceptions|throw_with_nested|rethrow_if_nested)\b/g,
    'std-smart-pointer': /\b(?:unique_ptr|shared_ptr|weak_ptr|auto_ptr|make_unique|make_shared|allocate_shared|make_unique_for_overwrite|make_shared_for_overwrite|allocate_shared_for_overwrite|enable_shared_from_this|static_pointer_cast|dynamic_pointer_cast|const_pointer_cast|reinterpret_pointer_cast|bad_weak_ptr)\b/g,
    'intrusive-pointer': /\bIntrusivePtr\b/g,
};
const files = [];
const summary = {};
const buildFlags = [];
const localBuildObservations = [];
for (const file of ['native/build/CMakeCache.txt', 'native/build/cocos_engine.vcxproj']) {
    const absolute = path.join(root, file);
    if (!fs.existsSync(absolute)) continue;
    const source = fs.readFileSync(absolute, 'utf8');
    const relevant = source.split('\n').flatMap((line, index) =>
        /^(?:CMAKE_CXX_FLAGS[^:]*:|CMAKE_GENERATOR[^:]*:)/.test(line) || /<(?:RuntimeTypeInfo|ExceptionHandling)>/.test(line)
            ? [{ line: index + 1, text: line.trim() }] : []);
    localBuildObservations.push({ file, sha256: crypto.createHash('sha256').update(source).digest('hex'),
        provenance: 'Existing workspace configuration; not rebuilt or validated against current source.', relevant });
}
let scannedCppFiles = 0;
for (const file of candidates) {
    const isCpp = /\.(?:h|hpp|hh|hxx|c|cc|cpp|cxx|mm|inl|ipp|i|swg)$/.test(file);
    const isBuild = /(?:CMakeLists\.txt|\.cmake|\.vcxproj|\.props|\.mk|\.xcconfig)$/.test(file);
    if (!isCpp && !isBuild) continue;
    const absolute = path.join(root, file);
    if (!fs.statSync(absolute).isFile()) continue;
    const source = fs.readFileSync(absolute, 'utf8');
    const lines = source.split('\n');
    if (isBuild) {
        lines.forEach((line, index) => {
            if (/(?:-f(?:no-)?(?:rtti|exceptions)\b|\/GR-?\b|\/EH[a-z-]*\b|CXX_(?:RTTI|EXCEPTIONS))/.test(line)) {
                buildFlags.push({ file, line: index + 1, text: line.trim() });
            }
        });
    }
    if (!isCpp) continue;
    ++scannedCppFiles;
    const codeLines = maskNonCode(source).split('\n');
    const hits = [];
    codeLines.forEach((line, index) => {
        for (const [category, pattern] of Object.entries(patterns)) {
            pattern.lastIndex = 0;
            for (const match of line.matchAll(pattern)) {
                const prefix = line.slice(0, match.index);
                const qualification = /(?:\b([A-Za-z_]\w*)\s*::\s*)$/.exec(prefix)?.[1];
                const actualCategory = category === 'cpp-exception' && prefix.endsWith('@') ? 'objective-c-exception-review' : category;
                hits.push({ category: actualCategory, token: match[0], line: index + 1, column: match.index + 1,
                    ...(category === 'std-smart-pointer' ? { qualification: qualification || 'unqualified-review' } : {}),
                    text: lines[index].trim() });
            }
        }
    });
    if (!hits.length) continue;
    const bucket = scope(file);
    const counts = {};
    for (const hit of hits) counts[hit.category] = (counts[hit.category] || 0) + 1;
    for (const [category, count] of Object.entries(counts)) {
        const entry = (summary[bucket] ||= {})[category] ||= { occurrences: 0, files: 0 };
        entry.occurrences += count;
        ++entry.files;
    }
    files.push({ file, scope: bucket, sha256: crypto.createHash('sha256').update(source).digest('hex'), counts, hits });
}
const report = {
    schemaVersion: 1,
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    method: 'Tracked native C/C++/SWIG lexical candidates plus existing local generated bindings; comments and string/raw literals masked. All preprocessor branches retained. No macro expansion, include closure, type resolution or compile validation. Objective-C @try/@catch are classified separately.',
    exclusions: ['Untracked/ignored builds other than the explicitly listed generated directory', 'External/submodule contents not tracked by this repository', 'Web/TS/JS sources'],
    localGenerated: { directory: generatedRoot, files: localGenerated.length, provenance: 'Existing workspace files only; not regenerated; source/config/toolchain freshness unverified; cannot serve as R3 acceptance.' },
    policy: { intrusivePtr: 'preferred for RefCounted subclasses; required for Node component storage', stdSmartPointers: 'allowed for appropriate ownership; no shared_ptr for RefCounted subclasses; no blanket replacement of non-RefCounted owners', cppRtti: 'forbidden', cppExceptions: 'forbidden', jsExceptions: 'preserve original value via backend-neutral result contract' },
    scannedCppFiles, matchedFiles: files.length, summary, buildFlags, localBuildObservations, files,
};
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ output: path.relative(root, output), sourceCommit: report.sourceCommit, scannedCppFiles, matchedFiles: files.length, summary, buildFlags }, null, 2));
