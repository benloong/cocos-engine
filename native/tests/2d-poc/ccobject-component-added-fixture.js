ccObjectLifecycleCaseNames = () => [
    'added-script-failure', 'added-script-reentrant', 'added-render-root', 'added-canvas',
    'added-canvas-dependency-error', 'added-canvas-existing',
];
runCCObjectLifecycleCase = function (cc, caseName) {
    const node = new cc.Node('component event');
    cc.director.getScene().addChild(node);
    const trace = [];
    class Probe extends cc.Component {
        onLoad() { trace.push(['load', this.node === node]); }
    }
    cc._decorator.ccclass('R2ComponentAdded')(Probe);
    const sentinel = Symbol('component-added');
    const event = cc.Node.EventType.COMPONENT_ADDED;
    const name = component => cc.js.getClassName(component);
    const canvasCase = caseName.startsWith('added-canvas');
    if (caseName === 'added-canvas-existing') node.addComponent(cc.UITransform);
    const listener = component => {
        trace.push(['added', name(component), component.node === node, node.getComponent(component.constructor) === component]);
        if (canvasCase && component instanceof cc.UITransform) {
            trace.push(['canvas-present', !!node.getComponent(cc.Canvas)]);
            if (caseName === 'added-canvas-dependency-error') throw sentinel;
        }
        if (component instanceof Probe) {
            if (caseName === 'added-script-failure') throw sentinel;
            node.addComponent(cc.UIOpacity);
        }
    };
    node.on(event, listener);
    const type = canvasCase ? cc.Canvas : caseName === 'added-render-root' ? cc.RenderRoot2D : Probe;
    try {
        const result = node.addComponent(type);
        if (caseName === 'added-script-failure' || node.getComponent(type) !== result) throw new Error('unexpected mount result');
        trace.push(['returned', name(result)]);
    } catch (error) {
        if (error !== sentinel) throw error;
        trace.push(['caught', !!node.getComponent(type)]);
    }
    if (canvasCase) trace.push(['mounted', !!node.getComponent(cc.UITransform), !!node.getComponent(cc.Canvas)]);
    node.off(event, listener);
    return { case: caseName, status: 'observed', trace };
};
