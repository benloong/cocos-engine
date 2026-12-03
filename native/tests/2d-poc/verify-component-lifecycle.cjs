'use strict';
const assert = require('node:assert/strict');

// Relative frame numbers start when the mixed prefab enters the running scene.
// Order inside each phase is significant, including additions during update.
const expected = [
    [1, 'before-update', 'sprite.__preload script.__preload script.onLoad sprite.onLoad script.onEnable nested.onLoad nested.onEnable sprite.onEnable'],
    [1, 'startPhase', 'script.start'],
    [1, 'updatePhase', 'script.update component-added added.onLoad added.onEnable script.onDisable'],
    [1, 'lateUpdatePhase', 'added.start'],
    [2, 'before-update', 'script.onEnable'],
    [2, 'updatePhase', 'added.replacedUpdate script.update'],
    [2, 'lateUpdatePhase', 'added.lateUpdate script.lateUpdate'],
    [3, 'before-update', 'added.onDisable'],
    [3, 'updatePhase', 'script.update'],
    [3, 'lateUpdatePhase', 'script.lateUpdate'],
    [3, 'deferred-destroy', 'added.onDestroy component-removed'],
    [4, 'before-update', 'sprite.onDisable script.onDisable nested.onDisable'],
    [4, 'deferred-destroy', 'nested.onDestroy sprite.onDestroy script.onDestroy'],
];

