// Usage: node run-frame-baseline.cjs <instrumented-player.exe> <exported-data> <output.json> [scenario]
// For P4 use --component-scheduler (ON) or --component-scheduler-reference (OFF).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

function summarize(log) {
    const frames = new Map();
    let current = 0;
    let start;
    let inventory;
    let result;
    for (const line of log.split(/\r?\n/)) {
        let m;
        if ((m = /^FRAME_TRACE begin (\d+)/.exec(line))) {
            current = Number(m[1]);
            frames.set(current, { id: current, targets: [], gapTargets: [], dispatch: [], gapDispatch: [] });
        } else if ((m = /^FRAME_TRACE (end|gap) (\d+) (\d+) (\d+)/.exec(line))) {
            const frame = frames.get(Number(m[2]));
            if (frame) frame[m[1]] = { v8Entries: Number(m[3]), promiseReactions: Number(m[4]) };
        } else if ((m = /^FRAME_TRACE dispatch (\d+) (frame|gap) (.*)/.exec(line))) {
            const frame = frames.get(Number(m[1]));
            if (frame) frame[m[2] === 'frame' ? 'dispatch' : 'gapDispatch'].push(m[3]);
        } else if ((m = /^FRAME_TRACE call (\d+) (frame|gap) (.*)/.exec(line))) {
            const frame = frames.get(Number(m[1]));
            if (frame) frame[m[2] === 'frame' ? 'targets' : 'gapTargets'].push(m[3]);
        } else if (line.includes('FRAME_BASELINE_ARMED')) {
            assert.equal(start, undefined, 'duplicate fixture start');
            start = current + 1;
        } else if ((m = /FRAME_BASELINE_INVENTORY (\{.*\})/.exec(line))) {
            inventory = JSON.parse(m[1]);
        } else if ((m = /FRAME_BASELINE_RESULT (\{.*\})/.exec(line))) {
            result = JSON.parse(m[1]);
        }
    }
    assert.ok(start && inventory && result, 'missing native frames or fixture markers');
    assert.deepEqual(inventory.components, [], 'expected empty running scene');
    assert.deepEqual(result.callbacks, [['director.once', 65], ['promise.then', 65]]);
    assert.equal(result.variants.length, 1, 'unstable stage order');
    const [{ order, count }] = result.variants;
    assert.equal(count, 71);
    const samples = Array.from({ length: count }, (_, i) => {
        const frame = frames.get(start + i);
        assert.ok(frame?.end && frame.gap, 'incomplete frame or following gap');
        assert.ok(frame.end.v8Entries > 0 && frame.targets.length > 0, 'missing native observation');
        assert.equal(frame.dispatch.filter(name => name === 'gameTick').length, 1, 'expected one legacy gameTick');
        return { ...frame, scenario: i < 60 ? 'empty' : i === 60 ? 'listener-and-promise' : 'empty-after' };
    });
    assert.ok(samples[60].end.promiseReactions + samples[60].gap.promiseReactions > 0, 'VM missed the calibration reaction');
    for (const marker of ['startPhase', 'updatePhase', 'lateUpdatePhase', 'Root.frameMove']) {
        assert.ok(order.includes(marker), 'missing ' + marker);
    }
    const betweenFrameEvents = [...frames.values()].filter(frame => frame.gapDispatch.length)
        .map(frame => ({ id: frame.id, dispatch: frame.gapDispatch, targets: frame.gapTargets, counters: frame.gap }));
    return { inventory, stageOrder: order, callbacks: result.callbacks, betweenFrameEvents, samples };
}

