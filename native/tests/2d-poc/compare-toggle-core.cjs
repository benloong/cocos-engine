'use strict';
// Execute the actual TS component algorithms, replacing host storage only.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), crypto = require('node:crypto'), ts = require('typescript');
const [logFile, outputFile] = process.argv.slice(2);
assert.ok(logFile && outputFile, 'expected native log and comparison report');
const root = path.resolve(__dirname, '../../..');
const sources = ['cocos/ui/toggle-container.ts', 'cocos/ui/toggle.ts'];
const transpile = source => ts.transpileModule(ts.createSourceFile('reference.ts', source, ts.ScriptTarget.Latest, true)
    .statements.map(node => ts.isImportDeclaration(node) ? '' : node.getFullText()).join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    transformers: { before: [context => {
        const visit = node => ts.isImportDeclaration(node) || ts.isDecorator(node)
            ? undefined : ts.visitEachChild(node, visit, context);
        return node => ts.visitNode(node, visit);
    }] },
}).outputText;
class Component {
    constructor() { this.enabled = true; }
    get enabledInHierarchy() { return this.enabled && this.node.active; }
}
class Button extends Component { onEnable() {} onDisable() {} }
class Node {
    constructor(parent = null) {
        this.parent = parent; this.children = []; this.active = true; this.listeners = new Map();
        if (parent) parent.children.push(this);
    }
    getComponent(name) { return name === 'cc.Toggle' ? this.toggle : name === 'cc.ToggleContainer' ? this.group : null; }
    on(type, callback, target) {
        const list = this.listeners.get(type) || []; list.push({ callback, target }); this.listeners.set(type, list);
    }
    off(type, callback, target) {
        this.listeners.set(type, (this.listeners.get(type) || []).filter(item => item.callback !== callback || item.target !== target));
    }
    emit(type, ...args) { for (const item of this.listeners.get(type) || []) item.callback.apply(item.target, args); }
    static isNode(value) { return value instanceof Node; }
}
const ComponentEventHandler = { emitEvents(events, ...args) { for (const event of events) event(...args); } };
const context = vm.createContext({ exports: {}, Component, Button, Node, ComponentEventHandler,
    legacyCC: { Node, Component: { EventHandler: ComponentEventHandler } }, EDITOR_NOT_IN_PREVIEW: false,
    NodeEventType: { CHILD_ADDED: 'child-added', CHILD_REMOVED: 'child-removed' },
    extendsEnum: (...values) => Object.assign({}, ...values), ButtonEventType: { CLICK: 'click' } });
for (const relative of sources) {
    const file = path.join(root, relative);
    vm.runInContext(transpile(fs.readFileSync(file, 'utf8')), context, { filename: file });
    Object.assign(context, context.exports);
}
const { Toggle, ToggleContainer } = context.exports;
const groupNode = new Node(), firstNode = new Node(groupNode), secondNode = new Node(groupNode);
const group = new ToggleContainer(); group.node = groupNode; groupNode.group = group;
const first = new Toggle(), second = new Toggle();
first.node = firstNode; firstNode.toggle = first; second.node = secondNode; secondNode.toggle = second;
first.checkMark = { node: new Node(firstNode) }; second.checkMark = { node: new Node(secondNode) };
first.setIsCheckedWithoutNotify(false); group.onEnable(); first.onEnable(); second.onEnable();
const events = [], expected = [];
firstNode.on('toggle', () => events.push(first.isChecked ? 'first:on' : 'first:off'));
secondNode.on('toggle', () => events.push(second.isChecked ? 'second:on' : 'second:off'));
first.checkEvents.push(() => events.push('first:handler'));
second.checkEvents.push(() => events.push('second:handler'));
group.checkEvents.push(() => events.push('group'));
const sample = name => expected.push({ name, checked: [first.isChecked, second.isChecked],
    marks: [first.checkMark.node.active, second.checkMark.node.active], events: [...events] });
sample('initial'); first.isChecked = true; sample('switch');
events.length = 0; first.isChecked = false; sample('required');
events.length = 0; second.setIsCheckedWithoutNotify(true); sample('silent');
group.allowSwitchOff = true; events.length = 0; second.isChecked = false; sample('allow-off');
const nativeLog = fs.readFileSync(logFile, 'utf8'); assert.match(nativeLog, /NATIVE_TOGGLE_CORE_OK noVM=true/);
const actual = nativeLog.split(/\r?\n/).filter(line => line.startsWith('TOGGLE_PARITY '))
    .map(line => JSON.parse(line.slice('TOGGLE_PARITY '.length)));
assert.deepEqual(actual, expected);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
fs.writeFileSync(outputFile, JSON.stringify({ scope: 'Actual TS Toggle/ToggleContainer algorithms versus no-VM native core',
    cases: actual.length, actual, sources: Object.fromEntries(sources.map(file => [file, hash(path.join(root, file))])),
    nativeLog: hash(logFile), comparator: hash(__filename),
    limitations: 'Host Component, Button, Node and EventHandler services are stubs; VM bindings, child event ordering with script listeners, and serialized handlers are not accepted.' }, null, 2) + '\n');
console.log('TOGGLE_CORE_PARITY_OK cases=' + actual.length);