module.exports = function verifyLifecycle(log, componentAPI = false, requireActivation = false) {
    let api;
    if (componentAPI) {
        api = JSON.parse(/COMPONENT_API (\{.*\})/.exec(log)?.[1] || 'null');
        assert.ok(api, 'missing component API results');
        for (const name of ['directBinding', 'scriptIdentity', 'ordered', 'sealedQuery', 'inheritedOrder', 'nativeId', 'scriptId', 'serializedType',
            'registration', 'className', 'construction', 'factory', 'prefabOverride', 'assetIdentity', 'cloneSpriteFields',
            'rollback', 'restoreRollback']) assert.equal(api[name], true, name);
    }
    const entries = [];
    const nativePhases = new Map();
    const usesNativeDirector = /^.*\bCOMPONENT_NATIVE_PHASE startPhase\r?$/m.test(log);
    let frame = 0;
    let phase;
    let nativeSpriteCalls = 0;
    const nativeHooks = { 1: '__preload', 2: 'onLoad', 4: 'onEnable', 64: 'onDisable', 128: 'onDestroy' };
    for (const line of log.split(/\r?\n/)) {
        const trace = /COMPONENT_TRACE (\{.*\})/.exec(line);
        if (trace) {
            const entry = JSON.parse(trace[1]);
            if (usesNativeDirector && (entry.kind === 'callback' || entry.kind === 'node-event')) {
                assert.equal(entry.frame, frame, 'native phase frame must match the fixture frame');
                entry.phase = phase;
            }
            entries.push(entry);
            continue;
        }
        const marker = /COMPONENT_PHASE (\d+) (\S+)/.exec(line);
        if (marker) {
            frame = Number(marker[1]);
            phase = marker[2];
        }
        const nativePhase = /\bCOMPONENT_NATIVE_PHASE (\S+)/.exec(line);
        if (nativePhase && frame > 0) {
            phase = nativePhase[1];
            if (!nativePhases.has(frame)) nativePhases.set(frame, []);
            nativePhases.get(frame).push(phase);
        }
        const native = /COMPONENT_NATIVE Mixed (\d+) (\d+) (\d) (\d)(?: type=(\d+))?/.exec(line);
        if (native && (!native[5] || native[5] === '4')) { // UIComponentTypeId::Sprite
            ++nativeSpriteCalls;
            const flags = Number(native[2]);
            entries.push({frame, phase, kind: 'callback', id: 'sprite', hook: nativeHooks[native[1]], node: 'Mixed',
                flags, enabled: native[3] === '1', enabledInHierarchy: native[4] === '1',
                valid: !(flags & 1), strictValid: !(flags & 5)});
        }
    }
    const checks = entries.filter(entry => entry.kind === 'check');
    assert.deepEqual(checks.map(e => e.name), [
        'bound-sprite-prototype', 'derived-native-roundtrip', 'disk-prefab-restored',
        'inactive-clone', 'clone-identities', 'attached-across-gc',
        'reference-ready-at-onLoad', 'destroy-accepted', 'pending-destroy', 'component-removed', 'node-destroyed',
        'direct-load-error', 'batch-load-error', 'batch-start-error',
    ]);
    for (const check of checks) assert.equal(check.passed, true, check.name);
    const callbacks = entries.filter(entry => entry.kind === 'callback');
    const callsAndEvents = entries.filter(e => e.kind === 'callback' || e.kind === 'node-event');
    assert.deepEqual(callsAndEvents.map(e => [e.frame, e.phase, e.event || e.id + '.' + e.hook]),
        expected.flatMap(([frame, phase, hooks]) => hooks.split(' ').map(hook => [frame, phase, hook])));
    for (const entry of callbacks) {
        assert.equal(entry.node, entry.id === 'nested' ? 'Child' : 'Mixed');
        assert.equal(entry.valid, true);
        assert.equal(entry.strictValid, !(entry.id === 'added' && entry.frame === 3));
        assert.equal(entry.enabled, !(entry.frame === 1 && entry.hook === 'onDisable'));
        assert.equal(entry.enabledInHierarchy, entry.enabled && entry.frame !== 4);
        // IsOnLoadCalled and IsStartCalled are written after the callback returns.
        assert.equal(Boolean(entry.flags & (1 << 14)), !['__preload', 'onLoad'].includes(entry.hook));
        if (entry.hook === 'start') assert.equal(entry.flags & (1 << 16), 0);
        if (['update', 'replacedUpdate', 'lateUpdate'].includes(entry.hook)) assert.ok(entry.flags & (1 << 16));
    }
    assert.deepEqual(entries.filter(e => e.kind === 'node-event').map(e => [e.frame, e.phase, e.event, e.type, e.inArray]), [
        [1, 'updatePhase', 'component-added', 'LifecycleAdded', true],
        [3, 'deferred-destroy', 'component-removed', 'LifecycleAdded', false],
    ]);
    assert.deepEqual(entries.filter(e => e.kind === 'end'), [{ frame: 6, phase: 'before-draw', kind: 'end' }]);
    if (usesNativeDirector) {
        for (let frame = 1; frame <= 6; ++frame) {
            assert.deepEqual(nativePhases.get(frame), ['startPhase', 'updatePhase', 'systems-update', 'lateUpdatePhase', 'after-update']);
        }
    }
    assert.deepEqual(entries.filter(e => e.kind === 'exception-calls'), [{
        frame: 5, phase: 'before-draw', kind: 'exception-calls',
        calls: ['Direct.onLoad', 'Batch.onLoad', 'Sibling.onLoad', 'Batch.start', 'Sibling.start',
            'Sibling.onDestroy', 'Batch.onDestroy'],
    }]);
    const activation = /COMPONENT_ACTIVATION (\{.*\})/.exec(log);
    if (requireActivation || activation) {
        assert.ok(activation, 'missing activation checks');
        const checks = JSON.parse(activation[1]);
        for (const name of ['inactiveMount', 'cancelPendingLoad', 'disabledLoad', 'timerPaused', 'timerResumed',
            'enableOnce', 'mutation', 'selfDisable']) assert.equal(checks[name], true, name);
        assert.equal(nativeSpriteCalls, requireActivation ? (log.includes('COMPONENT_NATIVE Mixed 128 ') ? 5 : 4) : 0);
        assert.deepEqual(entries, require('../../../docs/acceptance/native-2d-20261125/component-lifecycle-disk.json').entries);
        return { api, activation: checks, entries };
    }
    return componentAPI ? { api, entries } : { entries };
};
