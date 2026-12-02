'use strict';
// Source inventory is evidence of scope, never a substitute for runtime parity.
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
function files(directory, extension) {
    return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap(entry => {
        const name = directory + '/' + entry.name;
        return entry.isDirectory() ? files(name, extension) : name.endsWith(extension) ? [name] : [];
    });
}
const tsFiles = ['cocos/core/data', 'cocos/scene-graph', 'cocos/asset/assets', 'cocos/2d', 'cocos/ui']
    .flatMap(directory => files(directory, '.ts')).filter(file => !file.includes('.jsb.') && !file.includes('.d.ts') && !file.includes('.native-legacy.'));
tsFiles.push('cocos/render-scene/core/material-instance.ts', 'cocos/misc/renderer.ts', 'cocos/misc/camera-component.ts');
const declarations = [];
for (const file of tsFiles) {
    const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
    // Only top-level classes, not user examples, generated functions or fixtures.
    for (const item of source.statements) {
        if (!ts.isClassDeclaration(item) || !item.name) continue;
        const expression = item.heritageClauses?.find(clause => clause.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;
        const parent = expression && ts.isCallExpression(expression) && expression.expression.getText(source) === 'Eventify'
            ? expression.arguments[0].getText(source) : expression?.getText(source);
        const tags = ts.getJSDocTags(item).map(tag => tag.tagName.text);
        declarations.push({ name: item.name.text, ts: file, line: source.getLineAndCharacterOfPosition(item.getStart(source)).line + 1, parent, tags });
    }
}
const family = new Set(['CCObject']);
for (let count = -1; count !== family.size;) {
    count = family.size;
    for (const item of declarations) if (family.has(item.parent)) family.add(item.name);
}
const nativeFiles = ['native/cocos/core/assets', 'native/cocos/core/component', 'native/cocos/core/scene-graph', 'native/cocos/2d']
    .flatMap(directory => files(directory, '.h'));
nativeFiles.push('native/cocos/core/data/Object.h', 'native/cocos/renderer/core/MaterialInstance.h');
const nativeClasses = nativeFiles.flatMap(file => [...fs.readFileSync(path.join(root, file), 'utf8')
    .matchAll(/class\s+(?:CC_DLL\s+)?(\w+)(?:\s+final)?\s*:\s*public\s+(\w+)/g)]
    .map(match => ({ name: match[1], parent: match[2], header: file })));
const [webFile, nativeFile, output] = process.argv.slice(2);
if (!output) throw Error('Expected Web report, Native report and inventory output');
const web = JSON.parse(fs.readFileSync(webFile)), native = JSON.parse(fs.readFileSync(nativeFile));
const aliases = { Camera: 'CameraComponent', Font: 'FontAsset', BitmapFont: 'BitmapFontAsset' };
const excluded = new Set(['SpriteRenderer', 'ModelRenderer', 'UIStaticBatch', 'UIMeshRenderer', 'UIComponent', 'LabelOutline', 'LabelShadow']);
const rows = declarations.filter(item => family.has(item.name)).map(item => {
    const candidates = nativeClasses.filter(candidate => candidate.name === (aliases[item.name] || item.name));
    const caseNames = item.name === 'CCObject' ? web.cases.filter(value => value.case.startsWith('object-')).map(value => value.case)
        : item.name === 'Node' ? web.cases.filter(value => value.case.startsWith('node-')).map(value => value.case)
            : item.name === 'Scene' ? ['scene-destroy', 'scene-replace']
                : item.name === 'Component' ? web.cases.filter(value => /^(component|activation|frame)-/.test(value.case)).map(value => value.case)
                    : web.cases.filter(value => value.case === 'asset-' + item.name || value.case === 'builtin-' + item.name).map(value => value.case);
    const isExcluded = excluded.has(item.name) || item.tags.includes('experimental') || item.tags.includes('deprecated');
    return { ...item, native: candidates, jsb: fs.existsSync(path.join(root, item.ts.replace(/\.ts$/, '.jsb.ts'))) ? item.ts.replace(/\.ts$/, '.jsb.ts') : null,
        scope: isExcluded ? 'excluded-by-existing-scope-or-class-tag' : 'in-scope',
        cases: caseNames.map(name => ({ name, web: web.cases.find(value => value.case === name)?.status,
            native: native.cases.find(value => value.case === name)?.status })),
        coverage: isExcluded ? 'excluded' : caseNames.length ? 'see-case-status' : item.name === 'UIRenderer' ? 'inherited-through-concrete-renderers' : 'targeted-cases-open',
        allLifecyclePathsAccepted: false };
});
const nativeFamily = new Set(['CCObject']);
for (let count = -1; count !== nativeFamily.size;) {
    count = nativeFamily.size;
    for (const item of nativeClasses) if (nativeFamily.has(item.parent)) nativeFamily.add(item.name);
}
fs.writeFileSync(output, JSON.stringify({ scope: 'CCObject family in core/data, scene-graph, asset/assets, 2d, ui, plus MaterialInstance; optional other modules not enumerated',
    caveat: 'Class tags and explicit historical exclusions are reported; a missing native class or case is an open gap, not proof of unsupported public API. Private service classes are not exported for this audit.',
    rows, nativeOnlyOrUnmapped: nativeClasses.filter(item => nativeFamily.has(item.name) && !rows.some(row => row.native.some(candidate => candidate.header === item.header))) }, null, 2) + '\n');
console.log('R1_CCOBJECT_INVENTORY classes=' + rows.length + ' targeted-open=' + rows.filter(row => row.coverage === 'targeted-cases-open').length);
