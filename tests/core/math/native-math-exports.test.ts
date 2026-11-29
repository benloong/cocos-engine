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
