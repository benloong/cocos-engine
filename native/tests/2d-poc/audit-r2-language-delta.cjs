'use strict';

// Run audit-r0-cpp-constraints.cjs on a clean checkout first. The R0 inventory
// masks comments and embedded JS. This pass locates its hits in the Git diff.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const [inventoryFile, outputFile] = process.argv.slice(2);
if (!inventoryFile || !outputFile) {
    throw new Error('Usage: node audit-r2-language-delta.cjs <R0 inventory.json> <output.json>');
}
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024 });
const baseline = git('rev-parse', 'd0a2554f5').trim();
const source = git('rev-parse', 'HEAD').trim();
const inventory = read(inventoryFile);
assert.equal(inventory.sourceCommit, source, 'Regenerate the inventory at HEAD');
assert.equal(git('diff', 'HEAD', '--name-only', '--', 'native').trim(), '', 'Verify committed native sources');

function changedFiles(revision) {
    const files = new Map();
    const patch = git('diff', '--no-ext-diff', '--no-color', '--find-renames', '--unified=0', baseline, revision, '--', 'native');
    let oldPath;
    let ranges;
    for (const line of patch.split('\n')) {
        if (line.startsWith('diff --git ')) {
            oldPath = undefined;
            ranges = undefined;
        } else if (line.startsWith('--- a/')) {
            oldPath = line.slice(6);
        } else if (line.startsWith('+++ b/')) {
            ranges = [];
            files.set(line.slice(6), { oldPath, ranges });
        } else if (line.startsWith('@@ ')) {
            const [, old, removed, next, added] = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
            if (ranges) ranges.push({ old: Number(old), removed: Number(removed ?? 1), next: Number(next), added: Number(added ?? 1) });
        }
    }
    return files;
}

function baselineLine(change, line) {
    let offset = 0;
    for (const { next, removed, added } of change?.ranges ?? []) {
        // A deletion-only hunk starts *after* the indicated new line.
        if (line < next || (!added && line === next)) break;
        if (line < next + added) return null;
        offset += removed - added;
    }
    return line + offset;
}

const blobs = new Map();
function linesAt(revision, file) {
    const key = revision + ':' + file;
    if (!blobs.has(key)) blobs.set(key, git('show', key).split(/\r?\n/));
    return blobs.get(key);
}

const evidenceFile = 'docs/acceptance/native-r2-20261202/diagnostic-type-dependencies.json';
const previous = read(path.join(root, evidenceFile));
const historical = changedFiles(previous.source);
const formerDiagnostics = previous.strict.diagnostics.map((diagnostic) => {
    const [, file, position, code] = /^(.*)\((\d+)\) (C\d+)$/.exec(diagnostic);
    const line = Number(position);
    const change = historical.get(file);
    const originalLine = baselineLine(change, line);
    const text = linesAt(previous.source, file)[line - 1];
    if (originalLine !== null) {
        assert.equal(text, linesAt(baseline, change?.oldPath ?? file)[originalLine - 1], diagnostic);
    }
    return { file, line, code, baselineLine: originalLine, text: text.trim() };
});

const current = changedFiles(source);
const candidates = [];
for (const { file, scope, hits } of inventory.files) {
    const change = current.get(file);
    if (!change) continue;
    for (const hit of hits) {
        if (hit.category !== 'rtti' && hit.category !== 'cpp-exception') continue;
        if (baselineLine(change, hit.line) !== null) continue;
        assert.equal(linesAt(source, file)[hit.line - 1].trim(), hit.text, file);
        candidates.push({ file, scope, line: hit.line, token: hit.token, text: hit.text });
    }
}
const report = {
    baseline, source, historicalBuildSource: previous.source, historicalBuildEvidence: evidenceFile,
    formerDiagnostics, candidates,
    scope: 'Changed tracked native sources and SWIG inputs. Changed lines are lexical candidates for ownership and semantic review. Historical compiler locations map to identical baseline lines or changed lines. Neither list covers all macro and template instantiations.',
};
fs.writeFileSync(outputFile, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ historicalSites: formerDiagnostics.length,
    identicalBaselineLines: formerDiagnostics.filter((site) => site.baselineLine !== null).length, changedTokens: candidates.length }));
