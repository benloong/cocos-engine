'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const [player, data, output] = process.argv.slice(2);
assert.ok(player && data && output, 'Expected player, SDK data and fresh PoC output directory');
const out = path.resolve(output);
assert.ok(out.startsWith(path.join(__dirname, 'build') + path.sep));
fs.mkdirSync(out);
const instrumented = path.join(out, 'data');
fs.cpSync(data, instrumented, { recursive: true });
const main = path.join(instrumented, 'main.js');
const source = fs.readFileSync(main, 'utf8');
const beforeSDK = "return System.import('cc').then((cc) => {";
assert.equal(source.split(beforeSDK).length, 2);
// Intercept the SWIG entry before node.jsb binds its private packet. Only the
// borrowed receiver in this case has the fixture's Symbol in its first slot.
fs.writeFileSync(main, source.replace(beforeSDK, () => `
    const generated = jsb.Node._findComponents;
    if (typeof generated !== 'function') throw Error('Missing generated query');
    jsb.Node._findComponents = function (...args) {
        const result = Reflect.apply(generated, this, args);
        const input = args[1];
        const view = Object.getOwnPropertyDescriptor(input, '_components')?.value;
        if (Array.isArray(view) && typeof view[0] === 'symbol') {
            const first = args.length === 3;
            const exact = first ? result[0] === view[1] : result === undefined && args[3][0] === view[1];
            console.log('R3_GENERATED_QUERY ' + JSON.stringify({ first, exact }));
        }
        return result;
    };
    ${beforeSDK}`));

const run = path.join(out, 'run');
execFileSync(process.execPath, [path.join(__dirname, 'run-ccobject-lifecycle-baseline.cjs'),
    'native', run, path.resolve(player), instrumented, '--extension=ccobject-component-query-fixture.js',
    '--case=component-query-borrowed-values'], { stdio: 'inherit' });
const report = JSON.parse(fs.readFileSync(path.join(run, 'results.json')));
assert.ok(report.completed && !report.executionFailed);
const [sample] = report.cases;
assert.deepEqual(sample.states, { single: true, many: true });
const log = fs.readFileSync(sample.process.log, 'utf8');
const calls = [...log.matchAll(/R3_GENERATED_QUERY (\{[^\r\n]*\})/g)].map(match => JSON.parse(match[1]));
assert.deepEqual(calls, [{ first: true, exact: true }, { first: false, exact: true }]);
console.log(JSON.stringify({ source: report.sourceCommit, player: report.player.sha256, sdk: report.engine.sha256, calls }));
