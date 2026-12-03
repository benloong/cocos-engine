'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const [player, data, output, mode = 'slots'] = process.argv.slice(2);
assert.ok(player && data && output, 'Expected player, SDK data and fresh PoC output directory');
assert.ok(['slots', 'tree', 'owned'].includes(mode));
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
const intercept = mode === 'owned' ? `
    const generated = jsb.Node._findComponent;
    jsb.Node._findComponent = function (...args) {
        if (args.length !== 3 || !['owned-sprite-query', 'miss'].includes(args[1]?.name) || args[2] !== n2d.Sprite) {
            return Reflect.apply(generated, this, args);
        }
        const operations = args[0];
        let descriptors = 0, captures = 0;
        args[0] = { ...operations,
            describe(...input) { ++descriptors; return operations.describe(...input); },
            capture(...input) { ++captures; return operations.capture(...input); },
        };
        try { return Reflect.apply(generated, this, args); }
        finally { console.log('R3_OWNED_QUERY ' + JSON.stringify([args[1].name, descriptors, captures])); }
    };` : mode === 'tree' ? `
    for (const name of ['_findComponent', '_findComponents', '_findChildComponent', '_findChildComponents']) {
        const generated = jsb.Node[name];
        if (typeof generated !== 'function') throw Error('Missing generated ' + name);
        jsb.Node[name] = function (...args) {
            const result = Reflect.apply(generated, this, args);
            if (name === '_findComponent' && args.length === 4) {
                console.log('R3_FIRST_RESULT ' + JSON.stringify([args[0].arity, args[1].length, typeof result[0]]));
            }
            if (args.length === 5 && args[3].name === 'root') {
                console.log('R3_QUERY_PUBLIC ' + JSON.stringify([name, args[1]]));
            }
            if (name.startsWith('_findChild') && args[1][0]?.name === 'child') {
                console.log('R3_QUERY_TREE ' + name);
            }
            return result;
        };
    }` : `
    for (const name of ['_findComponent', '_findComponents']) {
      const generated = jsb.Node[name];
      if (typeof generated !== 'function') throw Error('Missing generated ' + name);
      jsb.Node[name] = function (...args) {
        const result = Reflect.apply(generated, this, args);
        if (args.length === 5 || (name === '_findComponent' && args.length === 4)) return result;
        const input = args[1];
        const view = Object.getOwnPropertyDescriptor(input, '_components')?.value;
        if (Array.isArray(view) && typeof view[0] === 'symbol') {
            const first = name === '_findComponent';
            const exact = first ? result[0] === view[1] : result === undefined && args[3][0] === view[1];
            console.log('R3_GENERATED_QUERY ' + JSON.stringify({ first, exact }));
        }
        return result;
      };
    }`;
fs.writeFileSync(main, source.replace(beforeSDK, () => intercept + '\n' + beforeSDK));

const run = path.join(out, 'run');
execFileSync(process.execPath, [path.join(__dirname, 'run-ccobject-lifecycle-baseline.cjs'),
    'native', run, path.resolve(player), instrumented,
    '--extension=' + (mode === 'owned' ? 'ccobject-owned-sprite-query-fixture.js' : 'ccobject-component-query-fixture.js'),
    '--case=' + ({ owned: 'owned-sprite-query', tree: 'component-query-inheritance', slots: 'component-query-borrowed-values' }[mode])], { stdio: 'inherit' });
const report = JSON.parse(fs.readFileSync(path.join(run, 'results.json')));
assert.ok(report.completed && !report.executionFailed);
const [sample] = report.cases;
const log = fs.readFileSync(sample.process.log, 'utf8');
let calls;
if (mode === 'owned') {
    assert.ok(Object.values(sample.states).every(value => value === true));
    calls = [...log.matchAll(/R3_OWNED_QUERY (\[[^\r\n]*\])/g)].map(match => JSON.parse(match[1]));
    assert.equal(calls.length, 10);
    for (const i of [0, 1, 2, 4, 9]) assert.ok(calls[i][1] > 0 && calls[i][2] === 0, JSON.stringify(calls));
    for (const i of [3, 5, 6, 7, 8]) assert.ok(calls[i][2] > 0, JSON.stringify(calls));
    assert.equal(calls[7][1], 0, 'Proxy lookup must skip descriptor inspection');
} else if (mode === 'tree') {
    assert.deepEqual(sample.states.subtree, ['first', 'second', 'child', 'grandchild', 'sibling']);
    assert.equal(sample.states.firstChild, true);
    const list = [...log.matchAll(/R3_QUERY_PUBLIC (\[[^\r\n]*\])/g)].map(match => JSON.parse(match[1]));
    const tree = [...log.matchAll(/R3_QUERY_TREE (\w+)/g)].map(match => match[1]);
    for (const method of ['_findComponent', '_findComponents']) {
        for (const descendants of [true, false]) assert.ok(list.some(([name, child]) => name === method && child === descendants));
    }
    assert.ok(tree.includes('_findChildComponent') && tree.includes('_findChildComponents'));
    const returns = [...log.matchAll(/R3_FIRST_RESULT (\[[^\r\n]*\])/g)].map(match => JSON.parse(match[1]));
    for (const arity of [1, 2]) assert.ok(returns.some(([count, length, type]) => count === arity && length === arity && type === 'function'));
    calls = { list, tree, returns };
} else {
    assert.deepEqual(sample.states, { single: true, many: true });
    calls = [...log.matchAll(/R3_GENERATED_QUERY (\{[^\r\n]*\})/g)].map(match => JSON.parse(match[1]));
    assert.deepEqual(calls, [{ first: true, exact: true }, { first: false, exact: true }]);
}
console.log(JSON.stringify({ source: report.sourceCommit, player: report.player.sha256, sdk: report.engine.sha256, calls }));
