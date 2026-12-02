'use strict';
// Native language-constraint gate. Compiles each core translation unit with the real engine defines/includes
// taken from a configured build.ninja, but with RTTI and C++ exceptions disabled, and records:
//   - RTTI/exception uses (MSVC C4541 typeid/dynamic_cast on polymorphic types, C4530 try/catch/throw),
//   - the include edges from engine sources into binding/VM headers.
// Usage: node check-core-isolation.cjs <build-dir> <output.json> [--baseline <baseline.json>] [--source <file>]...
// With --baseline the run fails when any (file, code) count grows or more translation units fail.
// Binding/VM include edges are diagnostic only: preserve the original se/native object integration.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn } = require('node:child_process');

const args = process.argv.slice(2);
const positional = [], extraSources = [];
let baselineFile;
for (let i = 0; i < args.length; ++i) {
    if (args[i] === '--baseline') baselineFile = args[++i];
    else if (args[i] === '--source') extraSources.push(path.resolve(args[++i]));
    else positional.push(args[i]);
}
const [buildDirArg, outputArg] = positional;
if (!buildDirArg || !outputArg) {
    console.error('usage: node check-core-isolation.cjs <build-dir> <output.json> [--baseline <file>] [--source <file>]...');
    process.exit(2);
}
const nativeRoot = path.resolve(__dirname, '../../');
const coreRoot = path.join(nativeRoot, 'cocos/core');
const vcvars = process.env.CC_VCVARS64 || 'C:/Program Files/Microsoft Visual Studio/18/Community/VC/Auxiliary/Build/vcvars64.bat';
const buildDir = path.resolve(buildDirArg);
const ninja = fs.readFileSync(path.join(buildDir, 'build.ninja'), 'utf8').split(/\r?\n/);
const variable = name => {
    const prefix = `  ${name} = `;
    const line = ninja.find(entry => entry.startsWith(prefix));
    if (!line) throw new Error(`build.ninja has no ${name}`);
    return line.slice(prefix.length);
};

const listSources = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? listSources(full) : entry.name.endsWith('.cpp') ? [full] : [];
});
const sources = [...listSources(coreRoot), ...extraSources].sort();

const objects = fs.mkdtempSync(path.join(os.tmpdir(), 'core-isolation-'));
const responseFile = path.join(objects, 'flags.rsp');
fs.writeFileSync(responseFile, [
    '/nologo', '/c', `/Fo${objects}\\`, '/std:c++17', '/bigobj', '/showIncludes', '/GR-', '/EHs-c-', '/D_HAS_EXCEPTIONS=0',
    '/we4530', '/we4541', '/wd4018', '/wd4244', '/wd4267', '/wd4305', '/wd4819', '/wd4996', '/utf-8',
    variable('DEFINES'), variable('INCLUDES'),
].join(' '), 'ascii');

const toRelative = file => path.relative(nativeRoot, path.resolve(file)).replaceAll('\\', '/');
const insideEngine = file => {
    const relative = toRelative(file);
    return relative.startsWith('cocos/') && !relative.startsWith('..');
};
const isVmHeader = relative => /^cocos\/bindings\//.test(relative) || /(^|\/)(v8|libplatform|jsvm|napi|sm)(\/|\.h$)/.test(relative);

function compile(source) {
    return new Promise((resolve, reject) => {
        const command = `call "${vcvars}" >nul && set VSLANG=1033 && cl @"${responseFile}" "${source}"`;
        const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command], { windowsHide: true, windowsVerbatimArguments: true, env: { ...process.env, VSLANG: '1033' } });
        let text = '';
        child.stdout.on('data', data => { text += data.toString('latin1'); });
        child.stderr.on('data', data => { text += data.toString('latin1'); });
        child.on('error', reject);
        child.on('close', code => resolve({ source, code, text }));
    });
}

function analyze({ source, code, text }) {
    const diagnostics = [], compileErrors = [], edges = new Set();
    const stack = [];
    for (const line of text.split(/\r?\n/)) {
        // cl localizes the showIncludes prefix; the path always follows the second colon.
        const include = /^[^:]+:[^:]+:(\s+)([A-Za-z]:[\\/].+)$/.exec(line);
        if (include) {
            const depth = include[1].length - 2, file = include[2].trim();
            stack.length = depth;
            stack[depth] = file;
            const parent = depth > 0 ? stack[depth - 1] : source;
            if (insideEngine(parent) && isVmHeader(toRelative(file)) && !isVmHeader(toRelative(parent))) edges.add(`${toRelative(parent)} -> ${toRelative(file)}`);
            continue;
        }
        const diagnostic = /^(.+?)\((\d+)\): (?:error|fatal error) (C\d+):/.exec(line);
        if (!diagnostic) continue;
        const [, file, lineNumber, id] = diagnostic;
        if (id === 'C4530' || id === 'C4541') {
            if (insideEngine(file)) diagnostics.push({ file: toRelative(file), line: Number(lineNumber), code: id });
        } else {
            compileErrors.push(`${toRelative(file)}(${lineNumber}): ${id}`);
        }
    }
    return { source: toRelative(source), exitCode: code, diagnostics, compileErrors, edges: [...edges] };
}

async function main() {
    const results = [];
    const pending = sources.slice();
    const worker = async () => {
        while (pending.length) results.push(analyze(await compile(pending.shift())));
    };
    await Promise.all(Array.from({ length: Math.min(6, os.cpus().length) }, worker));
    fs.rmSync(objects, { recursive: true, force: true });
    results.sort((a, b) => a.source.localeCompare(b.source));

    const counts = {}, edges = new Set(), seen = new Set();
    for (const result of results) {
        for (const item of result.diagnostics) {
            const key = `${item.file}:${item.line}:${item.code}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const group = `${item.file}|${item.code}`;
            counts[group] = (counts[group] || 0) + 1;
        }
        result.edges.forEach(edge => edges.add(edge));
    }
    const summary = {
        sources: results.length,
        sourcesWithCompileErrors: results.filter(result => result.compileErrors.length).length,
        rttiUses: Object.entries(counts).filter(([key]) => key.endsWith('|C4541')).reduce((sum, [, value]) => sum + value, 0),
        exceptionUses: Object.entries(counts).filter(([key]) => key.endsWith('|C4530')).reduce((sum, [, value]) => sum + value, 0),
        vmIncludeEdges: edges.size,
    };
    const report = {
        tool: 'check-core-isolation.cjs',
        flags: '/GR- /EHs-c- /D_HAS_EXCEPTIONS=0 /we4530 /we4541',
        vmIncludeEdgesDiagnosticOnly: true,
        summary,
        counts: Object.fromEntries(Object.entries(counts).sort()),
        vmIncludeEdges: [...edges].sort(),
        compileErrors: results.filter(result => result.compileErrors.length).map(result => ({ source: result.source, errors: result.compileErrors.slice(0, 5) })),
    };
    fs.writeFileSync(path.resolve(outputArg), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(summary));

    if (baselineFile) {
        const baseline = JSON.parse(fs.readFileSync(path.resolve(baselineFile), 'utf8'));
        const regressions = [];
        for (const [key, value] of Object.entries(report.counts)) {
            if (value > (baseline.counts[key] || 0)) regressions.push(`${key} ${baseline.counts[key] || 0} -> ${value}`);
        }
        if (report.compileErrors.length > baseline.compileErrors.length) regressions.push('more translation units fail to compile');
        if (regressions.length) {
            console.error(`native language-constraint regressions:\n${regressions.join('\n')}`);
            process.exitCode = 1;
        }
    }
}

main().catch(error => { console.error(error); process.exit(2); });
