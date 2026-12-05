'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), vm = require('node:vm');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const fixture = path.join(__dirname, 'ccobject-lifecycle-baseline-fixture.js');
let source = fs.readFileSync(fixture, 'utf8');
const extensionArg = process.argv.find(value => value.startsWith('--extension='))?.slice(12);
const extension = extensionArg && path.resolve(__dirname, extensionArg);
if (extension) {
    assert.equal(path.dirname(extension), __dirname, 'Extension must be a local test fixture');
    assert.ok(path.basename(extension).endsWith('-fixture.js'));
    source += '\n' + fs.readFileSync(extension, 'utf8');
}
const cases = vm.runInNewContext(source + '\nccObjectLifecycleCaseNames()');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const [command, directoryArg, ...args] = process.argv.slice(2);
assert.ok(['build-web', 'web', 'native'].includes(command), 'Usage: build-web|web|native <fresh-output-directory> [player data] [--case=name|--no-script-components] [--debug] [--file-result]');
const directory = path.resolve(directoryArg || '');
assert.ok(directory.startsWith(path.join(__dirname, 'build') + path.sep), 'Use the PoC build directory');
fs.mkdirSync(directory, { recursive: true });
const selected = args.find(value => value.startsWith('--case='))?.slice(7);
assert.ok(!selected || cases.includes(selected), 'Unknown case');
const noScriptComponents = args.includes('--no-script-components');
assert.ok(!noScriptComponents || (!selected && !extension && command !== 'build-web'), 'Use the main lifecycle fixture for --no-script-components');
const requested = noScriptComponents
    ? cases.filter(name => /^(object|asset|builtin)-/.test(name))
    : selected ? [selected] : cases;
if (noScriptComponents) assert.equal(requested.length, 39);
const report = { sourceCommit: git('rev-parse', 'HEAD'), productTree: git('rev-parse', 'HEAD:native/cocos'),
    productDiff: git('diff', 'HEAD', '--name-only', '--', 'cocos', 'native/cocos', 'pal', 'exports', 'cc.config.json'),
    command: process.argv.slice(2), fixture: { path: path.relative(root, fixture), sha256: crypto.createHash('sha256').update(source).digest('hex'),
        ...(extension ? { extension: path.relative(root, extension), extensionSHA256: hash(extension) } : {}) },
    runnerSHA256: hash(__filename), startedUTC: new Date().toISOString(), cases: [], completed: false };
assert.equal(report.productDiff, '', 'Baseline requires unchanged product sources');
const output = path.join(directory, 'results.json');
assert.ok(!fs.existsSync(output), 'Preserve prior evidence; use a fresh output directory');
const save = () => fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');

async function buildWeb() {
    require(path.join(root, 'scripts/ensure-pal.cjs'))();
    const options = { engine: root, out: path.join(directory, 'engine'), platform: 'HTML5', mode: 'BUILD',
        features: ['base', 'gfx-webgl', '2d', 'rich-text', 'graphics', 'mask', 'ui', 'affine-transform', 'custom-pipeline', 'custom-pipeline-builtin-scripts'],
        flags: { DEBUG: args.includes('--debug'), SUPPORT_JIT: true, NET_MODE: 0, SERVER_MODE: false }, moduleFormat: 'system',
        compress: false, sourceMap: false, inlineEnum: true, nativeCodeBundleMode: 'wasm', targets: 'chrome 80' };
    report.options = options;
    await require('@cocos/ccbuild').buildEngine(options);
    report.engine = { path: path.join(directory, 'engine/cc.js'), sha256: hash(path.join(directory, 'engine/cc.js')) };
    report.completed = true; save();
}

async function web() {
    const engine = path.resolve(args[0]); assert.ok(fs.existsSync(engine));
    const template = path.join(__dirname, 'build/graphics-gpu-project/build/web-mobile');
    const chrome = process.env.CC_GPU_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    report.backend = 'HTML5 Chromium'; report.engine = { path: engine, sha256: hash(engine) };
    report.browser = { path: chrome, sha256: hash(chrome) };
    let current, pending, requests = [];
    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, 'http://localhost');
            requests.push(req.method + ' ' + url.pathname);
            if (req.method === 'POST' && url.pathname === '/result') {
                const chunks = []; for await (const chunk of req) chunks.push(chunk);
                const result = JSON.parse(Buffer.concat(chunks).toString());
                assert.equal(result.case, current); res.end('OK'); pending.resolve(result); return;
            }
            let body, mime = 'application/javascript';
            if (url.pathname === '/fixture.js') body = source;
            else if (url.pathname === '/cocos-js/cc.js') body = fs.readFileSync(engine);
            else if (url.pathname === '/index.js') {
                body = fs.readFileSync(path.join(template, 'index.js'), 'utf8').replace('return application.init(engine);',
                    `application.showFPS = false; installCCObjectLifecycleBaseline(engine, ${JSON.stringify(current)}, value => fetch('/result', {method:'POST', body: JSON.stringify(value)})); return application.init(engine);`);
            } else if (url.pathname === '/') {
                const diagnostics = `<script>window.addEventListener('error', event => console.error('R1_STARTUP_ERROR', event.message));</script>`;
                mime = 'text/html'; body = fs.readFileSync(path.join(template, 'index.html'), 'utf8').replace('<!-- Polyfills bundle. -->', diagnostics + '<script src="/fixture.js"></script><!-- Polyfills bundle. -->');
            } else {
                const file = path.resolve(template, '.' + decodeURIComponent(url.pathname));
                assert.ok(file.startsWith(template + path.sep));
                if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
                body = fs.readFileSync(file); mime = { '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css' }[path.extname(file)] || mime;
            }
            res.writeHead(200, { 'Content-Type': mime }); res.end(body);
        } catch (error) { res.writeHead(500); res.end(String(error)); pending?.reject(error); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        for (const name of requested) {
            current = name;
            requests = [];
            const done = new Promise((resolve, reject) => { pending = { resolve, reject }; });
            const profile = path.join(directory, 'browser-' + name);
            const browser = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--ignore-gpu-blocklist', '--enable-logging=stderr',
                '--user-data-dir=' + profile, `http://127.0.0.1:${server.address().port}/`], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
            let stderr = '';
            browser.stderr.on('data', chunk => { stderr += chunk; fs.writeFileSync(path.join(directory, name + '.browser.log'), stderr); });
            browser.on('error', pending.reject);
            browser.on('exit', (code, signal) => pending.reject(Error(`Browser exited before result: ${code}/${signal}`)));
            const timer = setTimeout(() => pending.reject(Error('Web case timed out: ' + name)), 30000);
            try { const result = await done; report.cases.push(result); console.log('R1_WEB ' + name + ' ' + result.status); }
            finally {
                clearTimeout(timer);
                const exited = new Promise(resolve => browser.once('exit', resolve));
                if (browser.exitCode === null && browser.signalCode === null) { if (browser.kill()) await exited; }
                fs.writeFileSync(path.join(directory, name + '.browser.log'), stderr);
                fs.writeFileSync(path.join(directory, name + '.requests.json'), JSON.stringify(requests, null, 2) + '\n'); save();
            }
        }
    } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    report.completed = true; save();
}

