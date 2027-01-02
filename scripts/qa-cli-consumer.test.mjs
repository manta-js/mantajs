import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,chmod,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {publicLock,assertTemplateConversion,betaMatrixEnvironment,configuration,creatorArguments,validateVersion,selectedPackages,assertFreshProject,verifyInstalled,setupState,productionAuditSummary,REGISTRY} from './qa-cli-consumer.mjs';
const script=fileURLToPath(new URL('./qa-cli-consumer.mjs',import.meta.url));
const sourceVersion=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const version='1.1.0-beta.5',previous='1.1.0-beta.1';
const integrity='sha512-'+Buffer.alloc(64,2).toString('base64');
const entry=name=>({version,resolved:REGISTRY+name+'/-/'+name.split('/')[1]+'-'+version+'.tgz',integrity});
async function locked(t,starter='forge',composition='core'){
 const project=await fixture(t,composition),workspaces=['apps/backend','apps/storefront'];
 const packages={'':{name:'commerce',version:'0.1.0',workspaces}};
 for(const [dir,name] of [['apps/backend','manta-backend'],['apps/storefront','starter-'+starter]]){
  await mkdir(path.join(project,dir),{recursive:true});
  packages[dir]={name,version:'0.1.0'};
  packages['node_modules/'+name]={link:true,resolved:dir};
 }
 for(const name of selectedPackages(composition))packages['node_modules/'+name]=entry(name);
 packages['apps/backend'].dependencies=Object.fromEntries(selectedPackages(composition).map(n=>[n,version]));
 for(const dir of ['',...workspaces])await writeFile(path.join(project,dir,'package.json'),JSON.stringify(packages[dir]));
 const lock={name:'commerce',version:'0.1.0',lockfileVersion:3,requires:true,packages,manta:{compositionSchema:2}};
 const file=path.join(project,'package-lock.json');
 await writeFile(file,JSON.stringify(lock));
 const template=structuredClone(lock);
 template.name=template.packages[''].name='template';
 for(const name of selectedPackages(composition)){
  const tar='vendor/mantajs-'+name.split('/')[1]+'-'+version+'.tgz';
  template.packages['apps/backend'].dependencies[name]='file:../../'+tar;
  template.packages['node_modules/'+name].resolved='file:'+tar;
 }
 const source=path.join(project,'template.json');await writeFile(source,JSON.stringify(template));
 return {project,file,source,lock};
}
const env=()=>({CLI_VERSION:version,CLI_STARTER:'forge',CLI_COMPOSITION:'core',CLI_MODE:'mixed',PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'postgres',PGDATABASE:'manta_consumer',PGPASSWORD:'private:qa@credential',RUNNER_TEMP:tmpdir()});
async function fixture(t,composition='core'){
 const root=await mkdtemp(path.join(tmpdir(),'registry-consumer-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(path.join(root,'apps/backend'),{recursive:true});
 await writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies:Object.fromEntries(selectedPackages(composition).map(name=>[name,version]))}));
 return root;
}
test('only exact coordinated prereleases are accepted before any child or temporary write',async t=>{
 for(const value of ['latest','stable','1.1.0-beta.5-dev.0','1.1.0','1.1.0-alpha.01','1.2.0-beta.1','1.1.0-beta.2\n','1.1.0-beta.2;echo unsafe'])assert.throws(()=>validateVersion(value));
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
test('beta 1 alone retains its legacy registry install without a lock',async t=>{
 const version=previous,root=await fixture(t);
 await writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies:Object.fromEntries(selectedPackages('core').map(n=>[n,version]))}));assert.equal((await assertFreshProject(root,'core',version)).length,2);
 for(const name of ['package-lock.json','vendor','node_modules','locks']){
  await writeFile(path.join(root,name),'fixture');await assert.rejects(assertFreshProject(root,'core',version));await rm(path.join(root,name));
 }
 await writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({dependencies:{'@mantajs/core':'file:vendor/core.tgz','@mantajs/dashboard':version}}));
 await assert.rejects(assertFreshProject(root,'core',version));
});
test('native npm proxy observes the actual fresh install, delegates official registry and hides raw output',async t=>{
 const {project:root,source}=await locked(t),npm=path.join(root,'fake-npm.mjs'),marker=path.join(root,'called.json'),receipt=path.join(root,'receipt.json');
 await writeFile(npm,`import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(marker)},JSON.stringify(process.argv.slice(2)));console.log('http://localhost:9000/app/invite?token=private-fixture');`);
 const launch=(verb='ci')=>spawnSync(process.execPath,[script,'--npm-proxy',verb,'--no-audit','--no-fund'],{cwd:root,encoding:'utf8',env:{...process.env,...env(),CLI_COMPOSITION:'core',QA_REAL_NPM_CLI:npm,QA_PROJECT:root,QA_TEMPLATE_LOCK:source,QA_PREINSTALL_RECEIPT:receipt}});
 assert.equal(launch('install').status,1);
 const result=launch();assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,'');assert.equal(result.stderr,'');
 assert.ok(JSON.parse(await readFile(marker,'utf8')).includes(`--registry=${REGISTRY}`));
 const observed=JSON.parse(await readFile(receipt,'utf8'));assert.equal(observed.lock,true);assert.match(observed.sha256,/^[a-f0-9]{64}$/);assert.equal(observed.sha256,observed.afterSha256);assert.equal(observed.vendor,false);assert.equal(observed.packages.length,2);
 await rm(marker);await rm(receipt);await writeFile(path.join(root,'package-lock.json'),'{}');
 assert.equal(launch().status,1);assert.ok(!await readdir(root).then(entries=>entries.includes('called.json')));
});
test('installed packages must be complete, exact and backed by public registry integrity',async t=>{
 const {project:root,lock}=await locked(t),{packages}=lock;
 for(const name of selectedPackages('core')){
  const location='node_modules/'+name;await mkdir(path.join(root,location),{recursive:true});
  await writeFile(path.join(root,location,'package.json'),JSON.stringify({name,version}));
  packages[location]=entry(name);
 }
 const write=()=>writeFile(path.join(root,'package-lock.json'),JSON.stringify(lock));await write();
 assert.equal(await verifyInstalled(root,'core',version),2);
 packages['node_modules/@mantajs/core'].resolved='file:vendor/core.tgz';await write();await assert.rejects(verifyInstalled(root,'core',version));
 packages['node_modules/@mantajs/core']=entry('@mantajs/core');delete packages['node_modules/@mantajs/dashboard'];await write();await assert.rejects(verifyInstalled(root,'core',version));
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
test('registry qualification keeps Core implicit and opts into Sales Desk from beta 5',()=>{
 const options=configuration({...env(),CLI_COMPOSITION:'sales-desk'});
 const args=creatorArguments(options);assert.equal(args[args.indexOf('--composition')+1],'sales-desk');
 assert.deepEqual(selectedPackages('sales-desk'),[...launchNames,'@mantajs/sales-proposals']);
 for(const CLI_VERSION of ['1.1.0-beta.4','1.1.0-alpha.9'])assert.throws(()=>configuration({...env(),CLI_VERSION,CLI_COMPOSITION:'sales-desk'}));
 assert.throws(()=>selectedPackages('all'));
 assert.throws(()=>configuration({...env(),CLI_COMPOSITION:'all'}));
 assert.deepEqual(selectedPackages('core'),['@mantajs/core','@mantajs/dashboard']);
});
test('fresh launch boundary rejects every omitted package',async t=>{
 const {project:root}=await locked(t);
 const dependencies=Object.fromEntries(launchNames.map(name=>[name,version]));
 const write=()=>writeFile(path.join(root,'apps/backend/package.json'),JSON.stringify({name:'manta-backend',version:'0.1.0',dependencies}));
 await write();assert.equal((await assertFreshProject(root,'core',version)).length,2);
 for(const name of omitted){
  dependencies[name]=version;await write();await assert.rejects(assertFreshProject(root,'core',version));delete dependencies[name];
 }
});

test('installed launch graph accepts two and rejects omitted optional packages',async t=>{
 const {project:root,lock}=await locked(t),{packages}=lock;
 for(const name of launchNames){
  const location='node_modules/'+name;await mkdir(path.join(root,location),{recursive:true});
  await writeFile(path.join(root,location,'package.json'),JSON.stringify({name,version}));
  packages[location]=entry(name);
 }
 const write=()=>writeFile(path.join(root,'package-lock.json'),JSON.stringify(lock));
 await write();assert.equal(await verifyInstalled(root,'core',version),2);
 for(const entry of [{name:'@mantajs/lists'},{optionalDependencies:{other:'npm:@mantajs/lists@1'}}]){
  packages['node_modules/other']=entry;await write();await assert.rejects(verifyInstalled(root,'core',version));delete packages['node_modules/other'];
 }
 for(const name of omitted){
  const location='node_modules/'+name;packages[location]=entry(name);
  await write();await assert.rejects(verifyInstalled(root,'core',version));delete packages[location];
 }
});

test('Sales Desk requires three exact registry packages and excludes every other extension',async t=>{
 const composition='sales-desk',names=[...launchNames,'@mantajs/sales-proposals'];
 const {project,file,lock}=await locked(t,'manta',composition);
 const fresh=()=>assertFreshProject(project,composition,version);
 const installed=()=>verifyInstalled(project,composition,version);
 const write=value=>writeFile(file,JSON.stringify(value));
 assert.deepEqual(await fresh(),names);
 await assert.rejects(assertFreshProject(project,'core',version));
 const key='node_modules/@mantajs/sales-proposals';
 const rejected=[
  x=>delete x[key],x=>x[key].version=previous,x=>delete x[key].integrity,
  x=>x[key].resolved=entry('@mantajs/core').resolved,
  ...omitted.filter(name=>!names.includes(name)).map(name=>x=>x['node_modules/'+name]=entry(name)),
 ];
 for(const change of rejected){
  const copy=structuredClone(lock);change(copy.packages);await write(copy);await assert.rejects(fresh());
 }
 await write(lock);
 for(const name of names){
  const dir=path.join(project,'node_modules',name);await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'package.json'),JSON.stringify({name,version}));
 }
 assert.equal(await installed(),3);
 await assert.rejects(verifyInstalled(project,'core',version));
 for(const change of rejected){
  const copy=structuredClone(lock);change(copy.packages);await write(copy);await assert.rejects(installed());
 }
 await write(lock);
 await writeFile(path.join(project,key,'package.json'),JSON.stringify({name:names[2],version:previous}));
 await assert.rejects(installed());
});

