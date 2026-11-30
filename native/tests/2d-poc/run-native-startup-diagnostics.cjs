'use strict';
// Run the real Root ownership fixture with the ordinary spawn path or with
// a standalone Windows debugger. Debugger observations never accept stability.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const cp = require('node:child_process'), assert = require('node:assert/strict');
if (require.main !== module && process.env.CC_STARTUP_DEBUG_HELPER) {
    const spawn = cp.spawnSync;
    cp.spawnSync = (executable, args, options) => {
        assert.deepEqual(args, []);
        const log = path.join(options.cwd, 'startup-debug.log'), dump = path.join(options.cwd, 'startup-debug.dmp');
        const result = spawn(process.env.CC_STARTUP_DEBUG_HELPER, [executable, log, dump], options);
        const output = log + '.player.log';
        if (fs.existsSync(output)) fs.writeSync(options.stdio[1], fs.readFileSync(output));
        return result;
    };
} else if (require.main === module) {
    const [playerArg, dataArg, outputArg, countArg, helperArg] = process.argv.slice(2), count = Number(countArg);
    assert.ok(playerArg && dataArg && outputArg && Number.isInteger(count) && count > 0 && count <= 100,
        'player.exe data output-directory count [startup-debugger.exe]');
    const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    const player = path.resolve(playerArg), data = path.resolve(dataArg), helper = helperArg && path.resolve(helperArg);
    assert.ok(fs.existsSync(player) && fs.existsSync(path.join(data, 'main.js')) && (!helper || fs.existsSync(helper)));
    fs.mkdirSync(path.resolve(outputArg), {recursive:true});
    const directory = fs.mkdtempSync(path.join(path.resolve(outputArg), helper ? 'startup-debug-' : 'startup-formal-'));
    const runner = path.join(__dirname, 'run-root-owner.cjs'), fixture = path.join(__dirname, 'root-owner-fixture.js');
    const report = {directory, variant:helper?'debug':'formal', requested:count, accepted:false,
        diagnosticOnly:true, performanceComparable:false, startupStability:false,
        player:{path:player,sha256:hash(player)}, engineJS:hash(path.join(data,'src/cocos-js/cc.js')),
        helper:helper?{path:helper,sha256:hash(helper)}:null,
        sources:[__filename,runner,fixture].map(file=>({path:file,sha256:hash(file)})), rows:[]};
    const record = path.join(directory, 'results.json');
    console.log('Startup diagnostics:', record);
    for (let index = 1; index <= count; ++index) {
        const log = path.join(directory, index+'.log'), output = path.join(directory,index+'.json'), fd = fs.openSync(log,'w');
        let result;
        try {
            const env = {...process.env,CC_NATIVE_FRAME_COVERAGE:'1'};
            delete env.CC_STARTUP_DEBUG_HELPER;
            if(helper) env.CC_STARTUP_DEBUG_HELPER=helper;
            result = cp.spawnSync(process.execPath,[...(helper?['--require',__filename]:[]),runner,player,data,output,'ON'],
                {cwd:path.resolve(__dirname,'../../..'),stdio:['ignore',fd,fd],env,timeout:150000,windowsHide:true});
        } finally {fs.closeSync(fd);}
        const text = fs.readFileSync(log,'utf8'), match = /Root owner log: ([^\r\n]+)/.exec(text);
        const playerLog = match?.[1], nativeExit = /actual:\s*(\d+)/.exec(text);
        const row = {index,runnerStatus:result.status,nativeExit:nativeExit?Number(nativeExit[1]):result.status===0?0:null,
            error:result.error?.message||null,log,logHash:hash(log),output:fs.existsSync(output)?output:null,
            playerLog,playerLogBytes:playerLog&&fs.existsSync(playerLog)?fs.statSync(playerLog).size:null,
            playerLogHash:playerLog&&fs.existsSync(playerLog)?hash(playerLog):null};
        if(helper&&playerLog) {
            row.debugLog=path.join(path.dirname(playerLog),'startup-debug.log');
            if(fs.existsSync(row.debugLog))row.debugLogHash=hash(row.debugLog);
            const dump=path.join(path.dirname(playerLog),'startup-debug.dmp');
            if(fs.existsSync(dump)){row.dump=dump;row.dumpHash=hash(dump);}
        }
        report.rows.push(row);
        fs.writeFileSync(record+'.tmp',JSON.stringify(report,null,2)+'\n');fs.renameSync(record+'.tmp',record);
        console.log(JSON.stringify(row));
        if(result.status!==0){process.exitCode=1;break;}
    }
}
