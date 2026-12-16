import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,chmod,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {betaMatrixEnvironment,configuration,creatorArguments,validateVersion,selectedPackages,assertFreshProject,verifyInstalled,setupState,productionAuditSummary,REGISTRY} from './qa-cli-consumer.mjs';
const script=fileURLToPath(new URL('./qa-cli-consumer.mjs',import.meta.url));
const version='1.1.0-beta.2';
const env=()=>({CLI_VERSION:version,CLI_STARTER:'forge',CLI_COMPOSITION:'core',CLI_MODE:'mixed',PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'postgres',PGDATABASE:'manta_consumer',PGPASSWORD:'private:qa@credential',RUNNER_TEMP:tmpdir()});
async function fixture(t,composition='core'){
 const root=await mkdtemp(path.join(tmpdir(),'registry-consumer-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(path.join(root,'apps/backend'),{recursive:true});
 await writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies:Object.fromEntries(selectedPackages(composition).map(name=>[name,version]))}));
 return root;
}
test('only exact coordinated prereleases are accepted before any child or temporary write',async t=>{
 for(const value of ['latest','stable','1.1.0','1.1.0-alpha.01','1.2.0-beta.1','1.1.0-beta.2\n','1.1.0-beta.2;echo unsafe'])assert.throws(()=>validateVersion(value));
 assert.equal(validateVersion('1.1.0-alpha.0'),'1.1.0-alpha.0');assert.equal(validateVersion(version),version);
 const cwd=await fixture(t);const before=await readdir(cwd);
 const run=spawnSync(process.execPath,[script],{cwd,encoding:'utf8',env:{...process.env,...env(),RUNNER_TEMP:cwd,CLI_VERSION:'latest'}});
 assert.equal(run.status,1);assert.deepEqual(await readdir(cwd),before);assert.ok(!run.stderr.includes(env().PGPASSWORD));
});
test('database URL is encoded from the QA environment and the CLI uses its real install/setup path',()=>{
 const options=configuration(env()),url=new URL(options.databaseUrl);
 assert.equal(decodeURIComponent(url.password),env().PGPASSWORD);assert.equal(url.hostname,'127.0.0.1');
 const args=creatorArguments(options);assert.ok(args.includes('--yes'));assert.ok(!args.includes('--no-storefront'));assert.ok(!args.includes('--composition'));assert.equal(args[args.indexOf('--database')+1],'external');
 for(const bypass of ['--packages-dir','--no-install','--database-url','--skip-db'])assert.ok(!args.includes(bypass));
 assert.throws(()=>configuration({...env(),PGHOST:'production.example.test'}));
});
test('fresh registry boundary rejects inherited lock, vendor and local package references',async t=>{
 const root=await fixture(t);assert.equal((await assertFreshProject(root,'core',version)).length,2);
 for(const name of ['package-lock.json','vendor','node_modules','locks']){
  await writeFile(path.join(root,name),'fixture');await assert.rejects(assertFreshProject(root,'core',version));await rm(path.join(root,name));
 }
 await writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies:{'@mantajs/core':'file:vendor/core.tgz','@mantajs/dashboard':version}}));
 await assert.rejects(assertFreshProject(root,'core',version));
});
test('native npm proxy observes the actual fresh install, delegates official registry and hides raw output',async t=>{
 const root=await fixture(t),npm=path.join(root,'fake-npm.mjs'),marker=path.join(root,'called.json'),receipt=path.join(root,'receipt.json');
 await writeFile(npm,`import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(marker)},JSON.stringify(process.argv.slice(2)));console.log('http://localhost:9000/app/invite?token=private-fixture');`);
 const launch=()=>spawnSync(process.execPath,[script,'--npm-proxy','install','--no-audit'],{cwd:root,encoding:'utf8',env:{...process.env,...env(),CLI_COMPOSITION:'core',QA_REAL_NPM_CLI:npm,QA_PROJECT:root,QA_PREINSTALL_RECEIPT:receipt}});
 const result=launch();assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,'');assert.equal(result.stderr,'');
 assert.ok(JSON.parse(await readFile(marker,'utf8')).includes(`--registry=${REGISTRY}`));
 const observed=JSON.parse(await readFile(receipt,'utf8'));assert.equal(observed.lock,false);assert.equal(observed.vendor,false);assert.equal(observed.packages.length,2);
 await rm(marker);await rm(receipt);await writeFile(path.join(root,'package-lock.json'),'{}');
 assert.equal(launch().status,1);assert.ok(!await readdir(root).then(entries=>entries.includes('called.json')));
});
test('installed packages must be complete, exact and backed by public registry integrity',async t=>{
 const root=await fixture(t),packages={};
 for(const name of selectedPackages('core')){
  const location='node_modules/'+name;await mkdir(path.join(root,location),{recursive:true});
  await writeFile(path.join(root,location,'package.json'),JSON.stringify({name,version}));
  packages[location]={version,resolved:REGISTRY+name+'/-/package.tgz',integrity:'sha512-Zml4dHVyZQ=='};
 }
 const write=()=>writeFile(path.join(root,'package-lock.json'),JSON.stringify({packages}));await write();
 assert.equal(await verifyInstalled(root,'core',version),2);
 packages['node_modules/@mantajs/core'].resolved='file:vendor/core.tgz';await write();await assert.rejects(verifyInstalled(root,'core',version));
 packages['node_modules/@mantajs/core'].resolved=REGISTRY+'@mantajs/core/-/package.tgz';delete packages['node_modules/@mantajs/dashboard'];await write();await assert.rejects(verifyInstalled(root,'core',version));
});
test('native setup evidence verifies private access and real product IDs for replay comparison',async t=>{
 const root=await fixture(t),directory=path.join(root,'apps/backend/.starter');await mkdir(directory,{mode:0o700});await chmod(directory,0o700);
 await writeFile(path.join(directory,'admin-access.json'),JSON.stringify({version:1,kind:'invite',url:'http://localhost:9000/app/invite?token=private-fixture'}),{mode:0o600});
 await writeFile(path.join(directory,'demo-manifest.json'),JSON.stringify({region_id:'reg_fixture',publishable_key:'pk_fixture',products:['prod_b','prod_a']}));
 assert.deepEqual((await setupState(root)).products,['prod_a','prod_b']);
 await writeFile(path.join(directory,'demo-manifest.json'),JSON.stringify({region_id:'reg_fixture',publishable_key:'pk_fixture',products:[{id:'prod_a'}]}));
 await assert.rejects(setupState(root));
});