test('only the hosted legacy beta 1 through beta 4 slots exercise the Core matrix',()=>{
 const legacy={...env(),CLI_VERSION:'1.1.0-beta.1',CLI_COMPOSITION:'all'};
 assert.throws(()=>configuration(betaMatrixEnvironment(legacy)));
 const hosted={...legacy,GITHUB_WORKFLOW_REF:'manta-js/mantajs/.github/workflows/cli-consumer.yml@refs/heads/main'};
 assert.equal(configuration(betaMatrixEnvironment(hosted)).composition,'core');
 assert.equal(configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.4'})).composition,'core');
 assert.equal(configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.2'})).composition,'core');
 assert.equal(configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.3'})).composition,'core');
 assert.throws(()=>configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.5'})));
 assert.throws(()=>configuration(betaMatrixEnvironment({...hosted,CLI_VERSION:'1.1.0-beta.4',GITHUB_WORKFLOW_REF:'other'})));
 assert.throws(()=>configuration(betaMatrixEnvironment({...hosted,CLI_COMPOSITION:'invalid'})));
});
test('the current beta requires a public v3 Core graph and matching workspace manifests',async t=>{
 const {project,file,lock}=await locked(t);
 const check=()=>assertFreshProject(project,'core',version);
 assert.deepEqual(await check(),launchNames);
 for(const change of [
  x=>x.lockfileVersion=2,
  x=>delete x.packages['apps/storefront'],
  x=>x.packages['apps/backend'].dependencies['@mantajs/core']=previous,
  x=>x.packages['node_modules/@mantajs/core'].resolved=REGISTRY+'@mantajs/dashboard/-/dashboard-'+version+'.tgz',
  x=>x.packages['node_modules/@mantajs/dashboard'].integrity='sha512-abc',
  x=>delete x.packages['node_modules/@mantajs/core'].integrity,
  x=>x.packages['node_modules/x']={...entry('@mantajs/core'),resolved:'file:vendor/x.tgz'},
  x=>x.packages['node_modules/x']={...entry('@mantajs/core'),resolved:'https://example.test/x.tgz'},
  x=>x.packages['node_modules/x']={link:true,resolved:'../outside'},
  x=>x.packages['node_modules/@mantajs/lists']=entry('@mantajs/lists'),
 ]){
  const copy=structuredClone(lock);change(copy);await writeFile(file,JSON.stringify(copy));await assert.rejects(check());
 }
 await rm(file);await assert.rejects(check());
});
test('npm ci is rejected on changed vendor integrity or even whitespace drift after installation',async t=>{
 const {project,file,source,lock}=await locked(t,'manta');
 const receipt=path.join(project,'receipt.json'),npm=path.join(project,'npm.mjs');
 const launch=()=>spawnSync(process.execPath,[script,'--npm-proxy','ci','--no-audit','--no-fund'],{cwd:project,env:{...process.env,...env(),CLI_STARTER:'manta',QA_REAL_NPM_CLI:npm,QA_PROJECT:project,QA_TEMPLATE_LOCK:source,QA_PREINSTALL_RECEIPT:receipt}});
 await writeFile(npm,"import {appendFileSync} from 'node:fs';appendFileSync('package-lock.json',' ');");
 const original=JSON.stringify(lock);
 lock.packages['node_modules/@mantajs/core'].integrity='sha512-'+Buffer.alloc(64,3).toString('base64');
 await writeFile(file,JSON.stringify(lock));
 assert.equal(launch().status,1);assert.equal(await readFile(file,'utf8'),JSON.stringify(lock));
 await writeFile(file,original);assert.equal(launch().status,1);assert.equal(await readFile(file,'utf8'),original+' ');
 assert.ok(!(await readdir(project)).includes('receipt.json'));
});
for(const starter of ['manta','forge'])for(const composition of ['core','sales-desk']){
test(starter+' '+composition+' full template keeps its exact npm graph when only vendor references become public',async t=>{
 const suffix=composition==='sales-desk'?'-sales-desk':'';
 const project=await fixture(t,composition),source=fileURLToPath(new URL('../packages/create-manta-app/application/locks/'+starter+suffix+'.json',import.meta.url));
 const lock=JSON.parse(await readFile(source,'utf8'));
 lock.name=lock.packages[''].name='commerce';
 assert.equal(lock.packages['apps/storefront'].name,'starter-'+starter);
 for(const name of selectedPackages(composition)){
  const item=lock.packages['node_modules/'+name];
  assert.equal(item.version,sourceVersion);
  lock.packages['apps/backend'].dependencies[name]=sourceVersion;
  item.resolved=REGISTRY+name+'/-/'+name.split('/')[1]+'-'+sourceVersion+'.tgz';
 }
 for(const location of ['',...lock.packages[''].workspaces]){
  await mkdir(path.join(project,location),{recursive:true});
  await writeFile(path.join(project,location,'package.json'),JSON.stringify(lock.packages[location]));
 }
 // Keep development tarball identities intact. Registry qualification separately rejects dev versions.
 await publicLock(project,sourceVersion,JSON.stringify(lock),composition);
 await assertTemplateConversion(source,lock,sourceVersion,composition);
 lock.packages['node_modules/'+selectedPackages(composition).at(-1)].integrity=integrity;
 await assert.rejects(assertTemplateConversion(source,lock,sourceVersion,composition));
});
test(starter+' '+composition+' proxy checks template integrity before ci and preserves the exact graph',async t=>{
 const {project,source,file,lock}=await locked(t,starter,composition);
 const receipt=path.join(project,'receipt.json'),npm=path.join(project,'mock-npm.mjs');
 await writeFile(npm,"import assert from 'node:assert/strict';assert.deepEqual(process.argv.slice(2),['ci','--no-audit','--no-fund','--registry=https://registry.npmjs.org/']);");
 const run=()=>spawnSync(process.execPath,[script,'--npm-proxy','ci','--no-audit','--no-fund'],{cwd:project,env:{...process.env,...env(),CLI_STARTER:starter,CLI_COMPOSITION:composition,QA_REAL_NPM_CLI:npm,QA_PROJECT:project,QA_TEMPLATE_LOCK:source,QA_PREINSTALL_RECEIPT:receipt}});
 const changed=structuredClone(lock);
 changed.packages['node_modules/'+selectedPackages(composition).at(-1)].integrity='sha512-'+Buffer.alloc(64,3).toString('base64');
 await writeFile(file,JSON.stringify(changed));assert.equal(run().status,1);
 assert.ok(!(await readdir(project)).includes('receipt.json'));
 await writeFile(file,JSON.stringify(lock));const result=run();
 assert.equal(result.status,0,result.stderr.toString());
 const printed=JSON.parse(await readFile(receipt,'utf8'));
 assert.deepEqual(printed.packages,selectedPackages(composition));assert.equal(printed.version,version);
 assert.equal(printed.command,'ci');assert.equal(printed.sha256,printed.afterSha256);
});
}

test('hosted CLI matrix covers both compositions starting with beta 5',()=>{
 const rows=release=>{
  const result=spawnSync(process.execPath,[script,'--matrix'],{env:{CLI_VERSION:release},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout).include;
 };
 const core=[
  {node:'22.23.4',starter:'manta',composition:'core',mode:'b2b'},
  {node:'22.23.4',starter:'forge',composition:'core',mode:'mixed'},
  {node:'24.14.1',starter:'manta',composition:'core',mode:'mixed'},
  {node:'24.14.1',starter:'forge',composition:'core',mode:'b2b'}
 ];
 for(const release of ['1.1.0-alpha.3','1.1.0-beta.4'])assert.deepEqual(rows(release),core);
 for(const release of [version,'1.1.0-beta.7'])assert.deepEqual(rows(release),[...core,...core.map(row=>({...row,composition:'sales-desk'}))]);
 for(const v of ['1.1.0-beta.8','1.1.0-beta.9','1.1.0-beta.10']){
  const profiles=rows(v);assert.deepEqual(profiles,[...rows(version),...core.map(row=>({...row,composition:'sales-desk-approvals'}))]);
  for(const profile of profiles)assert.equal(creatorArguments({...profile,version:v}).includes('--composition'),profile.composition!=='sales-desk-approvals');
 }
 const invalid=spawnSync(process.execPath,[script,'--matrix'],{env:{CLI_VERSION:'latest'},encoding:'utf8'});
 assert.equal(invalid.status,1);
 assert.equal(invalid.stdout,'');
});
test('the creator packaging repair exercises all profiles with a locked runtime',()=>{
 const version='1.1.0-beta.9.1';
 const matrix=spawnSync(process.execPath,[script,'--matrix'],{env:{CLI_VERSION:version},encoding:'utf8'});
 assert.equal(JSON.parse(matrix.stdout).include.length,12);
 assert.ok(creatorArguments({version,composition:'core'}).includes('core'));
});
