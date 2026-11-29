'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

// OFF has no native installation hook. Expose the existing singleton only in
// its staged resources, without inventing a hook that changes feature selection.
module.exports = function stageRootPoolManager(resources, mode, globalName) {
    assert.match(globalName, /^__[A-Za-z]+$/);
    if (mode === 'OFF') {
        const file = path.join(resources, 'src/cocos-js/cc.js');
        const source = fs.readFileSync(file, 'utf8');
        const marker = 'const scalableContainerManager = new ScalableContainerManager();';
        assert.equal(source.split(marker).length, 2);
        fs.writeFileSync(file, source.replace(marker, marker + '\nglobalThis.' + globalName + ' = scalableContainerManager;'));
        return '';
    }
    return `const installMaintenance = jsb.Director._installFrameMaintenance;
if (typeof installMaintenance !== 'function') throw Error('Native maintenance hook required for ${mode}');
jsb.Director._installFrameMaintenance = function (...args) {
    globalThis.${globalName} = args[0];
    jsb.Director._installFrameMaintenance = installMaintenance;
    return Reflect.apply(installMaintenance, this, args);
};
`;
};
