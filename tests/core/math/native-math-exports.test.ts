import { readFileSync } from 'fs';
import { resolve } from 'path';
import ts from 'typescript';

test('Native math keeps the shared public export surface', () => {
    const exportsOf = (name: string): string[] => {
        const filename = resolve(__dirname, '../../../cocos/core/math', name);
        const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
        return source.statements.filter(ts.isExportDeclaration).map((entry) => {
            const module = entry.moduleSpecifier && ts.isStringLiteral(entry.moduleSpecifier) ? entry.moduleSpecifier.text.replace('.jsb', '') : '';
            return `${entry.exportClause?.getText(source) || '*'}:${module}`;
        }).sort();
    };
    expect(exportsOf('index.jsb.ts')).toEqual(exportsOf('index.ts'));
});

test('Native internal barrel keeps the shared export surface', () => {
    const exportsOf = (name: string): string[] => {
        const filename = resolve(__dirname, '../../../cocos/core', name);
        const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
        return source.statements.filter(ts.isExportDeclaration).flatMap((entry) => {
            const module = entry.moduleSpecifier && ts.isStringLiteral(entry.moduleSpecifier) ? entry.moduleSpecifier.text.replace('object-validity.jsb', 'object') : '';
            const names = entry.exportClause && ts.isNamedExports(entry.exportClause) ? entry.exportClause.elements.map(element => element.getText(source)) : ['*'];
            return names.map(name => `${entry.isTypeOnly}:${name}:${module}`);
        }).sort();
    };
    expect(exportsOf('internal-index.jsb.ts')).toEqual(exportsOf('internal-index.ts'));
});
