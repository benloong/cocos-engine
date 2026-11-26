'use strict';
// Execute the repository's TS Widget/align source; only storage and host
// services are replaced. This is independent of the C++ alignment algorithm.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const [logFile, outputFile] = process.argv.slice(2);
assert.ok(logFile && outputFile, 'expected native-unit.log acceptance.json');
const widgetFile = path.join(root, 'cocos/ui/widget.ts');
const managerFile = path.join(root, 'cocos/ui/widget-manager.ts');
const widgetSource = fs.readFileSync(widgetFile, 'utf8');
const managerSource = fs.readFileSync(managerFile, 'utf8');
const transpile = source => ts.transpileModule(ts.createSourceFile('reference.ts', source, ts.ScriptTarget.Latest, true)
    .statements.map(node => ts.isImportDeclaration(node) ? '' : node.getFullText()).join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    transformers: { before: [context => {
        const visit = node => ts.isImportDeclaration(node) || ts.isDecorator(node)
            ? undefined : ts.visitEachChild(node, visit, context);
        return node => ts.visitNode(node, visit);
    }] },
}).outputText;
class Vec2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { if (typeof x === 'object') ({ x, y } = x); this.x = x; this.y = y; return this; }
}
class Vec3 extends Vec2 {
    constructor(x = 0, y = 0, z = 0) { super(x, y); this.z = z; }
    set(x, y, z) { if (typeof x === 'object') ({ x, y, z } = x); super.set(x, y); this.z = z; return this; }
    static set(out, x, y, z) { return out.set(x, y, z); }
}
class Size {
    constructor(width = 0, height = 0) { this.width = width; this.height = height; }
    set(value) { this.width = value.width; this.height = value.height; return this; }
}
Size.ZERO = new Size();
class UITransform {
    constructor(width, height, ax = 0.5, ay = 0.5) {
        this.contentSize = new Size(width, height); this.anchorPoint = new Vec2(ax, ay);
    }
    get width() { return this.contentSize.width; }
    get height() { return this.contentSize.height; }
    set width(value) { this.contentSize.width = Math.fround(value); }
    set height(value) { this.contentSize.height = Math.fround(value); }
}
class Node {
    constructor(parent = null) { this.parent = parent; this.position = new Vec3(); this.scale = new Vec3(1, 1, 1); }
    getPosition(out) { return out.set(this.position); }
    setPosition(x, y, z) {
        this.position.set(x, y, z); // JSB retains the double script view.
        const values = [x, y, z].map(Math.fround);
        // Existing Node::setPositionInternal uses Vec3::approxEquals. Compare
        // native storage separately from the unrounded alignment result below.
        const same = ['x', 'y', 'z'].every((key, i) => Math.abs(Math.fround(this.nativePosition[key] - values[i]))
            <= Math.fround(Math.max(1, Math.abs(this.nativePosition[key]), Math.abs(values[i])) * Math.fround(0.00001)));
        if (!same) this.nativePosition.set(...values);
    }
    getComponent(type) { return type === UITransform ? this.layout : null; }
    _getUITransformComp() { return this.layout; }
}
class Scene extends Node {}
const visibleRect = { width: 640, height: 480, left: { x: 10 }, right: { x: 650 }, bottom: { y: 20 }, top: { y: 500 } };
const context = vm.createContext({ exports: {}, Component: class {}, UITransform, Node, Scene, Size, Vec2, Vec3, visibleRect,
    cclegacy: { internal: {} }, ccenum() {}, EDITOR: false, DEV: false, EDITOR_NOT_IN_PREVIEW: false,
    approx: (a, b, epsilon) => Math.abs(a - b) <= epsilon, EPSILON: 0.000001 });
