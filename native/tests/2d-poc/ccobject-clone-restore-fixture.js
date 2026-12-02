ccObjectLifecycleCaseNames = () => ['clone-restore-error', 'clone-body-and-restore-error'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const game = cc.game;
    const descriptor = Object.getOwnPropertyDescriptor(game, '_isCloning');
    const asset = new cc.Asset();
    const bodyError = Symbol('clone body');
    const restoreError = Symbol('restore cloning');
    const failBody = caseName === 'clone-body-and-restore-error';
    const trace = [];
    let cloning = game._isCloning;
    const previous = cloning;
    let first = true;
    asset._instantiate = () => {
        trace.push(['body', cloning]);
        if (first && failBody) throw bodyError;
        return asset;
    };
    Object.defineProperty(game, '_isCloning', {
        configurable: true,
        get() { return cloning; },
        set(value) {
            trace.push(['set', value]);
            if (first && value === previous) throw restoreError;
            cloning = value;
        },
    });
    try {
        try {
            cc.instantiate(asset);
            throw new Error('expected clone to throw');
        } catch (error) {
            if (error !== (failBody ? bodyError : restoreError)) throw error;
            trace.push(['caught', failBody ? 'body' : 'restore', cloning]);
        }
        first = false;
        // The failed setter deliberately kept its old value. Restore the test
        // input so the same Asset can exercise the normal second transaction.
        cloning = previous;
        if (cc.instantiate(asset) !== asset || cloning !== previous) throw new Error('clone retry failed');
        trace.push(['retry', cloning]);
    } finally {
        Object.defineProperty(game, '_isCloning', descriptor);
        asset.destroy();
    }
    return { case: caseName, status: 'observed', trace };
};