function summarizeNativeSample(log, builtinSample) {
    const frames = new Map();
    let current, start, stop, calibration, result;
    for (const line of log.split(/\r?\n/)) {
        let m;
        if ((m = /^FRAME_TRACE begin (\d+)/.exec(line))) {
            current = Number(m[1]);
            frames.set(current, { id: current, targets: [], dispatch: [], gapTargets: [], gapDispatch: [] });
        } else if ((m = /^FRAME_TRACE (end|gap) (\d+) (\d+) (\d+)/.exec(line))) {
            const frame = frames.get(Number(m[2]));
            if (frame) frame[m[1]] = { v8Entries: Number(m[3]), promiseReactions: Number(m[4]) };
        } else if ((m = /^FRAME_TRACE (call|dispatch) (\d+) (frame|gap) (.*)/.exec(line))) {
            const frame = frames.get(Number(m[2]));
            if (frame) frame[m[1] === 'call' ? (m[3] === 'frame' ? 'targets' : 'gapTargets')
                : (m[3] === 'frame' ? 'dispatch' : 'gapDispatch')].push(m[4]);
        } else if (line.includes('FRAME_SAMPLE_ARMED')) start = current + 1;
        else if (line.includes('FRAME_SAMPLE_STEADY_END')) stop = current;
        else if (line.includes('FRAME_SAMPLE_CALIBRATION')) calibration = current;
        else if ((m = /FRAME_SAMPLE_RESULT (\{.*\})/.exec(line))) result = JSON.parse(m[1]);
    }
    assert.ok(start && stop && calibration && result, 'missing automatic frame sample markers');
    if (!builtinSample) assert.equal(result.components, 0);
    assert.ok(stop - start >= 60 && result.completedFrames >= 60, 'not enough completed steady frames');
    assert.deepEqual(result.callbacks, [['listener', 0], ['promise', 1]]);
    const samples = Array.from({ length: builtinSample ? stop - start : 60 }, (_, i) => frames.get(start + i));
    const after = [...Array(10)].map((_, i) => frames.get(calibration + i + 1));
    for (const frame of [...samples, frames.get(calibration), ...after]) {
        assert.ok(frame?.end && frame.gap, 'incomplete frame or following gap');
        assert.equal(frame.dispatch.filter(name => name === 'gameTick').length, result.native ? 0 : 1);
    }
    const calibrated = frames.get(calibration);
    assert.ok(calibrated.end.promiseReactions + calibrated.gap.promiseReactions > 0, 'missing Promise calibration');
    const entries = samples.map(frame => frame.end.v8Entries + frame.gap.v8Entries);
    return { ...result, entries: { min: Math.min(...entries), max: Math.max(...entries) },
        samples, calibration: calibrated, after };
}

