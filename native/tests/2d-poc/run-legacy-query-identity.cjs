'use strict';
// Inspect the helper outside measured operations; preserve the existing fixture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const [playerArg,dataArg,outputArg]=process.argv.slice(2);assert.ok(playerArg&&dataArg&&outputArg);
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const folder=fs.mkdtempSync(path.join(__dirname,'build/legacy-query-identity-'));
const fixtureFile=path.join(__dirname,'object-commit-fixture.js'),runnerFile=path.join(__dirname,'run-object-commit.cjs');
const anchor="call('portableConstruct', () => { node.addComponent(cc.RenderRoot2D); });";
let fixture=fs.readFileSync(fixtureFile,'utf8');assert.equal(fixture.split(anchor).length,2);
fixture=fixture.replace(anchor,"console.log('QUERY_META ' + JSON.stringify({ source: Function.prototype.toString.call(cc.Node._findComponent), same: cc.Node._findComponent === node.constructor._findComponent, require: [].concat(cc.RenderRoot2D._requireComponent || []).map(type => type?.name), before: node._components.map(value => value.constructor.name) })); "+anchor+" console.log('QUERY_AFTER ' + JSON.stringify(node._components.map(value => value.constructor.name)));");
const stagedFixture=path.join(folder,'fixture.js');fs.writeFileSync(stagedFixture,fixture);
let runner=fs.readFileSync(runnerFile,'utf8');
runner=runner.replace("path.join(__dirname, 'object-commit-fixture.js')",'path.resolve('+JSON.stringify(stagedFixture)+')').replaceAll('__dirname',JSON.stringify(__dirname));
const stagedRunner=path.join(folder,'runner.cjs');fs.writeFileSync(stagedRunner,runner);
const innerFile=path.join(folder,'result.json');
const proc=spawnSync(process.execPath,[stagedRunner,path.resolve(playerArg),path.resolve(dataArg),innerFile,'OFF'],{
    encoding:'utf8',windowsHide:true,timeout:130000,env:{...process.env,CC_NATIVE_FRAME_COVERAGE:'1'},
});
fs.writeFileSync(path.join(folder,'driver.log'),proc.stdout+proc.stderr);if(proc.error)throw proc.error;assert.equal(proc.status,0,proc.stdout+proc.stderr);
const result=JSON.parse(fs.readFileSync(innerFile,'utf8')),log=fs.readFileSync(result.logFile,'utf8');
const query=JSON.parse(/QUERY_META (\{[^\r\n]+\})/.exec(log)[1]),after=JSON.parse(/QUERY_AFTER ([^\r\n]+)/.exec(log)[1]);
assert.equal(query.same,true);assert.deepEqual(query.require,['UITransform']);assert.deepEqual(query.before,['UIOpacity']);
assert.deepEqual(after,['UIOpacity','UITransform','RenderRoot2D']);assert.equal(result.log,hash(result.logFile));
assert.equal(result.runner,hash(stagedRunner));assert.equal(result.fixture,hash(stagedFixture));
fs.writeFileSync(path.resolve(outputArg),JSON.stringify({...result,query:{...query,native:query.source.includes('[native code]'),after},
    fixtureSource:hash(fixtureFile),runnerSource:hash(runnerFile),diagnosticRunner:hash(__filename),innerFile,driverLog:hash(path.join(folder,'driver.log'))},null,2)+'\n');
console.log('LEGACY_QUERY_IDENTITY_VERIFIED '+JSON.stringify({native:query.source.includes('[native code]'),after}));
