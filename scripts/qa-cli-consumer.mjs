import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {chmod,mkdir,mkdtemp,readFile,realpath,rm,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const REGISTRY='https://registry.npmjs.org/';
export function selectedPackages(composition){
 requireValue(composition==='core','Invalid composition');
 return ['@mantajs/core','@mantajs/dashboard'];
}
function requireValue(condition,message){if(!condition)throw new Error(message);}
export function validateVersion(version){
 requireValue(typeof version==='string'&&/^1\.1\.0-(?:alpha|beta)\.(?:0|[1-9]\d*)$/.test(version)&&version.length<64,'Choose an exact 1.1.0 alpha.N or beta.N release');
 return version;
}
export function configuration(env=process.env){
 const {CLI_VERSION:version,CLI_STARTER:starter,CLI_COMPOSITION:composition,CLI_MODE:mode}=env;
 validateVersion(version);
 requireValue(['manta','forge'].includes(starter),'Invalid starter');
 requireValue(composition==='core','Invalid composition');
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
 return ['commerce','--yes','--database','external','--starter',config.starter,'--mode',config.mode,'--no-start','--no-browser'];
}
export function productionAuditSummary(raw){
 const value=JSON.parse(raw),counts=value?.metadata?.vulnerabilities;
 requireValue(value.auditReportVersion===2&&counts&&typeof counts==='object','Native dependency audit result unavailable');
 const summary=Object.fromEntries(['info','low','moderate','high','critical','total'].map(key=>{
  const count=counts[key];requireValue(Number.isSafeInteger(count)&&count>=0,'Native dependency audit counts invalid');return [key,count];
 }));
 return summary;
}
export async function assertFreshProject(project,composition,version){
 for(const name of ['vendor','locks','package-lock.json','node_modules'])requireValue(!existsSync(path.join(project,name)),`Pre-install project must not contain ${name}`);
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
 if(cwd===env.QA_PROJECT&&['install','ci'].includes(args[0])){
  requireValue(args[0]==='install','Fresh registry consumption must use npm install');
  const packages=await assertFreshProject(cwd,env.CLI_COMPOSITION,env.CLI_VERSION);
  await writeFile(env.QA_PREINSTALL_RECEIPT,JSON.stringify({packages,version:env.CLI_VERSION,lock:false,vendor:false}),{mode:0o600,flag:'wx'});
  args=[...args,`--registry=${REGISTRY}`];
 }
 // Keep the native npm child in the creator's stage group so Ctrl+C/timeout
 // still reaches it. Its output stays inside the creator's private pipes.
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[env.QA_REAL_NPM_CLI,...args],{cwd,env,stdio:'ignore',shell:false});
  child.once('error',reject);child.once('close',code=>resolve(code??1));
 });
}
async function findNpm(env){
 for(const directory of env.PATH.split(path.delimiter)){
  const file=path.join(directory,'npm');
  if(existsSync(file)){const target=await realpath(file);if(target.endsWith('/npm-cli.js'))return target;}
 }
 throw new Error('Native npm entrypoint not found');
}
export async function verifyInstalled(project,composition,version){
 requireValue(!existsSync(path.join(project,'vendor')),'Registry project unexpectedly contains vendor archives');
 const lock=JSON.parse(await readFile(path.join(project,'package-lock.json'),'utf8'));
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
// The hosted matrix still labels two jobs "all". Beta 1 has one composition.
// Report the actual coverage explicitly and keep local validation strict.
export function betaMatrixEnvironment(env){
 if(env.GITHUB_WORKFLOW_REF!=='manta-js/mantajs/.github/workflows/cli-consumer.yml@refs/heads/main'||
    env.CLI_VERSION!=='1.1.0-beta.1'||env.CLI_COMPOSITION!=='all')return env;
 console.log('::notice::Beta 1 tests Core only. This legacy all slot exercises the second Node/starter pairing. No extensions are tested.');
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
  await run('creator production dependency audit',[npm,'audit','--omit=dev','--audit-level=high','--json',`--registry=${REGISTRY}`],tool,{timeout:120000,inspectStdout(raw){
   const summary=productionAuditSummary(raw);console.log(JSON.stringify({stage:'creator production dependency audit',...summary}));
   requireValue(summary.high===0&&summary.critical===0,'High or critical creator production dependency advisory');
  }});
  await run('exact public creator version',[path.join(cli,'bin/create-manta-app.mjs'),'--version'],root,{expectedStdout:config.version});
  // npm installation is isolated from this checkout; its bundled template is the
  // public artifact under test, never a backend/template from the repository.
  await writeFile(path.join(proxy,'npm'),`#!${process.execPath}\nimport {npmProxy} from ${JSON.stringify(import.meta.url)};try{process.exitCode=await npmProxy();}catch{console.error('Fresh registry pre-install check failed');process.exitCode=1;}\n`,{mode:0o700});
  Object.assign(childEnv,{PATH:proxy+path.delimiter+env.PATH,DATABASE_URL:config.databaseUrl,QA_REAL_NPM_CLI:npm,QA_PROJECT:project,QA_PREINSTALL_RECEIPT:receipt});
  await run('default registry CLI install and initial setup',[path.join(cli,'bin/create-manta-app.mjs'),...creatorArguments(config)],root);
  requireValue(existsSync(receipt),'The creator did not perform the observed fresh npm install');
  const metadata=JSON.parse(await readFile(path.join(project,'manta.project.json'),'utf8'));
  requireValue(metadata.composition==='core'&&metadata.storefront===true&&metadata.starter==='starter-'+config.starter&&metadata.mode===config.mode&&metadata.release===config.version,'Unexpected generated Core project');
  const installed=await verifyInstalled(project,config.composition,config.version);
  await run('production dependency audit',[npm,'audit','--omit=dev','--audit-level=high','--json',`--registry=${REGISTRY}`],project,{timeout:120000,inspectStdout(raw){
   const summary=productionAuditSummary(raw);console.log(JSON.stringify({stage:'production dependency audit',...summary}));
   requireValue(summary.high===0&&summary.critical===0,'High or critical production dependency advisory');
  }});
  const first=await setupState(project);
  // Native Medusa build emits .medusa/types consumed by strict typecheck.
  await run('backend and Admin build',[npm,'run','build','--workspace','apps/backend'],project);
  await run('backend types',[npm,'run','typecheck','--workspace','apps/backend'],project);
  await run('setup replay',[npm,'run','setup'],project);
  const replay=await setupState(project);
  requireValue(JSON.stringify(first)===JSON.stringify(replay),'Setup replay changed product identities or valid merchant access');
  console.log(`PASS registry consumer ${config.version}: ${config.starter}/${config.composition}/${config.mode}, ${installed} exact packages, ${first.products.length} seeded products; initial setup, Admin build, types and replay`);
 }finally{
  controller.abort();process.off('SIGINT',stop);process.off('SIGTERM',stop);
  await rm(root,{recursive:true,force:true});
  console.log('Removed disposable consumer files, credentials, private diagnostics and npm cache');
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{if(process.argv[2]==='--validate-version'){validateVersion(process.env.CLI_VERSION);console.log('Exact prerelease version accepted');}else if(process.argv[2]==='--npm-proxy')process.exitCode=await npmProxy({args:process.argv.slice(3)});else await main(betaMatrixEnvironment(process.env));}
 catch{console.error('CLI registry consumer failed; inspect the last stage above. Raw output and QA credentials are not printed.');process.exitCode=1;}
}