function native() {
    const player = path.resolve(args[0]), data = path.resolve(args[1]);
    const captureToFile = args.includes('--file-result');
    report.backend = 'Windows Native V8'; report.player = { path: player, sha256: hash(player) };
    report.engine = { path: path.join(data, 'src/cocos-js/cc.js'), sha256: hash(path.join(data, 'src/cocos-js/cc.js')) };
    const run = path.join(directory, 'player'); fs.mkdirSync(run);
    const resources = path.join(run, 'Resources'); fs.cpSync(data, resources, { recursive: true });
    for (const name of fs.readdirSync(path.dirname(player))) if (name.endsWith('.dll') || name === path.basename(player)) {
        fs.copyFileSync(path.join(path.dirname(player), name), path.join(run, name));
    }
    const mainPath = path.join(resources, 'main.js'), original = fs.readFileSync(mainPath, 'utf8');
    assert.equal(original.split('return application.init(cc);').length, 2);
    for (const name of requested) {
        const writablePath = path.join(run, 'writable', name);
        const isolateWritable = args.includes('--isolated-writable');
        if (isolateWritable) fs.mkdirSync(writablePath, { recursive: true });
        const setWritable = isolateWritable
            ? `jsb.fileUtils.setWritablePath(${JSON.stringify(writablePath.replaceAll('\\', '/') + '/')});` : '';
        const resultFile = path.join(directory, name + '.sample.json');
        const capture = captureToFile
            ? `jsb.fileUtils.writeStringToFile(JSON.stringify(value), ${JSON.stringify(resultFile.replaceAll('\\', '/'))});`
            : "console.log('R1_LIFECYCLE_RESULT ' + JSON.stringify(value));";
        const callback = `value => { ${capture} setTimeout(() => cc.game.end(), 10); }`;
        fs.writeFileSync(mainPath, original.replace('return application.init(cc);', () => source +
            `\n${setWritable}application.showFPS = false; installCCObjectLifecycleBaseline(cc, ${JSON.stringify(name)}, ${callback}); return application.init(cc);`));
        const log = path.join(directory, name + '.player.log'), fd = fs.openSync(log, 'w');
        let result; try { result = spawnSync(path.join(run, path.basename(player)), [], { cwd: run, stdio: ['ignore', fd, fd], windowsHide: true, timeout: 30000,
            env: { ...process.env, CC_NATIVE_FRAME_BASELINE: '0', CC_NATIVE_FRAME_COVERAGE: '0' } }); } finally { fs.closeSync(fd); }
        const json = captureToFile
            ? (fs.existsSync(resultFile) ? fs.readFileSync(resultFile, 'utf8') : undefined)
            : /R1_LIFECYCLE_RESULT (\{[^\r\n]*\})/.exec(fs.readFileSync(log, 'utf8'))?.[1];
        const sample = json ? JSON.parse(json) : { case: name, status: 'process-error', reason: result.error?.message || 'No result marker' };
        assert.equal(sample.case, name);
        sample.process = { exitCode: result.status, signal: result.signal, log, logSHA256: hash(log) };
        report.cases.push(sample); save(); console.log('R1_NATIVE ' + name + ' ' + sample.status);
    }
    report.completed = true; save();
}

(async () => {
    save();
    if (command === 'build-web') await buildWeb();
    else if (command === 'web') await web();
    else native();
    if (command === 'native') report.executionFailed = report.cases.some(row => row.process.exitCode !== 0);
    report.finishedUTC = new Date().toISOString(); save();
    if (report.executionFailed || (command !== 'build-web' && report.cases.some(row => !['observed', 'unavailable'].includes(row.status)))) process.exitCode = 1;
    // ccbuild workers can outlive the completed one-shot build.
    if (command === 'build-web') process.exit(0);
})().catch(error => { report.error = error.stack; save(); console.error(error); process.exitCode = 1; if (command === 'build-web') process.exit(1); });
