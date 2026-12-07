'use strict';
const assert = require('node:assert/strict');

module.exports = function verifyNativeDesktopInput(log, observeResizeNotification, observeKeyboard) {
    const frames = new Map();
    const actions = new Map();
    let current;
    for (const line of log.split(/\r?\n/)) {
        let match;
        if ((match = /^FRAME_TRACE begin (\d+)$/.exec(line))) {
            current = Number(match[1]);
            frames.set(current, { end: { dispatch: [] }, gap: { dispatch: [] } });
        } else if ((match = /^FRAME_TRACE (end|gap) (\d+) (\d+) (\d+)$/.exec(line)) && frames.has(Number(match[2]))) {
            const interval = frames.get(Number(match[2]))[match[1]];
            interval.vmEntries = Number(match[3]);
            interval.promiseReactions = Number(match[4]);
        } else if ((match = /^FRAME_TRACE dispatch (\d+) (frame|gap) (.*)$/.exec(line)) && frames.has(Number(match[1]))) {
            frames.get(Number(match[1]))[match[2] === 'frame' ? 'end' : 'gap'].dispatch.push(match[3]);
        } else if (line.startsWith('FRAME_COVERAGE ')) {
            const { kind, frame, scripts } = JSON.parse(line.slice('FRAME_COVERAGE '.length));
            const interval = frames.get(frame)?.[kind];
            if (!interval) continue;
            assert.equal(interval.scripts, undefined, 'duplicate execution coverage');
            interval.scripts = scripts.flatMap(script => script.functions.map(fn =>
                ({ url: script.url, name: fn.functionName, count: fn.ranges[0].count })));
        } else if ((match = /R6_DESKTOP_BEGIN ([\w-]+)$/.exec(line))) {
            assert.ok(current && frames.get(current).end.scripts && !actions.has(match[1]), 'expected a unique action between frames');
            actions.set(match[1], { first: current });
        } else if ((match = /R6_DESKTOP_SENT ([\w-]+) 1 (\d+) (\d+)$/.exec(line))) {
            actions.get(match[1]).client = [Number(match[2]), Number(match[3])];
        } else if ((match = /R6_DESKTOP_END ([\w-]+)$/.exec(line))) {
            actions.get(match[1]).last = current - 1;
        }
    }
    const parts = Array.from(log.matchAll(/R6_DESKTOP_RESULT_PART ([^\r\n]*)/g), match => match[1]);
    const result = JSON.parse(parts.join('') || /R6_DESKTOP_RESULT (\{.*\})/.exec(log)?.[1] || 'null');
    assert.ok(result, /R6_DESKTOP_FAILED [^\r\n]+/.exec(log)?.[0] || 'missing desktop observations');
    const touchActions = ['touch-start', 'touch-move', 'touch-end', 'touch-restart', 'touch-cancel'];
    const keyboardActions = observeKeyboard ? ['key-press', 'key-repeat', 'key-release'] : [];
    assert.deepEqual([...actions.keys()], ['press', 'release', 'resize', ...(observeResizeNotification ? [] : touchActions), ...keyboardActions]);
    const counts = intervals => ['end', 'gap'].map(kind => {
        const rows = intervals.filter(interval => interval.kind === kind);
        const functions = rows.flatMap(row => row.scripts);
        return { kind: kind === 'end' ? 'frame' : 'gap', intervals: rows.length,
            vmEntries: rows.reduce((sum, row) => sum + row.vmEntries, 0),
            engineJSInvocations: functions.filter(fn => fn.url !== 'main.js').reduce((sum, fn) => sum + fn.count, 0),
            testJSInvocations: functions.filter(fn => fn.url === 'main.js').reduce((sum, fn) => sum + fn.count, 0),
            promiseReactions: rows.reduce((sum, row) => sum + row.promiseReactions, 0),
            dispatch: [...new Set(rows.flatMap(row => row.dispatch))],
            scripts: [...new Set(rows.flatMap(row => row.scripts.map(fn => fn.url + ' ' + fn.name)))],
        };
    });
    result.actions = Object.fromEntries([...actions].map(([name, { first, last, client }]) => {
        assert.ok(client && last - first >= 9, 'missing an OS action or its settling frames: ' + name);
        const intervals = [];
        for (let id = first; id <= last; ++id) {
            for (const kind of id === first ? ['gap'] : ['end', 'gap']) {
                const interval = frames.get(id)?.[kind];
                assert.ok(interval?.scripts && Number.isInteger(interval.vmEntries), 'missing coverage for ' + id + ':' + kind);
                const permitsTestCallback = observeResizeNotification && name === 'resize' && kind === 'gap' && id <= first + 4;
                assert.ok(interval.scripts.every(fn => fn.url !== 'main.js' || (permitsTestCallback && fn.name === 'observe')),
                    'test JS ran in action interval ' + id + ':' + kind);
                intervals.push({ id, kind, ...interval });
            }
        }
        return [name, { first, last, client, transition: counts(intervals.filter(row => row.id <= first + 4)),
            settled: counts(intervals.filter(row => row.id > first + 4)) }];
    }));
    const { initial, press, release, resize } = result.samples;
    const noScriptExecution = row => !row.vmEntries && !row.engineJSInvocations && !row.promiseReactions;
    result.checks = {
        native: result.native && JSON.stringify(result.components) === JSON.stringify([
            'cc.Button', 'cc.Camera', 'cc.RenderRoot2D', 'cc.Sprite', 'cc.UITransform', 'cc.UITransform', 'cc.UITransform', 'cc.Widget',
        ]),
        press: JSON.stringify(initial.color) === '[11,12,13]' && JSON.stringify(press.color) === '[81,82,83]',
        release: JSON.stringify(release.color) === '[11,12,13]',
        window: resize.window.every((value, i) => value > 0 && value !== initial.window[i])
            && resize.window.every((value, i) => value === resize.renderWindow[i])
            && result.actions.resize.client.every((value, i) => value > 0 && value !== result.actions.release.client[i]),
        domWindowProjection: resize.dom.pixelRatio > 0 && resize.dom.inner.every((value, i) =>
            Number.isFinite(value) && value > 0 && value !== initial.dom.inner[i]
            && Math.round(value) * resize.dom.pixelRatio === resize.window[i]
            && [resize.dom.outer, resize.dom.client, resize.dom.screen, resize.dom.available, resize.dom.canvas]
                .every(pair => pair[i] === value)),
        widget: Math.abs((resize.widgetX - initial.widgetX) - (resize.visible[0] - initial.visible[0])) < 0.001
            && resize.visible[0] !== initial.visible[0],
        noInputErrors: !/\[ERROR\]/.test(log),
        bindingSurface: result.bindingSurface.missingPublicTypes.length === 0
            && result.bindingSurface.leakedInternalTypes.length === 0
            && !result.bindingSurface.nativeActivatorExposed
            && !result.bindingSurface.touchClaimsViewExposed,
        nativeInputExecution: ['press', 'release'].flatMap(name => result.actions[name].transition).every(noScriptExecution),
        zeroResizeFrameVM: noScriptExecution(result.actions.resize.transition[0]),
        zeroResizeGapVM: noScriptExecution(result.actions.resize.transition[1]),
        zeroSettledVM: Object.values(result.actions).flatMap(action => action.settled)
            .every(noScriptExecution),
    };
    if (observeResizeNotification) {
        const sameSize = (a, b) => a.every((size, i) => size === b[i]);
        const [notification] = result.resizeNotifications;
        result.checks.resizeNotification = result.resizeNotifications.length === 1
            && result.actions.resize.transition[1].testJSInvocations === 1
            && notification.type === 'resize' && notification.canvasTarget
            && sameSize(notification.dimensions, resize.dom.inner)
            && sameSize(notification.canvas, notification.dimensions)
            && sameSize(notification.screen, notification.dimensions);
    } else {
        result.checks.nativeTouch = touchActions.every((name, index) =>
            JSON.stringify(result.samples[name].color) === (index === 2 || index === 4 ? '[11,12,13]' : '[81,82,83]')
            && result.actions[name].transition.every(noScriptExecution));
    }
    if (observeKeyboard) {
        const keyboard = [...log.matchAll(/^R7_DESKTOP_KEY ([\w-]+) (-?\d+) (\d+)\r?$/gm)]
            .map(([, type, key, action]) => [type, Number(key), Number(action)]);
        assert.deepEqual(keyboard, [['keydown', 65, 0], ['key-pressing', 65, 2], ['keyup', 65, 1]]);
        result.keyboard = keyboard;
        result.checks.nativeKeyboard = !result.keyboardBridge
            && keyboardActions.flatMap(name => result.actions[name].transition).every(noScriptExecution);
    }
    return result;
};
