// Add explicit access paths without changing the frozen 72-case fixture.
const r1BaseLifecycleRun = runCCObjectLifecycleCase;
ccObjectLifecycleCaseNames = () => [
    'asset-MaterialInstance', 'asset-TextureBase-inherited', 'asset-SimpleTexture-inherited',
    'builtin-Widget', 'builtin-Button', 'builtin-Toggle', 'builtin-ToggleContainer', 'object-retained-name',
];
runCCObjectLifecycleCase = function (cc, caseName) {
    if (caseName === 'asset-MaterialInstance') {
        if (typeof cc.renderer?.MaterialInstance !== 'function') throw Error('renderer.MaterialInstance is missing');
        return r1BaseLifecycleRun({ ...cc, MaterialInstance: cc.renderer.MaterialInstance }, caseName);
    }
    if (caseName.startsWith('builtin-')) return r1BaseLifecycleRun(cc, caseName);
    const CCObject = cc.Object || globalThis.cc?.Object;
    cc.director.pause(); CCObject._deferredDestroy();
    const trace = [], states = {};
    const attempt = (label, action) => {
        try { const value = action(); trace.push([label, 'return', value === undefined ? 'undefined' : value]); }
        catch (error) { trace.push([label, 'throw', String(error.message || error)]); }
    };
    if (caseName === 'object-retained-name') {
        const object = new CCObject(); object.name = 'retained-name';
        states.initial = { name: object.name, valid: cc.isValid(object) };
        object.destroy(); CCObject._deferredDestroy();
        states.retained = { name: object.name, valid: cc.isValid(object), strictValid: cc.isValid(object, true) };
    } else {
        const value = new cc.Texture2D();
        const simple = Object.getPrototypeOf(cc.Texture2D.prototype);
        const base = Object.getPrototypeOf(simple);
        const prototype = caseName === 'asset-SimpleTexture-inherited' ? simple : base;
        states.receiverIsTexture2D = value instanceof cc.Texture2D;
        // Invoke the inherited lifecycle on a real initialized concrete object.
        // This does not require exporting an abstract/internal constructor.
        attempt('inherited-destroy-first', () => Reflect.apply(prototype.destroy, value, []));
        states.pending = { valid: cc.isValid(value), strictValid: cc.isValid(value, true), flags: value._objFlags };
        attempt('inherited-destroy-repeat', () => Reflect.apply(prototype.destroy, value, []));
        attempt('flush', () => CCObject._deferredDestroy());
        states.committed = { valid: cc.isValid(value), strictValid: cc.isValid(value, true), flags: value._objFlags };
    }
    return { case: caseName, status: 'observed', trace, states };
};
