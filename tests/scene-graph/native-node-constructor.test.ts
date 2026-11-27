import { readFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';
import { Vec3, Quat } from '../../cocos/core';

test.each([
    { nativeComponentAPI: false, cloning: false },
    { nativeComponentAPI: true, cloning: false },
    { nativeComponentAPI: true, cloning: true },
])('legacy Node JSB constructor preserves native initialized shared memory ($nativeComponentAPI, $cloning)', ({ nativeComponentAPI, cloning }) => {
    const filename = resolve(__dirname, '../../cocos/scene-graph/node.jsb.ts');
    const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
    let ctor: ts.FunctionExpression | undefined;
    let views: ts.FunctionDeclaration | undefined;
    let mathViews: ts.FunctionDeclaration | undefined;
    const legacyFile = resolve(__dirname, '../../cocos/scene-graph/node-runtime.legacy.ts');
    const legacy = ts.createSourceFile(legacyFile, readFileSync(legacyFile, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
        if (ts.isFunctionDeclaration(node) && node.name?.text === 'initializeNodeRuntimeViews') views = node;
        if (ts.isFunctionDeclaration(node) && node.name?.text === 'initializeNodeMathViews') mathViews = node;
        if (ts.isExpressionStatement(node) && ts.isBinaryExpression(node.expression)
            && node.expression.left.getText(legacy) === 'nodeProto._ctor' && ts.isFunctionExpression(node.expression.right)) ctor = node.expression.right;
        node.forEachChild(visit);
    };
    legacy.forEachChild(visit);
    expect(ctor).toBeDefined();
    expect(views).toBeDefined();
    expect(mathViews).toBeDefined();
    const javascript = ts.transpileModule(`${mathViews!.getText(legacy)}\n${views!.getText(legacy)}\nexports.ctor = ${ctor!.getText(legacy)};`, {
        compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exported: any = {};
    const Stub = class {};
    new Function('exports', 'NodeEventProcessor', 'NodeUIProperties', 'Vec3', 'Quat',
        'nativeComponentAPI', 'cclegacy', 'jsb', javascript)(
        exported, Stub, Stub, Vec3, Quat, nativeComponentAPI,
        { game: { _isCloning: cloning } }, { Node: { _createUIComponent: nativeComponentAPI } },
    );
    for (const layer of [0, 1 << 25, 1 << 30]) {
        const memory = new ArrayBuffer(36);
        const flags = new Uint32Array(memory, 0, 3); flags.set([17, layer, 31]);
        const opacity = new Float32Array(memory, 20, 4); opacity.set([0, 0, 0.5, 0.75]);
        const before = new Uint8Array(memory).slice();
        const scene = {};
        const node: any = { _initAndReturnSharedBuffer: () => memory, getScene: () => scene };
        exported.ctor.call(node);
        expect(new Uint8Array(memory)).toEqual(before);
        expect(node._sharedUint32Arr[1]).toBe(layer);
        expect(node._scene).toBe(scene);
        expect(Object.prototype.hasOwnProperty.call(node, '_components')).toBe(!nativeComponentAPI || cloning);
    }
});
