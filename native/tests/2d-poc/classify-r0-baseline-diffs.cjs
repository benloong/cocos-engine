'use strict';
// Classifies the first-difference records saved by verify-frame-runtime-cohort for the R0 baseline.
// Usage: node classify-r0-baseline-diffs.cjs <cohort-verification.json> [output.json]
const fs = require('fs');

const [input, output] = process.argv.slice(2);
if (!input) {
    console.error('usage: node classify-r0-baseline-diffs.cjs <cohort-verification.json> [output.json]');
    process.exit(2);
}

const audit = JSON.parse(fs.readFileSync(input, 'utf8')).audit;
const POSITIVE_CALIBRATIONS = new Set(['sdk', 'unknown']);

// Bundler rename: the same function with a numeric `$N` suffix.
const isRename = (a, b) => typeof a === 'string' && typeof b === 'string' && a !== b && b.replace(/\$\d+$/, '') === a.replace(/\$\d+$/, '');

function classify(diff) {
    if (POSITIVE_CALIBRATIONS.has(diff.name)) return 'positive-calibration';
    if (!('current' in diff)) return 'previous-only-engine-work';
    if (/\.functions\.\d+\.name$/.test(diff.path) && isRename(diff.previous, diff.current)) return 'bundle-rename';
    if (/\.functions\.\d+\.name$/.test(diff.path)) return 'function-changed';
    if (/\.count(s)?(\.\d+)?$/.test(diff.path)) return 'count-changed';
    return 'other';
}

const groups = {};
for (const diff of audit.engineDifferences) {
    const kind = classify(diff);
    const group = groups[kind] || (groups[kind] = { count: 0, configurations: {}, samples: [] });
    group.count++;
    group.configurations[diff.name] = (group.configurations[diff.name] || 0) + 1;
    if (group.samples.length < 6) group.samples.push(diff);
}

const report = {
    input,
    engineDifferenceCount: audit.engineDifferences.length,
    behaviorDifferences: audit.behaviorDifferences,
    lazyVariationCount: audit.lazyVariations.length,
    classes: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, { count: v.count, configurations: v.configurations, samples: v.samples }])),
};

if (output) fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
for (const [kind, group] of Object.entries(groups)) console.log(`${kind}: ${group.count} (${Object.keys(group.configurations).length} configurations)`);
