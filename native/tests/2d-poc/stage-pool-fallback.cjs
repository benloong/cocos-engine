'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

// Test resources only. Preserve absent native hooks and expose the real fallback
// objects rather than installing substitutes that could alter feature selection.
module.exports = function stagePoolFallback(resources, kind, globalName) {
    assert.ok(['constructor', 'diagnostics'].includes(kind));
    assert.match(globalName, /^__[A-Za-z]+$/);
    const file = path.join(resources, 'src/cocos-js/cc.js');
    const source = fs.readFileSync(file, 'utf8');
    const anchor = kind === 'constructor' ? 'let PublicPool = exports("Pool", Pool$1);'
        : source.match(/const diagnosticState = [^\r\n]+;/g)?.[0];
    assert.ok(anchor); assert.equal(source.split(anchor).length, 2);
    const value = kind === 'constructor' ? '{ type: Pool$1, parent: ScalableContainer, manager: scalableContainerManager, max: max$9 }' : 'diagnosticState';
    fs.writeFileSync(file, source.replace(anchor, () => anchor + '\nglobalThis.' + globalName + ' = ' + value + ';'));
};