async function main() {
    const [player, data, output] = process.argv.slice(2, 5).map(p => path.resolve(p));
    assert.ok(player && data && output, 'expected player, exported data and output path');
    const scenario = process.argv.slice(5);
    const desktopInputDiagnostic = scenario[0] === '--native-desktop-input-diagnostic';
    const desktopResizeNotify = scenario[0] === '--native-desktop-resize-notify';
    const desktopKeyboard = scenario[0] === '--native-desktop-keyboard';
    const desktopInput = scenario[0] === '--native-desktop-input' || desktopInputDiagnostic || desktopResizeNotify || desktopKeyboard;
    const nativeComponentTimers = scenario[0] === '--component-timers';
    const builtinShrink = scenario[0] === '--native-builtin-shrink-sample';
    const builtinResize = scenario[0] === '--native-builtin-resize-sample';
    const builtinSample = builtinResize || builtinShrink || scenario[0] === '--native-builtin-frame-sample';
    const coverage = desktopInput || nativeComponentTimers || builtinSample || process.env.CC_NATIVE_FRAME_COVERAGE === '1';
    const nativeSample = builtinSample || ['--native-frame-sample', '--native-frame-sample-reference'].includes(scenario[0]);
    const nodeEvents = ['--node-events', '--node-events-reference'].includes(scenario[0]);
    const componentTimers = ['--component-timers', '--component-timers-reference'].includes(scenario[0]);
    const scheduler = ['--native-scheduler', '--native-scheduler-reference'].includes(scenario[0]);
    const systems = ['--native-systems', '--native-systems-reference'].includes(scenario[0]);
    const nodeTransforms = ['--node-transforms', '--node-transforms-reference'].includes(scenario[0]);
    const widgets = ['--widgets', '--widgets-reference'].includes(scenario[0]);
    const builtinDriver = scenario[0] === '--native-builtin-driver';
    const driverScenario = builtinDriver || ['--native-driver', '--native-driver-reference'].includes(scenario[0]);
    const directorScenario = driverScenario || ['--native-director', '--native-director-reference'].includes(scenario[0]);
    const cameraCanvas = ['--camera-canvas', '--camera-canvas-reference'].includes(scenario[0]);
    const composite = cameraCanvas || ['--composite-components', '--composite-components-reference'].includes(scenario[0]);
    const renderers = composite || ['--renderer-components', '--renderer-components-reference'].includes(scenario[0]);
    const ui = renderers || ['--ui-components', '--ui-components-reference'].includes(scenario[0]);
    const nativeDestruction = ['--component-destruction', '--ui-components', '--renderer-components', '--composite-components', '--camera-canvas'].includes(scenario[0]);
    const destruction = ui || ['--component-destruction', '--component-destruction-reference'].includes(scenario[0]);
    const frames = ['--component-scheduler', '--component-scheduler-reference'].includes(scenario[0]);
    const frameDispatch = scenario[0] === '--component-frame-dispatch';
    const activation = scenario[0] === '--component-activation' || scenario[0] === '--component-scheduler';
    const componentAPI = activation || scenario[0] === '--component-api';
    const lifecycle = frames || componentAPI || scenario[0] === '--component-lifecycle';
    assert.ok(!scenario.length || ((desktopInput || lifecycle || frameDispatch || destruction || directorScenario || nativeSample || nodeEvents || nodeTransforms || widgets || systems || scheduler || componentTimers) && scenario.length === 1), 'unexpected fixture option');
    const build = path.join(__dirname, 'build');
    fs.mkdirSync(build, { recursive: true });
    const run = fs.mkdtempSync(path.join(build, 'frame-baseline-'));
    const resources = path.join(run, 'Resources');
    const sourceDir = path.dirname(player);
    const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    for (const name of fs.readdirSync(sourceDir)) {
        if (/\.dll$/i.test(name) || name === path.basename(player)) {
            fs.copyFileSync(path.join(sourceDir, name), path.join(run, name));
        }
    }
    fs.cpSync(data, resources, { recursive: true });
    const prefab = path.join(__dirname, 'fixtures/component-lifecycle.prefab');
    if (lifecycle) fs.copyFileSync(prefab, path.join(resources, path.basename(prefab)));
    const entry = path.join(resources, 'main.js');
    const hook = 'return application.init(cc);';
    const original = fs.readFileSync(entry, 'utf8');
    assert.equal(original.split(hook).length, 2, 'expected one application.init hook');
    const fixture = path.join(__dirname, desktopInput ? 'native-desktop-input-fixture.js' : builtinSample ? 'native-builtin-frame-fixture.js' : frameDispatch ? 'component-frame-fixture.js' : widgets ? 'native-widget-fixture.js' : componentTimers ? 'native-component-timers-fixture.js' : scheduler ? 'native-scheduler-fixture.js' : systems ? 'native-systems-fixture.js' : nodeTransforms ? 'native-node-transforms-fixture.js' : nodeEvents ? 'native-node-events-fixture.js' : nativeSample ? 'native-frame-sample-fixture.js' : driverScenario ? 'native-driver-fixture.js' : directorScenario ? 'native-director-fixture.js' : destruction ? 'component-destruction-fixture.js' : lifecycle ? 'component-lifecycle-fixture.js' : 'frame-baseline-fixture.js');
    const uiFixture = path.join(__dirname, 'component-ui-fixture.js');
    const rendererFixture = path.join(__dirname, 'component-renderer-fixture.js');
    const compositeFixture = path.join(__dirname, 'component-composite-fixture.js');
    const frameFixture = path.join(__dirname, 'component-frame-fixture.js');
    const cameraFixture = path.join(__dirname, 'component-camera-canvas-fixture.js');
    const install = desktopInput ? 'installNativeDesktopInput' : builtinSample ? 'installNativeBuiltinFrameSample' : frameDispatch ? 'installComponentFrameDispatchProbe' : widgets ? 'installNativeWidgetsFixture' : componentTimers ? 'installNativeComponentTimers' : scheduler ? 'installNativeScheduler' : systems ? 'installNativeSystems' : nodeTransforms ? 'installNativeNodeTransforms' : nodeEvents ? 'installNativeNodeEvents' : nativeSample ? 'installNativeFrameSample' : driverScenario ? 'installNativeDriver' : directorScenario ? 'installNativeDirector' : destruction ? 'installComponentDestruction' : lifecycle ? 'installComponentLifecycle' : 'installFrameBaseline';
    const writable = path.join(run, 'writable');
    fs.mkdirSync(writable);
    fs.writeFileSync(entry, original.replace(hook, () =>
        (cameraCanvas ? fs.readFileSync(cameraFixture, 'utf8') + '\n' : '') +
        (composite ? fs.readFileSync(compositeFixture, 'utf8') + '\n' : '') + (renderers ? fs.readFileSync(rendererFixture, 'utf8') + '\n' : '') + (ui ? fs.readFileSync(uiFixture, 'utf8') + '\n' : '') + (frames ? fs.readFileSync(frameFixture, 'utf8') + '\n' : '') + fs.readFileSync(fixture, 'utf8') + '\njsb.fileUtils.setWritablePath(' +
        JSON.stringify(writable.replaceAll('\\', '/') + '/') + ');\napplication.showFPS = false;\n' + install + '(cc, ' + (desktopResizeNotify || componentAPI || nativeDestruction || builtinDriver || ['--widgets', '--native-director', '--native-driver', '--native-frame-sample', '--node-events', '--node-transforms', '--native-systems', '--native-scheduler', '--component-timers'].includes(scenario[0])) + ', ' + (nativeSample ? coverage : activation) + ', ' + frames + ', ' + (builtinShrink || builtinDriver) + ', ' + builtinResize + ', ' + desktopKeyboard + ');\n' + hook));
    const logfile = path.join(run, 'player.log');
    const fd = fs.openSync(logfile, 'w');
    console.log('Raw trace:', logfile);
    let code;
    try {
        const proc = spawn(path.join(run, path.basename(player)), [], {
            cwd: run, windowsHide: true, stdio: ['ignore', fd, fd],
            env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '1', CC_NATIVE_FRAME_COVERAGE: coverage ? '1' : '0' },
        });
        const timeout = setTimeout(() => proc.kill(), 120000);
        try {
            code = await new Promise((resolve, reject) => {
                proc.once('error', reject);
                proc.once('exit', resolve);
            });
        } finally {
            clearTimeout(timeout);
        }
    } finally {
        fs.closeSync(fd);
    }
    assert.equal(code, 0, 'player did not exit normally, see ' + logfile);
    const log = fs.readFileSync(logfile, 'utf8');
    if (coverage) assert.doesNotMatch(log, /FRAME_COVERAGE_ERROR/);
    else assert.doesNotMatch(log, /FRAME_COVERAGE /, 'execution observer unexpectedly enabled');
    if (desktopInput) {
        const result = require('./verify-native-desktop-input.cjs')(log, desktopResizeNotify, desktopKeyboard);
        fs.writeFileSync(output, JSON.stringify({ ...result, diagnosticOnly: desktopInputDiagnostic,
            resizeNotificationTest: desktopResizeNotify,
            player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        const failures = Object.entries(result.checks).filter(([name, passed]) =>
            !passed && (!(desktopInputDiagnostic || desktopResizeNotify) || name !== 'zeroResizeGapVM')).map(([name]) => name);
        assert.deepEqual(failures, [], 'desktop input gate failed, see ' + output);
        if (desktopResizeNotify) console.log('Verified Windows resize notification', output);
        else console.log(desktopInputDiagnostic ? 'Measured Windows desktop input and resize' : 'Verified Windows desktop input and resize', output);
        return;
    }
    if (frameDispatch) {
        const samples = [...log.matchAll(/COMPONENT_FRAMES (\{[^\r\n]*\})/g)];
        assert.equal(samples.length, 2, 'missing checks after VM restart');
        const checks = verifyFrameChecks(samples[0][0], true);
        assert.deepEqual(verifyFrameChecks(samples[1][0], true), checks);
        const dispatch = [];
        const queries = [];
        let scope;
        for (const line of log.split(/\r?\n/)) {
            const marker = /COMPONENT_FRAME_(DISPATCH|QUERY)_SCOPE (\S+)/.exec(line);
            if (marker) scope = { kind: marker[1], name: marker[2] };
            if (line.startsWith('FRAME_COVERAGE ') && scope) {
                const event = JSON.parse(line.slice('FRAME_COVERAGE '.length));
                if (event.kind === 'callback-after') {
                    if (scope.kind === 'DISPATCH') dispatch.push({ phase: scope.name, scripts: event.scripts });
                    else queries.push({ scenario: scope.name, scripts: event.scripts });
                    scope = undefined;
                }
            }
        }
        if (coverage) {
            assert.deepEqual(dispatch.map(row => row.phase), ['start', 'update', 'lateUpdate', 'start', 'update', 'lateUpdate']);
            assert.deepEqual(queries.map(row => row.scenario), ['reported-error', 'retry', 'reported-error', 'retry']);
        }
        fs.writeFileSync(output, JSON.stringify({ checks, dispatch, queries, sessions: samples.length, player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), logFile: logfile }, null, 2) + '\n');
        console.log('Verified frame dispatch', output);
        return;
    }
    if (widgets) {
        const checkedLog = log.replace(/NATIVE_WIDGETS_REJECT_BEGIN[\s\S]*?NATIVE_WIDGETS_REJECT_END/g, section =>
            section.replace(/^.*\[ERROR\]: \[SE_ERROR\][^\r\n]*Invoking function \([0-9a-f]+\) failed!\r?\n[^\r\n]*\[ERROR\] Failed to invoke (?:js_cc_Node__dispatchComponentAddition_static|dispatchComponentClassMethod)\r?$/gim, ''));
        assert.doesNotMatch(checkedLog, /NATIVE_WIDGETS_FAILED|\[ERROR\]/);
        const runs = [...log.matchAll(/NATIVE_WIDGETS (\{[^\r\n]+\})/g)].map(match => JSON.parse(match[1]));
        assert.equal(runs.length, scenario[0] === '--widgets' ? 2 : 1, 'missing Widget VM result');
        for (const run of runs) {
            assert.match(run.numericFile, /^widget-numeric-[01]\.json$/);
            run.numeric = JSON.parse(fs.readFileSync(path.join(writable, run.numericFile), 'utf8'));
            assert.equal(run.numeric.length, run.numericCases);
        }
        const result = runs[runs.length - 1];
        assert.equal(result.native, scenario[0] === '--widgets');
        if (runs.length === 2) {
            const strip = ({ restarted, numericFile, ...value }) => value;
            assert.deepEqual(strip(runs[0]), strip(runs[1]), 'Widget changed across VM restart');
        }
        result.vmRuns = runs.length;
        fs.writeFileSync(output, JSON.stringify({ ...result, player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(resources, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        console.log('Verified widgets', output);
        return;
    }
    if (nodeEvents || nodeTransforms || systems || scheduler || componentTimers) {
        let diagnostics = log;
        if (scenario[0] === '--native-systems') {
            let expectedTickFailure = false;
            diagnostics = log.split(/\r?\n/).filter(line => {
                if (line.endsWith('NATIVE_SYSTEMS_EXPECTED_TICK_FAILURE_BEGIN')) expectedTickFailure = true;
                if (line.endsWith('NATIVE_SYSTEMS_EXPECTED_TICK_FAILURE_END')) expectedTickFailure = false;
                if (expectedTickFailure && line.endsWith('[ERROR]: E/ [ERROR] Failed to invoke js_cc_Director_tick')) {
                    expectedTickFailure = false;
                    return false;
                }
                return true;
            }).join('\n');
        }
        assert.doesNotMatch(diagnostics, /NATIVE_COMPONENT_TIMERS_FAILED|NATIVE_SCHEDULER_FAILED|NATIVE_SYSTEMS_FAILED|NATIVE_NODE_EVENTS_FAILED|NATIVE_NODE_TRANSFORMS_FAILED|\[ERROR\]/);
        const marker = componentTimers ? 'NATIVE_COMPONENT_TIMERS' : scheduler ? 'NATIVE_SCHEDULER' : systems ? 'NATIVE_SYSTEMS' : nodeTransforms ? 'NATIVE_NODE_TRANSFORMS' : 'NATIVE_NODE_EVENTS';
        const result = JSON.parse(new RegExp(marker + ' (\\{.*\\})').exec(log)?.[1] || 'null');
        assert.ok(result, 'missing node scenario result');
        assert.equal(result.native, ['--node-events', '--node-transforms', '--native-systems', '--native-scheduler', '--component-timers'].includes(scenario[0]));
        if (nativeComponentTimers) {
            const expected = ['disable', 'enable', 'changedKey', 'userHooks', 'replacementDisable',
                'replacementEnable', 'assignedHook', 'getterHook'];
            const timerCoverage = [];
            let operation;
            let started = false;
            for (const line of log.split(/\r?\n/)) {
                const marker = /COMPONENT_TIMER_SCOPE (\S+)/.exec(line);
                if (marker) {
                    assert.equal(operation, undefined, 'previous timer scope is incomplete');
                    operation = marker[1];
                    continue;
                }
                if (!operation || !line.startsWith('FRAME_COVERAGE ')) continue;
                const event = JSON.parse(line.slice('FRAME_COVERAGE '.length));
                if (event.kind === 'callback-before') {
                    assert.equal(started, false, 'timer scope has nested checkpoints');
                    started = true;
                }
                if (event.kind !== 'callback-after') continue;
                assert.ok(started, 'timer scope is missing its initial checkpoint');
                assert.ok(event.scripts.length, 'timer scope is missing its fixture functions');
                for (const script of event.scripts) {
                    assert.equal(script.url, 'main.js', operation + ' executed engine JS');
                }
                const executed = event.scripts.flatMap(script => script.functions)
                    .filter(fn => fn.ranges[0].count).map(fn => fn.functionName);
                assert.ok(executed.includes('measure'), operation + ' did not measure timer activity');
                if (operation === 'userHooks') {
                    assert.ok(executed.includes('onEnable') && executed.includes('onDisable'), 'missing user lifecycle hook coverage');
                }
                if (operation === 'getterHook') {
                    assert.ok(executed.includes('get update'), 'missing user getter coverage');
                }
                timerCoverage.push({ operation, scripts: event.scripts });
                started = false;
                operation = undefined;
            }
            assert.equal(operation, undefined, 'last timer scope is incomplete');
            assert.deepEqual(timerCoverage.map(scope => scope.operation), expected);
            assert.deepEqual(Object.keys(result.counters), expected);
            result.timerCoverage = timerCoverage;
        }
        fs.writeFileSync(output, JSON.stringify({ ...result, player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        console.log(componentTimers ? 'Verified native component timers' : scheduler ? 'Verified native scheduler' : systems ? 'Verified native systems' : nodeTransforms ? 'Verified native node transforms' : 'Verified native node events', output);
        return;
    }
    if (nativeSample) {
        assert.doesNotMatch(log, /\[ERROR\]/);
        const result = summarizeNativeSample(log, builtinSample);
        if (builtinSample) {
            const phases = [];
            let phase;
            let started = false;
            for (const line of log.split(/\r?\n/)) {
                const marker = /FRAME_PREPARATION_SCOPE (\S+)/.exec(line);
                if (marker) {
                    assert.equal(phase, undefined);
                    phase = marker[1];
                    continue;
                }
                if (!phase || !line.startsWith('FRAME_COVERAGE ')) continue;
                const { kind, scripts } = JSON.parse(line.slice('FRAME_COVERAGE '.length));
                if (kind === 'callback-before') {
                    assert.equal(started, false);
                    started = true;
                } else if (kind === 'callback-after') {
                    assert.ok(started && scripts.some(script => script.url === 'main.js'));
                    const engineJSInvocations = scripts.filter(script => script.url !== 'main.js')
                        .reduce((n, script) => n + script.functions.reduce((sum, fn) => sum + fn.ranges[0].count, 0), 0);
                    const vmEntries = result.preparationEntries[phase];
                    assert.ok(Number.isInteger(vmEntries) && vmEntries >= 0);
                    phases.push({ phase, vmEntries, engineJSInvocations });
                    started = false;
                    phase = undefined;
                }
            }
            assert.deepEqual(phases.map(row => row.phase), ['loading', 'instantiation', 'switch']);
            result.preparation = phases;
        }
        if (coverage) require('./frame-execution-coverage.cjs')(log, result, data, fs.readFileSync(entry, 'utf8'));
        assert.equal(result.native, builtinSample || scenario[0] === '--native-frame-sample');
        fs.writeFileSync(output, JSON.stringify({ ...result, player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        if (builtinSample) {
            assert.equal(result.components, 4);
            assert.deepEqual(result.renderCameraEnds, [true], 'one-shot render event delivered to the expected camera');
            const { active, nativeTypes, types, before, after, background, switched } = result.rendering;
            assert.ok(active && nativeTypes, 'expected active Native components');
            assert.equal(switched, true, 'expected a committed switch between two nonempty scenes');
            assert.deepEqual(types, ['cc.Camera', 'cc.Graphics', 'cc.RenderRoot2D', 'cc.UITransform']);
            assert.deepEqual(before, [255, 0, 0, 255], 'initial Graphics pixel');
            assert.deepEqual(after, [0, 255, 0, 255], 'Graphics pixel changed during measured frames');
            assert.deepEqual(background, [0, 0, 0, 255], 'background pixel');
            if (builtinResize) {
                assert.deepEqual(result.rendering.targetSize, [48, 24], 'expected a resized offscreen target');
                assert.deepEqual(result.entries, { min: 0, max: 0 }, 'offscreen resize entered the VM');
            }
            if (builtinShrink) {
                assert.equal(result.pool.before, 40, 'expected expanded Native pool before the steady sample');
                assert.ok(result.pool.after >= 10 && result.pool.after < result.pool.before, 'Native pool did not shrink during automatic frames');
                assert.deepEqual(result.entries, { min: 0, max: 0 }, 'Native shrink sample entered the VM');
            }
            for (const frame of [...result.samples, ...result.after]) {
                for (const interval of [frame.end, frame.gap]) {
                    assert.deepEqual(interval.executedFunctions, [], 'script executed in a pure builtin frame');
                    assert.equal(interval.promiseReactions, 0, 'Promise reaction in a pure builtin frame');
                }
            }
        }
        console.log('Verified automatic frame sample', output);
        return;
    }
    if (directorScenario) {
        assert.doesNotMatch(log, /NATIVE_DIRECTOR_FAILED|NATIVE_DRIVER_FAILED|\[ERROR\]/);
        const match = (driverScenario ? /NATIVE_DRIVER (\{.*\})/ : /NATIVE_DIRECTOR (\{.*\})/).exec(log);
        assert.ok(match, 'missing native Director result');
        const result = JSON.parse(match[1]);
        assert.equal(result.native, builtinDriver || ['--native-director', '--native-driver'].includes(scenario[0]));
        fs.writeFileSync(output, JSON.stringify({ ...result, player: hash(player), fixture: hash(fixture),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        console.log('Verified native Director', output);
        return;
    }
    if (destruction) {
        assert.ok(!log.includes('P5_STALE_RECEIVER'), 'old VM receiver invoked on shutdown');
        const result = JSON.parse(/COMPONENT_DESTRUCTION (\{.*\})/.exec(log)?.[1] || 'null');
        assert.ok(result, /COMPONENT_DESTRUCTION_FAILED [^\n]+/.exec(log)?.[0] || 'missing destruction result');
        assert.equal(result.restarted, nativeDestruction);
        if (ui) {
            const samples = [...log.matchAll(/COMPONENT_UI (\{.*\})/g)].map(hit => JSON.parse(hit[1]));
            assert.equal(samples.length, nativeDestruction ? 2 : 1, 'missing UI results');
            for (const sample of samples) assert.equal(sample.native, nativeDestruction);
            result.ui = samples;
            result.uiFixture = hash(uiFixture);
        }
        if (renderers) {
            const samples = [...log.matchAll(/COMPONENT_RENDERERS (\{.*\})/g)].map(hit => JSON.parse(hit[1]));
            assert.equal(samples.length, nativeDestruction ? 2 : 1, 'missing renderer results');
            if (nativeDestruction) assert.deepEqual(samples[0], samples[1], 'renderer output changed across VM restart');
            const objects = [['P6 Graphics', 6], ['BundledTTFLabel', 5], ['LegacyBitmapLabel', 5], ['LabelAtlasDigits', 5]];
            const lifecycle = [2, 4, 64, 4, 64]; // load, enable, disable, enable, disable
            for (const [name, type] of objects) {
                const trace = new RegExp('COMPONENT_NATIVE ' + name + ' (\\d+) \\d+ [01] [01] type=' + type + '\\b', 'g');
                const hooks = Array.from(log.matchAll(trace), match => Number(match[1]));
                assert.deepEqual(hooks, nativeDestruction ? lifecycle.concat(lifecycle) : [], name + ' native lifecycle');
            }
            result.renderers = samples;
            result.rendererFixture = hash(rendererFixture);
        }
        if (cameraCanvas) {
            result.cameraCanvas = [...log.matchAll(/COMPONENT_CAMERA_CANVAS (\{.*\})/g)].map(hit => JSON.parse(hit[1]));
            assert.equal(result.cameraCanvas.length, nativeDestruction ? 2 : 1);
            if (nativeDestruction) assert.deepEqual(result.cameraCanvas[0], result.cameraCanvas[1]);
            const toggles = [2, 4, 64, 4, 64, 4, 64];
            for (const [node, id, expected] of [['P6 camera', 10, toggles], ['P6 canvas', 9, toggles],
                ['P6 canvas', 11, [1, ...toggles]]]) {
                const trace = new RegExp('COMPONENT_NATIVE ' + node + ' (\\d+) \\d+ [01] [01] type=' + id + '\\b', 'g');
                assert.deepEqual(Array.from(log.matchAll(trace), match => Number(match[1])),
                    nativeDestruction ? expected.concat(expected) : [], node + ' type ' + id + ' lifecycle');
            }
            result.cameraFixture = hash(cameraFixture);
        }
        if (composite) {
            const samples = [...log.matchAll(/COMPONENT_COMPOSITE (\{.*\})/g)].map(hit => JSON.parse(hit[1]));
            assert.equal(samples.length, nativeDestruction ? 2 : 1);
            if (nativeDestruction) assert.deepEqual(samples[0], samples[1], 'composite output after restart');
            for (const [node, type, hooks] of [
                ['P6 composite stencil', 7, [2, 4, 64, 4, 64, 4, 64]],
                ['P6 composite text', 8, [2, 4, 64, 4, 64]],
            ]) {
                const trace = new RegExp('COMPONENT_NATIVE ' + node + ' (\\d+) \\d+ [01] [01] type=' + type + '\\b', 'g');
                assert.deepEqual(Array.from(log.matchAll(trace), m => Number(m[1])),
                    nativeDestruction ? hooks.concat(hooks) : [], node + ' native hook order');
            }
            result.composite = samples;
            result.compositeFixture = hash(compositeFixture);
        }
        const errors = [...log.matchAll(/\[ERROR\]: JS: ([^\r\n]+)/g)].map(match => match[1]);
        assert.deepEqual(errors, result.restarted ? Array(2).fill('Error: intentional P5 destroy exception') : []);
        if (coverage) {
            const sessions = [...log.matchAll(/^FRAME_COVERAGE \{"kind":"gap","frame":0,/gm)].length;
            assert.equal(sessions, result.restarted ? 2 : 1, 'coverage session not rebuilt after VM restart');
            assert.equal([...log.matchAll(/^FRAME_TRACE begin 1\r?$/gm)].length, sessions);
            result.executionObserverSessions = sessions;
            if (ui) result.layoutExecution = require('./layout-execution-coverage.cjs')(log, result);
        }
        fs.writeFileSync(output, JSON.stringify({ ...result, fixture: hash(fixture), player: hash(player),
            engineJS: hash(path.join(data, 'src/cocos-js/cc.js')) }, null, 2) + '\n');
        console.log('Verified destruction', output);
        return;
    }
    const report = lifecycle ? require('./verify-component-lifecycle.cjs')(log, componentAPI, activation) : summarize(log);
    const hashes = { player: hash(player), engineJS: hash(path.join(data, 'src/cocos-js/cc.js')), fixture: hash(fixture) };
    if (frames) {
        report.frames = verifyFrameChecks(log, activation);
        hashes.frameFixture = hash(frameFixture);
    }
    if (lifecycle) hashes.prefab = hash(prefab);
    fs.writeFileSync(output, JSON.stringify({ platform: 'Windows x64 / V8', hashes, ...report }, null, 2) + '\n');
    console.log('Verified', lifecycle ? 'component lifecycle' : report.samples.length + ' frames', output);
}
function verifyFrameChecks(log, activation) {
    const checks = JSON.parse(/COMPONENT_FRAMES (\{.*\})/.exec(log)?.[1] || 'null');
    assert.ok(checks, 'missing frame scheduler results');
    const required = ['paused', 'orderedPhases', 'deltaAndReceiver', 'replacedAndContinued', 'reset', 'startOnce',
        'deferredStart', 'nextUpdate', 'directorReset'];
    if (activation) required.push('scriptRunMutations', 'timerRegistration', 'frameHookDispatch', 'frameHookQuery', 'lifecycleGetters');
    for (const name of required) assert.equal(checks[name], true, name);
    return checks;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
