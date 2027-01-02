import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {chmod,lstat,mkdir,mkdtemp,readdir,readFile,realpath,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const REGISTRY='https://registry.npmjs.org/';
export function selectedPackages(composition){
 if(composition==='sales-desk-approvals')return ['@mantajs/approvals',...selectedPackages('sales-desk')];
 if(composition==='sales-desk')return ['@mantajs/core','@mantajs/dashboard','@mantajs/sales-proposals'];
 requireValue(composition==='core','Invalid composition');
 return ['@mantajs/core','@mantajs/dashboard'];
}
function requireValue(condition,message){if(!condition)throw new Error(message);}
export function validateVersion(version){
 if(version==='1.1.0-beta.9.1')return version;
 requireValue(typeof version==='string'&&/^1\.1\.0-(?:alpha|beta)\.(?:0|[1-9]\d*)$/.test(version)&&version.length<64,'Choose an exact 1.1.0 alpha.N or beta.N release');
 return version;
}
export function supportsSalesDesk(version){
 return version==='1.1.0-beta.9.1'||/^1\.1\.0-beta\./.test(version)&&Number(version.split('.').at(-1))>=5;
}
function hasApprovals(version){return version==='1.1.0-beta.9.1'||supportsSalesDesk(version)&&Number(version.split(".").at(-1))>=8;}
function consumerMatrix(version){
 validateVersion(version);
 const core=[
  {node:'22.23.4',starter:'manta',composition:'core',mode:'b2b'},
  {node:'22.23.4',starter:'forge',composition:'core',mode:'mixed'},
  {node:'24.14.1',starter:'manta',composition:'core',mode:'mixed'},
  {node:'24.14.1',starter:'forge',composition:'core',mode:'b2b'}
 ];
 const desk=supportsSalesDesk(version)?core.map(row=>({...row,composition:'sales-desk'})):[];
 const defaults=hasApprovals(version)?core.map(row=>({...row,composition:'sales-desk-approvals'})):[];
 return {include:[...core,...desk,...defaults]};
}
function validateComposition(composition,version){
 selectedPackages(composition);
 if(composition==='sales-desk-approvals')requireValue(hasApprovals(version),'Approvals requires beta 8 or later');
 if(composition==='sales-desk')requireValue(supportsSalesDesk(version),'Sales Desk requires beta 5 or later');
}
export function configuration(env=process.env){
 const {CLI_VERSION:version,CLI_STARTER:starter,CLI_COMPOSITION:composition,CLI_MODE:mode}=env;
 validateVersion(version);
 requireValue(['manta','forge'].includes(starter),'Invalid starter');
 validateComposition(composition,version);
 requireValue(['b2b','mixed'].includes(mode),'Invalid commerce mode');
 requireValue(['127.0.0.1','localhost'].includes(env.PGHOST),'QA PostgreSQL must be local');
 requireValue(/^\d+$/.test(env.PGPORT??'')&&Number(env.PGPORT)>=1024&&Number(env.PGPORT)<=65535,'Invalid QA PostgreSQL port');
 requireValue(env.PGUSER==='postgres'&&env.PGDATABASE==='manta_consumer'&&typeof env.PGPASSWORD==='string'&&env.PGPASSWORD.length>0,'Missing disposable PostgreSQL credentials');
 requireValue(typeof env.RUNNER_TEMP==='string'&&path.isAbsolute(env.RUNNER_TEMP),'RUNNER_TEMP must be an absolute temporary directory');
 const database=new URL(`postgresql://${env.PGHOST}:${env.PGPORT}/${env.PGDATABASE}`);
 database.username=env.PGUSER;database.password=env.PGPASSWORD;
 return {version,starter,composition,mode,databaseUrl:database.href};
}
export function creatorArguments(config){
 selectedPackages(config.composition);
 return ['commerce','--yes',...(config.composition==='sales-desk'||(config.composition==='core'&&hasApprovals(config.version))?['--composition',config.composition]:[]),'--database','external','--starter',config.starter,'--mode',config.mode,'--no-start','--no-browser'];
}
export function productionAuditSummary(raw){
 const value=JSON.parse(raw),counts=value?.metadata?.vulnerabilities;
 requireValue(value.auditReportVersion===2&&counts&&typeof counts==='object','Native dependency audit result unavailable');
 const summary=Object.fromEntries(['info','low','moderate','high','critical','total'].map(key=>{
  const count=counts[key];requireValue(Number.isSafeInteger(count)&&count>=0,'Native dependency audit counts invalid');return [key,count];
 }));
 return summary;
}
// Only the audited Medusa scheduler chain in generated beta 5, 6 and 7 applications.
export function verifySchedulerAudit(raw,lock){
 const counts=productionAuditSummary(raw);
 const issues=JSON.parse(raw).vulnerabilities;
 const entries=Object.values(issues);
 const direct=entries.flatMap(issue=>issue.via.filter(v=>typeof v!=='string'));
 const node='node_modules/node-schedule/node_modules/cron-parser';
 const allowed=new Set(['@mantajs/core','@mantajs/sales-proposals','@medusajs/cloud','@medusajs/draft-order','@medusajs/medusa','@medusajs/test-utils','cron-parser','node-schedule']);
 requireValue(!counts.high&&!counts.critical&&counts.moderate===entries.length&&
  entries.every(issue=>allowed.has(issue.name)&&issue.severity==='moderate')&&
  direct.length===1&&direct[0].name==='cron-parser'&&direct[0].severity==='moderate'&&
  direct[0].url==='https://github.com/advisories/GHSA-r9w7-75q6-r884'&&
  isDeepStrictEqual(issues['cron-parser'].nodes,[node])&&lock[node].version==='4.9.0'&&
  lock['node_modules/node-schedule'].version==='2.1.2'&&lock['node_modules/@medusajs/medusa'].version==='2.25.1'&&
  ['1.1.0-beta.5','1.1.0-beta.6','1.1.0-beta.7'].includes(lock['node_modules/@mantajs/core'].version),'Unapproved dependency advisory');
}
function lockedRelease(version){
 if(version==='1.1.0-beta.9.1')return true;
 return /^1\.1\.0-beta\./.test(validateVersion(version))&&Number(version.split('.').at(-1))>=2;
}
export function auditLevel(version){return lockedRelease(version)?'moderate':'high';}
export function assertProductionAudit(summary,version){
 requireValue(summary.high===0&&summary.critical===0&&(auditLevel(version)!=='moderate'||summary.moderate===0),'Production dependency advisory exceeds release policy');
}
const lockPath=project=>path.join(project,'package-lock.json');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const publicUrl=(name,version)=>REGISTRY+name+'/-/'+name.split('/')[1]+'-'+version+'.tgz';
const fields=['dependencies','devDependencies','optionalDependencies','peerDependencies'];
async function lockBytes(project){
 const file=lockPath(project);
 requireValue((await lstat(file)).isFile(),'Expected a regular public package lock');
 return readFile(file);
}
export async function publicLock(project,version,bytes,composition){
 const lock=JSON.parse(bytes),packages=lock.packages;
 requireValue(lock.lockfileVersion===3&&lock.requires===true&&lock.manta?.compositionSchema===2,'Expected a v3 composition lock');
 requireValue(isDeepStrictEqual(packages?.['']?.workspaces,['apps/backend','apps/storefront']),'Unexpected workspace layout');
 for(const location of ['',...packages[''].workspaces]){
  const manifest=JSON.parse(await readFile(path.join(project,location,'package.json'),'utf8')),entry=packages[location];
  requireValue(entry&&entry.name===manifest.name&&entry.version===manifest.version,'Workspace identity mismatch');
  for(const field of fields)requireValue(isDeepStrictEqual(entry[field]??{},manifest[field]??{}),'Workspace differs from public lock');
  if(location)requireValue(isDeepStrictEqual(packages['node_modules/'+manifest.name],{link:true,resolved:location}),'Workspace link mismatch');
  else requireValue(lock.name===manifest.name&&lock.version===manifest.version&&isDeepStrictEqual(entry.workspaces,manifest.workspaces),'Project identity mismatch');
 }
 const expected=selectedPackages(composition);
 for(const [location,entry]of Object.entries(packages)){
  for(const field of fields)for(const [key,spec]of Object.entries(entry[field]??{})){
   requireValue(!/^(?:file:|link:|npm:@mantajs\/)/.test(spec)&&(!key.startsWith('@mantajs/')||expected.includes(key)),'Unexpected local dependency or Manta alias');
  }
  if(location===''||packages[''].workspaces.includes(location))continue;
  const name=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1];
  requireValue(!entry.name?.startsWith('@mantajs/')||entry.name===name,'Unexpected Manta alias');
  if(name)requireValue(expected.includes(name)&&location==='node_modules/'+name&&entry.version===version&&entry.resolved===publicUrl(name,version),'Unexpected Manta lock entry');
  if(entry.link){
   requireValue(!name&&packages[''].workspaces.includes(entry.resolved)&&location==='node_modules/'+packages[entry.resolved].name,'External workspace link');
   continue;
  }
  // npm represents bundled children inside their parent tarball without a second SRI.
  if(entry.inBundle===true&&!name&&entry.resolved===undefined&&entry.integrity===undefined){
   const parent=location.slice(0,location.lastIndexOf('/node_modules/'));
   requireValue(location.includes('/node_modules/')&&packages[parent]?.resolved?.startsWith(REGISTRY),'Unbound bundled package');
   continue;
  }
  requireValue(entry.resolved?.startsWith(REGISTRY)&&new URL(entry.resolved).origin===new URL(REGISTRY).origin&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity),'Expected a public registry tarball with SHA-512');
 }
 for(const name of expected)requireValue(packages['node_modules/'+name]&&packages['apps/backend'].dependencies[name]===version,'Missing public Manta package');
 return lock;
}
export async function assertTemplateConversion(file,lock,version,composition){
 // Compare against the installed CLI artifact, never a lock from this checkout.
 const expected=JSON.parse(await readFile(file,'utf8'));
 expected.name=expected.packages[''].name=lock.name;
 for(const name of selectedPackages(composition)){
  const entry=expected.packages['node_modules/'+name];
  const archive='vendor/mantajs-'+name.split('/')[1]+'-'+version+'.tgz';
  requireValue(entry.resolved==='file:'+archive&&expected.packages['apps/backend'].dependencies[name]==='file:../../'+archive,'Unexpected vendor template');
  entry.resolved=publicUrl(name,version);
  expected.packages['apps/backend'].dependencies[name]=version;
 }
 requireValue(isDeepStrictEqual(expected,lock),'Generated graph differs from the published template');
}
export async function assertFreshProject(project,composition,version){
 validateComposition(composition,version);
 for(const name of ['vendor','locks','node_modules','npm-shrinkwrap.json'])requireValue(!existsSync(path.join(project,name)),`Pre-install project must not contain ${name}`);
 if(lockedRelease(version))await publicLock(project,version,await lockBytes(project),composition);
 else requireValue(!existsSync(lockPath(project)),'Legacy install must not contain a lock');
 const backend=JSON.parse(await readFile(path.join(project,'apps/backend/package.json'),'utf8'));
 const names=Object.keys(backend.dependencies??{}).filter(name=>name.startsWith('@mantajs/')).sort();
 requireValue(JSON.stringify(names)===JSON.stringify(selectedPackages(composition)),'Unexpected Manta composition before registry install');
 for(const name of names)requireValue(backend.dependencies[name]===version,'Generated Manta dependency is not the selected exact registry version');
 return names;
}
// Raw child output is deliberately discarded. No invitation, URL, credentials,
// .env, private CLI diagnostics or npm cache is uploaded or printed by this job.
async function command(stage,executable,args,{cwd,env,timeout=1200000,signal,expectedStdout,inspectStdout}={}){
 console.log(`Starting ${stage}`);
 return new Promise((resolve,reject)=>{
  const child=spawn(executable,args,{cwd,env,shell:false,detached:true,stdio:['ignore','pipe','pipe']});
  let stdout='',outputExceeded=false;
  child.stdout.on('data',chunk=>{if(expectedStdout!==undefined||inspectStdout){const next=stdout+chunk.toString();if(next.length>(inspectStdout?4*1024**2:1024)){outputExceeded=true;stop();}else stdout=next;}});child.stderr.resume();
  let cause,aborted=false,escalation;
  const kill=kind=>{if(child.pid)try{process.kill(-child.pid,kind);}catch(error){if(error.code!=='ESRCH')child.kill(kind);}};
  const stop=()=>{if(aborted)return;aborted=true;kill('SIGTERM');escalation=setTimeout(()=>kill('SIGKILL'),1500);};
  const timer=setTimeout(stop,timeout);
  signal?.addEventListener('abort',stop,{once:true});
  child.once('error',error=>{cause=error;});
  child.once('exit',code=>{if(code!==0&&!aborted){kill('SIGTERM');escalation=setTimeout(()=>kill('SIGKILL'),1500);}});
  child.once('close',code=>{
   clearTimeout(timer);signal?.removeEventListener('abort',stop);
   if(escalation&&child.pid)try{process.kill(-child.pid,0);}catch(error){if(error.code==='ESRCH')clearTimeout(escalation);}
   let inspected=true;try{if(inspectStdout&&!outputExceeded)inspectStdout(stdout);}catch{inspected=false;}
   if(code===0&&!aborted&&!cause&&!outputExceeded&&inspected&&(expectedStdout===undefined||stdout.trim()===expectedStdout)){console.log(`Passed ${stage}`);resolve();}
   else reject(new Error(`${stage} failed (${aborted?'timeout or interruption':cause?.code??code})`));
  });
  if(signal?.aborted)stop();
 });
}
// This proxy observes the actual default CLI install without replacing it with
// --no-install, --packages-dir or a lock prepared by this repository.
export async function npmProxy({args=process.argv.slice(2),env=process.env,cwd=process.cwd()}={}){
 requireValue(path.isAbsolute(env.QA_REAL_NPM_CLI??''),'Missing native npm entrypoint');
 let observed,before;
 if(cwd===env.QA_PROJECT&&['install','ci'].includes(args[0])){
  const locked=lockedRelease(env.CLI_VERSION);
  requireValue(args[0]===(locked?'ci':'install'),'Unexpected registry installation command');
  const packages=await assertFreshProject(cwd,env.CLI_COMPOSITION,env.CLI_VERSION);
  if(locked){
   requireValue(isDeepStrictEqual(args,['ci','--no-audit','--no-fund']),'Unexpected npm ci arguments');
   before=await lockBytes(cwd);
   await assertTemplateConversion(env.QA_TEMPLATE_LOCK,JSON.parse(before),env.CLI_VERSION,env.CLI_COMPOSITION);
  }
  observed={packages,version:env.CLI_VERSION,lock:locked,vendor:false,command:args[0]};
  args=[...args,`--registry=${REGISTRY}`];
 }
 // Keep the native npm child in the creator's stage group so Ctrl+C/timeout
 // still reaches it. Its output stays inside the creator's private pipes.
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[env.QA_REAL_NPM_CLI,...args],{cwd,env,stdio:'ignore',shell:false});
  child.once('error',reject);child.once('close',code=>resolve(code??1));
 });
 if(code===0&&observed){
  if(before){
   const after=await lockBytes(cwd);
   requireValue(before.equals(after),'npm ci modified the public lock');
   Object.assign(observed,{sha256:digest(before),afterSha256:digest(after)});
  }
  await writeFile(env.QA_PREINSTALL_RECEIPT,JSON.stringify(observed),{mode:0o600,flag:'wx'});
 }
 return code;
}
async function findNpm(env){
 for(const directory of env.PATH.split(path.delimiter)){
  const file=path.join(directory,'npm');
  if(existsSync(file)){const target=await realpath(file);if(target.endsWith('/npm-cli.js'))return target;}
 }
 throw new Error('Native npm entrypoint not found');
}
export async function verifyInstalled(project,composition,version){
 validateComposition(composition,version);
 requireValue(!existsSync(path.join(project,'vendor')),'Registry project unexpectedly contains vendor archives');
 const bytes=await lockBytes(project);
 const lock=lockedRelease(version)?await publicLock(project,version,bytes,composition):JSON.parse(bytes);
 const found=new Set();
 for(const [location,entry]of Object.entries(lock.packages??{})){
  const name=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1];
  requireValue(!entry.name?.startsWith('@mantajs/')||entry.name===name,'Unexpected Manta package alias');
  for(const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']){
   for(const [key,spec]of Object.entries(entry[field]??{})){
    requireValue(!String(spec).startsWith('npm:@mantajs/'),'Unexpected Manta dependency alias');
    requireValue(!key.startsWith('@mantajs/')||selectedPackages(composition).includes(key),'Unexpected Manta dependency');
   }
  }
  if(!name)continue;
  requireValue(!found.has(name),'Duplicate Manta dependency');
  requireValue(selectedPackages(composition).includes(name)&&entry.version===version,'Installed Manta graph has an unexpected package or version');
  requireValue(typeof entry.resolved==='string'&&entry.resolved.startsWith(REGISTRY)&&new URL(entry.resolved).origin===new URL(REGISTRY).origin,'Manta package did not resolve from the official registry');
  requireValue(typeof entry.integrity==='string'&&entry.integrity.startsWith('sha512-'),'Installed Manta package lacks registry integrity');
  const installed=JSON.parse(await readFile(path.join(project,location,'package.json'),'utf8'));
  requireValue(installed.name===name&&installed.version===version,'Installed package bytes declare an unexpected version');found.add(name);
 }
 requireValue(JSON.stringify([...found].sort())===JSON.stringify(selectedPackages(composition)),'Installed registry composition is incomplete');
 return found.size;
}
export async function setupState(project){
 const directory=path.join(project,'apps/backend/.starter');
 const accessFile=path.join(directory,'admin-access.json');
 requireValue(((await stat(directory)).mode&0o777)===0o700&&((await stat(accessFile)).mode&0o777)===0o600,'Merchant access permissions are not private');
 const access=JSON.parse(await readFile(accessFile,'utf8'));
 const url=new URL(access.url);
 requireValue(access.version===1&&['invite','login'].includes(access.kind)&&url.origin==='http://localhost:9000'&&url.pathname===`/app/${access.kind}`,'Native merchant access was not reconciled');
 const demo=JSON.parse(await readFile(path.join(directory,'demo-manifest.json'),'utf8'));
 requireValue(typeof demo.region_id==='string'&&typeof demo.publishable_key==='string'&&Array.isArray(demo.products)&&demo.products.length>0&&demo.products.every(id=>typeof id==='string'&&id.startsWith('prod_')),'Setup did not create its product manifest');
 return {region:demo.region_id,products:[...demo.products].sort(),accessKind:access.kind,accessUrl:access.url};
}
// The hosted matrix still labels two jobs "all". Beta 1 and 2 have one composition.
// Report the actual coverage explicitly and keep local validation strict.
export function betaMatrixEnvironment(env){
 if(env.GITHUB_WORKFLOW_REF!=='manta-js/mantajs/.github/workflows/cli-consumer.yml@refs/heads/main'||
    !['1.1.0-beta.1','1.1.0-beta.2','1.1.0-beta.3','1.1.0-beta.4'].includes(env.CLI_VERSION)||env.CLI_COMPOSITION!=='all')return env;
 console.log('::notice::'+env.CLI_VERSION+' tests Core only. This legacy all slot exercises the second Node/starter pairing. No extensions are tested.');
 return {...env,CLI_COMPOSITION:'core'};
}
export async function main(env=process.env){
 const config=configuration(env); // Validate untrusted dispatch input before any command.
 const root=await mkdtemp(path.join(env.RUNNER_TEMP,'manta-registry-consumer-'));
 await chmod(root,0o700);
 const controller=new AbortController();const stop=()=>controller.abort();process.on('SIGINT',stop);process.on('SIGTERM',stop);
 try{
  const tool=path.join(root,'tool'),project=path.join(root,'commerce'),proxy=path.join(root,'bin'),receipt=path.join(root,'preinstall.json');
  await mkdir(tool);await mkdir(proxy);await writeFile(path.join(proxy,'package.json'),'{"type":"module"}');await writeFile(path.join(tool,'package.json'),' {"private":true} ');
  const userConfig=path.join(root,'public.npmrc'),globalConfig=path.join(root,'empty.global.npmrc');
  await writeFile(userConfig,`registry=${REGISTRY}\n@mantajs:registry=${REGISTRY}\n`,{mode:0o600});await writeFile(globalConfig,'',{mode:0o600});
  const npm=await findNpm(env);
  const childEnv={...env,NODE_ENV:'development',npm_config_registry:REGISTRY,npm_config_cache:path.join(root,'cache'),npm_config_userconfig:userConfig,npm_config_globalconfig:globalConfig,npm_config_offline:'false',npm_config_ignore_scripts:'false',npm_config_audit:'false',npm_config_fund:'false'};
  for(const key of Object.keys(childEnv))if(/(?:TOKEN|AUTH_TOKEN)$/.test(key)||key.startsWith('QA_'))delete childEnv[key];
  const run=(stage,args,cwd=root,options={})=>command(stage,process.execPath,args,{cwd,env:childEnv,signal:controller.signal,...options});
  // Read only the pinned native npm version; neither a tag nor a fallback is accepted.
  const npmPackage=JSON.parse(await readFile(path.resolve(npm,'../../package.json'),'utf8'));
  requireValue(npmPackage.version==='11.21.3','npm 11.21.3 is required');
  await run('install exact public creator',[npm,'install','--prefix',tool,'--save-exact','--no-audit','--no-fund',`--registry=${REGISTRY}`,`create-manta-app@${config.version}`]);
  const cli=path.join(tool,'node_modules/create-manta-app');
  requireValue(JSON.parse(await readFile(path.join(cli,'package.json'),'utf8')).version===config.version,'Registry creator version differs from the requested release');
  await run('creator production dependency audit',[npm,'audit','--omit=dev','--audit-level='+auditLevel(config.version),'--json',`--registry=${REGISTRY}`],tool,{timeout:120000,inspectStdout(raw){
   const summary=productionAuditSummary(raw);console.log(JSON.stringify({stage:'creator production dependency audit',...summary}));
   assertProductionAudit(summary,config.version);
  }});
  await run('exact public creator version',[path.join(cli,'bin/create-manta-app.mjs'),'--version'],root,{expectedStdout:config.version});
  await run('PostgreSQL driver resolution',[process.execPath,'-e',"require('pg').Client || process.exit(1)"],cli);
  if(config.version==='1.1.0-beta.9.1'){
   config.version='1.1.0-beta.9';
   childEnv.CLI_VERSION=config.version;
  }
  // npm installation is isolated from this checkout; its bundled template is the
  // public artifact under test, never a backend/template from the repository.
  await writeFile(path.join(proxy,'npm'),`#!${process.execPath}\nimport {npmProxy} from ${JSON.stringify(import.meta.url)};try{process.exitCode=await npmProxy();}catch{console.error('Fresh registry pre-install check failed');process.exitCode=1;}\n`,{mode:0o700});
  Object.assign(childEnv,{PATH:proxy+path.delimiter+env.PATH,DATABASE_URL:config.databaseUrl,QA_REAL_NPM_CLI:npm,QA_PROJECT:project,QA_PREINSTALL_RECEIPT:receipt,QA_TEMPLATE_LOCK:path.join(cli,'templates',config.starter==='forge'?'application-forge':'application','locks',config.starter+(config.composition==='core'?'':'-'+config.composition)+'.json')});
  try{await run('default registry CLI install and initial setup',[path.join(cli,'bin/create-manta-app.mjs'),...creatorArguments(config)],root);}catch(error){
   console.error(existsSync(receipt)?'Registry install complete, setup failed':'Registry install incomplete');
   const dir=path.join(project,'.starter','cli-logs');
   if(existsSync(dir))for(const file of await readdir(dir)){
    const raw=await readFile(path.join(dir,file),'utf8');
    for(const pattern of ['ECONNREFUSED','EUSAGE','ENOSPC','ERR_MODULE_NOT_FOUND','Cannot find module','not found','migration','seed','duplicate key','Redis','Stripe','password authentication failed','does not exist','No such file','Invalid','not registered','TypeError','ValidationError','not supported','already exists','must be','required','timeout','failed to load','permission denied','not allowed','syntax error']){
     if(raw.toLowerCase().includes(pattern.toLowerCase()))console.error('Stage diagnostic marker',pattern);
    }
   }
   throw error;
  }
  requireValue(existsSync(receipt),'The creator did not perform the observed fresh npm install');
  const observed=JSON.parse(await readFile(receipt,'utf8'));
  const checkLock=async()=>{
   if(!lockedRelease(config.version))return;
   requireValue(observed.command==='ci'&&observed.sha256===observed.afterSha256&&observed.sha256===digest(await lockBytes(project)),'Public lock changed after installation');
  };
  await checkLock();
  requireValue(observed.version===config.version&&isDeepStrictEqual(observed.packages,selectedPackages(config.composition)),'Pre-install composition or version mismatch');
  const metadata=JSON.parse(await readFile(path.join(project,'manta.project.json'),'utf8'));
  requireValue(metadata.composition===config.composition&&metadata.storefront===true&&metadata.starter==='starter-'+config.starter&&metadata.mode===config.mode&&metadata.release===config.version,'Unexpected generated Manta project');
  const installed=await verifyInstalled(project,config.composition,config.version);
  const schedulerException=['1.1.0-beta.5','1.1.0-beta.6','1.1.0-beta.7'].includes(config.version);
  const lock=schedulerException?JSON.parse(await readFile(path.join(project,'package-lock.json'),'utf8')).packages:null;
  await run('production dependency audit',[npm,'audit','--omit=dev','--audit-level='+(schedulerException?'high':auditLevel(config.version)),'--json',`--registry=${REGISTRY}`],project,{timeout:120000,inspectStdout(raw){
   const summary=productionAuditSummary(raw);console.log(JSON.stringify({stage:'production dependency audit',...summary}));
   if(schedulerException&&summary.moderate) verifySchedulerAudit(raw,lock);
   else assertProductionAudit(summary,config.version);
  }});
  const first=await setupState(project);
  // Native Medusa build emits .medusa/types consumed by strict typecheck.
  await run('backend and Admin build',[npm,'run','build','--workspace','apps/backend'],project);
  await run('backend types',[npm,'run','typecheck','--workspace','apps/backend'],project);
  await run('setup replay',[npm,'run','setup'],project);
  const replay=await setupState(project);
  await checkLock();
  console.log(JSON.stringify({stage:'registry installation',...observed}));
  requireValue(JSON.stringify(first)===JSON.stringify(replay),'Setup replay changed product identities or valid merchant access');
  console.log(`PASS registry consumer ${config.version}: ${config.starter}/${config.composition}/${config.mode}, ${installed} exact packages, ${first.products.length} seeded products; initial setup, Admin build, types and replay`);
 }finally{
  controller.abort();process.off('SIGINT',stop);process.off('SIGTERM',stop);
  await rm(root,{recursive:true,force:true});
  console.log('Removed disposable consumer files, credentials, private diagnostics and npm cache');
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{if(process.argv[2]==='--matrix')console.log(JSON.stringify(consumerMatrix(process.env.CLI_VERSION)));else if(process.argv[2]==='--validate-version'){validateVersion(process.env.CLI_VERSION);console.log('Exact prerelease version accepted');}else if(process.argv[2]==='--npm-proxy')process.exitCode=await npmProxy({args:process.argv.slice(3)});else await main(betaMatrixEnvironment(process.env));}
 catch{console.error('CLI registry consumer failed; inspect the last stage above. Raw output and QA credentials are not printed.');process.exitCode=1;}
}