vm.runInContext(transpile(widgetSource), context, { filename: widgetFile });
const ast = ts.createSourceFile(managerFile, managerSource, ts.ScriptTarget.Latest, true);
const alignNode = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'align');
assert.ok(alignNode, 'actual TS align function exists');
Object.assign(context, context.exports);
vm.runInContext(transpile(`const _tempPos = new Vec3(); const _defaultAnchor = new Vec2();
    const tInverseTranslate = new Vec2(); const tInverseScale = new Vec2(1, 1);
    ${alignNode.getText(ast)}; globalThis.referenceAlign = align;`), context, { filename: managerFile });
const nativeLog = fs.readFileSync(logFile, 'utf8');
assert.match(nativeLog, /WIDGET_CORE_OK /);
const native = nativeLog.split(/\r?\n/).filter(line => line.startsWith('WIDGET_NUMERIC '))
    .map(line => JSON.parse(line.slice('WIDGET_NUMERIC '.length)));
assert.equal(native.length, 1152);
let index = 0, maximumRelativeError = 0;
const scales = [1, 2, -1, -2, 0, Math.fround(0.0000001)];
for (let targetKind = 0; targetKind < 3; ++targetKind) for (let flags = 0; flags < 64; ++flags) for (const scale of scales) {
    const scene = new Scene();
    const target = new Node(scene); target.layout = new UITransform(480, 320, 0.25, 0.75);
    let parent = target;
    if (targetKind === 1) { parent = new Node(target); parent.scale.set(-2, 0.5, 1); parent.position.set(14, -9, 0); }
    if (targetKind === 2) parent = scene;
    const node = new Node(parent); node.position.set(7, 11, 3); node.scale.set(scale, scale, 1);
    node.layout = new UITransform(53, 37, 0.25, 0.75);
    node.nativePosition = new Vec3().set(node.position);
    const widget = new context.exports.Widget(); widget.node = node;
    widget.alignMode = context.exports.AlignMode.ALWAYS; widget.alignFlags = flags;
    widget.top = 13; widget.bottom = 0.125; widget.left = 0.25; widget.right = 17;
    widget.horizontalCenter = 0.125; widget.verticalCenter = 9;
    widget._isAbsBottom = widget._isAbsLeft = widget._isAbsHorizontalCenter = false;
    if (targetKind === 1) widget._target = target;
    widget._lastPos.set(node.position); widget._lastSize.set(node.layout.contentSize);
    context.referenceAlign(node, widget);
    const expected = [index, node.nativePosition.x, node.nativePosition.y, node.nativePosition.z,
        node.layout.width, node.layout.height, widget._lastSize.width, widget._lastSize.height,
        widget._lastPos.x, widget._lastPos.y, widget._lastPos.z];
    for (let column = 0; column < expected.length; ++column) {
        const error = Math.abs(native[index][column] - expected[column]) / Math.max(1, Math.abs(expected[column]));
        maximumRelativeError = Math.max(maximumRelativeError, error);
        assert.ok(error <= 1e-12, `case ${index} target=${targetKind} flags=${flags} scale=${scale} column=${column}: C++=${native[index][column]} TS=${expected[column]}`);
    }
    ++index;
}
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const report = { schema: 1, scope: 'C++ Widget object model and alignment, no VM; JSB/frontend integration pending',
    numericCases: index, maximumRelativeError, comparison: 'actual TS Widget class and align function, float32 native storage adapter',
    nativeUnit: JSON.parse(nativeLog.match(/WIDGET_CORE_OK (.+)/)[1]),
    hashes: { widgetTS: digest(widgetFile), widgetManagerTS: digest(managerFile), nativeLog: digest(logFile),
        widgetCPP: digest(path.join(root, 'native/cocos/2d/framework/Widget.cpp')),
        widgetManagerCPP: digest(path.join(root, 'native/cocos/2d/framework/WidgetManager.cpp')) } };
fs.writeFileSync(outputFile, JSON.stringify(report, null, 2) + '\n');
console.log('WIDGET_CORE_PARITY_OK', JSON.stringify({ numericCases: index, maximumRelativeError }));