test('production audit keeps only native numeric counts and rejects unavailable or malformed registry reports',()=>{
 const report={auditReportVersion:2,metadata:{vulnerabilities:{info:0,low:1,moderate:2,high:0,critical:0,total:3}},privateFixture:'http://localhost/invite?token=private'};
 assert.deepEqual(productionAuditSummary(JSON.stringify(report)),report.metadata.vulnerabilities);
 assert.equal(JSON.stringify(productionAuditSummary(JSON.stringify(report))).includes('private'),false);
 for(const value of [{error:{code:'EAI_AGAIN'}},{...report,auditReportVersion:1},{...report,metadata:{vulnerabilities:{...report.metadata.vulnerabilities,high:'0'}}},{...report,metadata:{vulnerabilities:{...report.metadata.vulnerabilities,critical:-1}}}])assert.throws(()=>productionAuditSummary(JSON.stringify(value)));
 assert.throws(()=>productionAuditSummary('not-json'));
});

const omitted=['quotation','sales-proposals','company-credit','bank-transfer','documents','lists','sales-representative','approvals','purchase-rules'].map(name=>'@mantajs/'+name).sort();
const launchNames=['@mantajs/core','@mantajs/dashboard'];
test('registry qualification accepts only the Core composition',()=>{
 assert.throws(()=>selectedPackages('all'));
 assert.throws(()=>configuration({...env(),CLI_COMPOSITION:'all'}));
 assert.deepEqual(selectedPackages('core'),['@mantajs/core','@mantajs/dashboard']);
});
test('fresh launch boundary rejects every omitted package',async t=>{
 const root=await fixture(t,'core');
 const dependencies=Object.fromEntries(launchNames.map(name=>[name,version]));
 const write=()=>writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies}));
 await write();assert.equal((await assertFreshProject(root,'core',version)).length,2);
 for(const name of omitted){
  dependencies[name]=version;await write();await assert.rejects(assertFreshProject(root,'core',version));delete dependencies[name];
 }
});

test('installed launch graph accepts two and rejects omitted optional packages',async t=>{
 const root=await fixture(t,'core'),packages={};
 for(const name of launchNames){
  const location='node_modules/'+name;await mkdir(path.join(root,location),{recursive:true});
  await writeFile(path.join(root,location,'package.json'),JSON.stringify({name,version}));
  packages[location]={version,resolved:REGISTRY+name+'/-/package.tgz',integrity:'sha512-Zml4dHVyZQ=='};
 }
 const write=()=>writeFile(path.join(root,'package-lock.json'),JSON.stringify({packages}));
 await write();assert.equal(await verifyInstalled(root,'core',version),2);
 for(const entry of [{name:'@mantajs/lists'},{optionalDependencies:{other:'npm:@mantajs/lists@1'}}]){
  packages['node_modules/other']=entry;await write();await assert.rejects(verifyInstalled(root,'core',version));delete packages['node_modules/other'];
 }
 for(const name of omitted){
  const location='node_modules/'+name;packages[location]={version,resolved:REGISTRY+name+'/-/package.tgz',integrity:'sha512-Zml4dHVyZQ=='};
  await write();await assert.rejects(verifyInstalled(root,'core',version));delete packages[location];
 }
});

test('only the hosted legacy beta 1 slots exercise the Core matrix',()=>{
 const legacy={...env(),CLI_VERSION:'1.1.0-beta.1',CLI_COMPOSITION:'all'};
 assert.throws(()=>configuration(betaMatrixEnvironment(legacy)));
 const hosted={...legacy,GITHUB_WORKFLOW_REF:'manta-js/mantajs/.github/workflows/cli-consumer.yml@refs/heads/main'};
 assert.equal(configuration(betaMatrixEnvironment(hosted)).composition,'core');
 assert.throws(()=>configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.2'})));
 assert.throws(()=>configuration(betaMatrixEnvironment({...hosted,CLI_COMPOSITION:'invalid'})));
});
