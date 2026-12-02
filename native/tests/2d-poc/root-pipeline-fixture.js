ccObjectLifecycleCaseNames = () => ['root-custom-pipeline'];
runCCObjectLifecycleCase = function (cc, caseName) {
    const root = cc.director.root;
    const pipeline = root.customPipeline;
    if (!pipeline || cc.rendering.createCustomPipeline() !== pipeline || root.pipeline !== pipeline) {
        throw Error('Root and the rendering factory must return the same installed pipeline');
    }
    if ('nativePipeline' in root || 'getNativePipeline' in root) {
        throw Error('The concrete native pipeline accessor was exported');
    }
    return { case: caseName, status: 'observed', samePipeline: true, internalAccessorHidden: true };
};
