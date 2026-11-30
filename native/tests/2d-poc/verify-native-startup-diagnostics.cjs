'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const record=JSON.parse(fs.readFileSync(path.join(root,'docs/acceptance/native-2d-20261130/native-startup-diagnostics-checkpoint.json')));
for(const entry of [...record.sources,...record.evidence])assert.equal(hash(path.resolve(root,entry.path)),entry.sha256,entry.path);
const phase=path.resolve(root,record.directory),read=name=>fs.readFileSync(path.join(phase,name),'utf8'),json=name=>JSON.parse(read(name).replace(/^\uFEFF/,''));
assert.equal(record.gates.startupStability,false);assert.equal(record.gates.runtimeStability,false);assert.equal(record.goalComplete,false);
for(let i=1;i<=10;++i){assert.match(read('debug-root-'+i+'.log'),/PROCESS_EXIT 0/);assert.doesNotMatch(read('debug-root-'+i+'.log'),/SECOND_CHANCE|TIMEOUT/);}
const executed=row=>row.scripts.filter(script=>script.url!=='main.js').flatMap(script=>script.functions.filter(fn=>fn.ranges.some(range=>range.count>0)));
for(const mode of ['formal','debug']){
 const summary=json(mode+'-fresh-results.json');assert.equal(summary.rows.length,20);assert.equal(summary.accepted,false);assert.equal(summary.playerHash,record.player.sha256);
 for(const row of summary.rows){
  assert.equal(row.status,0);assert.equal(hash(row.log),row.logHash);assert.equal(hash(row.playerLog),row.playerLogHash);
  const sample=json(mode+'-fresh-'+row.index+'.json');assert.equal(sample.samples.length,2);assert.equal(sample.records.length,20);
  assert.equal(sample.player,record.player.sha256);assert.equal(sample.engineJS,record.nativeSDK.sha256);
  for(const interval of sample.records)assert.equal(executed(interval).length,0);
 }
}
const controls=json('controls.json');assert.equal(controls.exception>>>0,0xc0000008);assert.equal(controls.exit,17);assert.equal(controls.missing,3);
assert.match(read('exception-control.log'),/FIRST_CHANCE code=c0000008/);assert.match(read('exception-control.log'),/SECOND_CHANCE code=c0000008/);
assert.match(read('exception-control.log'),/DUMP_WRITTEN/);assert.equal(fs.statSync(path.join(phase,'exception-control.log.player.log')).size,0);
assert.ok(fs.statSync(path.join(phase,'exception-control.dmp')).size>0);
assert.match(read('exit-control.log'),/PROCESS_EXIT 17/);assert.doesNotMatch(read('exit-control.log'),/SECOND_CHANCE/);
assert.match(read('missing-control.log'),/CREATE_PROCESS_FAILED/);
for(const entry of record.toolRuns){
 const run=JSON.parse(fs.readFileSync(path.resolve(root,entry.path)));assert.equal(run.rows.length,entry.count);assert.equal(run.accepted,false);assert.equal(run.startupStability,false);
 assert.equal(run.player.sha256,record.player.sha256);
 for(const source of run.sources)assert.equal(hash(source.path),source.sha256);
 for(const row of run.rows){
  assert.equal(row.runnerStatus,0);assert.equal(row.nativeExit,0);assert.equal(hash(row.playerLog),row.playerLogHash);
  const sample=JSON.parse(fs.readFileSync(row.output));assert.equal(sample.samples.length,2);assert.equal(sample.records.length,20);
  for(const interval of sample.records)assert.equal(executed(interval).length,0);
  if(entry.mode==='debug'){const trace=fs.readFileSync(row.debugLog,'utf8');assert.match(trace,/PROCESS_CREATED/);assert.match(trace,/MODULE .*v8.dll/);assert.match(trace,/PROCESS_EXIT 0/);assert.doesNotMatch(trace,/SECOND_CHANCE|TIMEOUT/);}
 }
}
assert.match(read('format.log'),/clang-format version 12.0.1/);
assert.match(read('format.log'),/PASS: whole new C\+\+ diagnostic host/);
assert.equal(record.toolBuild.exitCode,0);assert.ok(record.toolBuild.terminalChunk);
assert.equal(fs.statSync(path.resolve(root,record.originalFailure.playerLog)).size,0);
const deleted=read('cleanup-deleted.jsonl').trim().split(/\r?\n/).map(line=>JSON.parse(line));
assert.equal(deleted.length,1763);assert.equal(record.cleanup.files,deleted.length);assert.equal(record.cleanup.directories,43);
assert.equal(deleted.reduce((sum,row)=>sum+row.bytes,0),record.cleanup.bytes);
const build=path.resolve(root,'native/tests/2d-poc/build');
for(const row of deleted){
 const directory=path.dirname(row.path);assert.equal(path.dirname(directory).toLowerCase(),build.toLowerCase());assert.match(path.basename(directory),/^root-owner-/);
 assert.equal(fs.existsSync(row.path),false);assert.equal(hash(row.source),row.sha256);
}
const restore=json('cleanup-sources.json');assert.equal(restore.length,41);for(const source of restore)assert.equal(hash(source.path),source.sha256);
console.log('NATIVE_STARTUP_DIAGNOSTICS_CHECKPOINT_VERIFIED');
