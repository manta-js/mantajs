// Prepublication artifact qualification. Manta bytes come from the supplied TAR;
// all other dependencies come from official npm HTTPS with initially empty caches.
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {chmod,lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {configuration,validateVersion,selectedPackages,setupState,productionAuditSummary,REGISTRY} from './qa-cli-consumer.mjs';
const MAX=64*1024**2;
function check(ok,message,code){if(!ok){const error=new Error(message);if(code)error.qaCheck=code;throw error;}}
const digest=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest(algorithm==='sha512'?'base64':'hex');
export function dispatchInputs(env){
 const version=validateVersion(env.CLI_VERSION);
 check(/^[1-9]\d{0,19}$/.test(env.CLI_ASSET_ID??''),'Invalid numeric asset ID');
 check(/^[a-f0-9]{64}$/.test(env.CLI_SHA256??''),'Invalid SHA256');
 return {version,assetId:env.CLI_ASSET_ID,sha256:env.CLI_SHA256};
}
export function artifactArguments(config,vendor){return ['commerce','--yes','--database','external','--starter',config.starter,'--composition','all','--mode',config.mode,'--packages-dir',vendor,'--no-start','--no-browser'];}
export async function assertEmptyCache(directory){
 try{check((await lstat(directory)).isDirectory()&&(await readdir(directory)).length===0,'npm cache is not initially empty');}catch(error){if(error.code!=='ENOENT')throw error;}
}
export async function verifyLocalArtifact(file,{version,sha256}){
 check(typeof file==='string'&&path.isAbsolute(file)&&path.basename(file)===`create-manta-app-${version}.tgz`,'Expected named local CLI archive');
 const info=await lstat(file);check(info.isFile()&&info.size>0&&info.size<=MAX,'CLI archive is not a bounded regular file');
 const bytes=await readFile(file);check(digest(bytes)===sha256,'CLI archive SHA256 mismatch');return bytes;
}
// Inspect before npm extraction. Refuse links, special files, traversal, ambiguous
// duplicate paths and extended headers; npm pack emits ordinary ustar entries.
export function tarEntries(tar){
 const files=new Map();let offset=0;
 while(offset+512<=tar.length){
  const h=tar.subarray(offset,offset+512);if(h.every(v=>v===0)){check(tar.subarray(offset).every(v=>v===0),'Data after TAR terminator');return files;}
  const str=(start,length)=>h.subarray(start,start+length).toString().replace(/\0.*$/s,'');
  const name=[str(345,155),str(0,100)].filter(Boolean).join('/').replace(/\/$/,'');
  check(name.startsWith('package/')&&!name.split('/').some(v=>['..','.',''].includes(v))&&!/[\\\x00-\x1f\x7f]/.test(name),'Unsafe TAR path');
  const checksum=str(148,8).trim();check(/^[0-7]+$/.test(checksum),'Invalid TAR checksum');
  check(h.reduce((sum,v,i)=>sum+(i>=148&&i<156?32:v),0)===parseInt(checksum,8),'TAR checksum mismatch');
  const rawSize=str(124,12).trim();check(/^[0-7]+$/.test(rawSize),'Invalid TAR size');const size=parseInt(rawSize,8);
  const type=str(156,1);check(['','0','5'].includes(type),'Unsupported TAR entry');
  check(Number.isSafeInteger(size)&&size<=256*1024**2&&offset+512+Math.ceil(size/512)*512<=tar.length,'Truncated or oversized TAR');
  check(!files.has(name),'Duplicate TAR path');files.set(name,type==='5'?null:tar.subarray(offset+512,offset+512+size));offset+=512+Math.ceil(size/512)*512;
 }
 throw new Error('Missing TAR terminator');
}
function unpack(bytes){return tarEntries(gunzipSync(bytes,{maxOutputLength:256*1024**2}));}
function json(files,name){check(Buffer.isBuffer(files.get(name)),`Missing archive manifest ${name}`);return JSON.parse(files.get(name).toString());}
export function inspectCandidate(bytes,version){
 const files=unpack(bytes),pkg=json(files,'package/package.json');
 check(pkg.name==='create-manta-app'&&pkg.version===version&&pkg.bin?.['create-manta-app']==='bin/create-manta-app.mjs','Unexpected CLI manifest');
 check(pkg.bundleDependencies?.includes('pg')&&files.has('package/node_modules/pg/package.json'),'CLI pg dependency is not bundled');
 const expected={};
 for(const name of selectedPackages('all')){
  const base=`mantajs-${name.slice(9)}-${version}.tgz`,archive=files.get(`package/vendor/${base}`);check(Buffer.isBuffer(archive),'Missing selected vendor package');
  const inventory=archiveInventory(archive),inner=inventory.manifest;check(inner.name===name&&inner.version===version,'Vendor package version mismatch');
  expected[name]={integrity:'sha512-'+digest(archive,'sha512'),filename:base,...inventory};
 }
 const vendors=[...files.keys()].filter(name=>name.startsWith('package/vendor/')&&files.get(name)!==null);
 check(vendors.length===9,'Unexpected vendor archive composition');
 for(const [manifest,template]of [['starter-source.json','application'],['starter-forge-source.json','application-forge']]){
  const source=json(files,'package/'+manifest);check(/^[a-f0-9]{40}$/.test(source.commit??'')&&source.template===template&&Object.keys(source.files??{}).length>0,'Missing starter provenance');
  const observed=new Set();
  for(const [relative,hash]of Object.entries(source.files)){
   const target=relative.startsWith('../vendor/')?'package/vendor/'+relative.slice(10):`package/templates/${template}/${relative}`;
   check(!relative.replace(/^\.\.\/vendor\//,'').split('/').some(v=>['..','.',''].includes(v))&&/^[a-f0-9]{64}$/.test(hash),'Unsafe provenance entry');
   check(Buffer.isBuffer(files.get(target))&&digest(files.get(target))===hash,'Starter provenance hash mismatch');observed.add(target);
  }
  const actual=[...files.keys()].filter(name=>files.get(name)!==null&&(name.startsWith(`package/templates/${template}/`)||name.startsWith('package/vendor/')));
  check(actual.length===observed.size&&actual.every(name=>observed.has(name)),'Unrecorded starter file');
 }
 return expected;
}
export function assertVendorGraph(lock,expected,version){
 const found=new Set();
 for(const [location,entry]of Object.entries(lock.packages??{})){
  const name=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1];if(!name)continue;
  check(Object.hasOwn(expected,name)&&entry.version===version,'Unexpected Manta dependency/version');
  check(/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity??'')&&entry.integrity===expected[name].integrity,'Vendor integrity mismatch');
  check(typeof entry.resolved==='string'&&entry.resolved.startsWith('file:')&&entry.resolved.endsWith(`mantajs-${name.slice(9)}-${version}.tgz`),'Manta dependency must resolve to candidate vendor');found.add(name);
 }
 check(found.size===9,'Incomplete candidate Manta graph');return found.size;
}
const PACKAGE_PATH=/^node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/;
const packageName=location=>location.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/)?.[1];
const safeLocation=location=>typeof location==='string'&&!location.split('/').some(v=>['.','..',''].includes(v))&&!/[\\\x00-\x1f\x7f]/.test(location);
export function archiveInventory(bytes){
 const files=unpack(bytes),manifest=json(files,'package/package.json'),bundledPackages={};
 for(const [name,bytes]of files){
  if(!Buffer.isBuffer(bytes)||!name.endsWith('/package.json'))continue;
  const relative=name.slice('package/'.length,-'/package.json'.length);
  if(!PACKAGE_PATH.test(relative))continue;
  const item=JSON.parse(bytes.toString());check(item.name===packageName(relative)&&typeof item.version==='string','Invalid bundled manifest','BUNDLE_MANIFEST');
  const prefix=`package/${relative}/`,inventory={};
  for(const [file,body]of files)if(Buffer.isBuffer(body)&&file.startsWith(prefix)){
   const within=file.slice(prefix.length);if(!within.startsWith('node_modules/')&&!within.includes('/node_modules/'))inventory[within]=digest(body);
  }
  bundledPackages[relative]={name:item.name,version:item.version,manifestSha256:digest(bytes),files:inventory};
 }
 return {manifest,manifestSha256:digest(files.get('package/package.json')),bundledPackages};
}
function officialURL(value){
 try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='registry.npmjs.org'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&!url.hash&&value.startsWith(REGISTRY);}catch{return false;}
}
export async function officialRegistryArchive(url){
 check(officialURL(url),'Official registry archive required','EXTERNAL_REGISTRY_URL');
 try{return await boundedResponse(await fetch(url,{redirect:'error',signal:AbortSignal.timeout(120000)}),MAX);}catch{check(false,'Native public parent download failed','BUNDLE_PARENT_DOWNLOAD');}
}
async function verifyManifest(project,location,inventory){
 const target=path.join(project,location,'package.json');
 check((await lstat(target)).isFile()&&await realpath(target)===target,'Bundled manifest must be a regular owned file','BUNDLE_MANIFEST');
 check(digest(await readFile(target))===inventory.manifestSha256,'Installed bundled manifest differs from source TAR','BUNDLE_MANIFEST');
}
export async function verifyExternalGraph(project,lock,expected,{loadArchive=officialRegistryArchive}={}){
 const packages=lock.packages??{},vendorLocations=new Map(),publicOwners=new Map();let bundled=0,registry=0;
 for(const location of Object.keys(packages))if(Object.hasOwn(expected,packageName(location)))vendorLocations.set(location,expected[packageName(location)]);
 const sourceForOwner=async owner=>{
  if(vendorLocations.has(owner))return vendorLocations.get(owner);
  if(publicOwners.has(owner))return publicOwners.get(owner);
  const entry=packages[owner];check(entry&&!entry.inBundle&&!entry.link&&officialURL(entry.resolved),'Bundle has no official unbundled parent','BUNDLE_OWNER');
  check(/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity??''),'Public parent requires native SHA512 integrity','BUNDLE_PARENT_INTEGRITY');
  const lockDeclared=entry.bundleDependencies??entry.bundledDependencies;check(lockDeclared===true||(Array.isArray(lockDeclared)&&lockDeclared.length>0&&lockDeclared.every(name=>typeof name==='string')),'Native parent lock does not declare bundles','BUNDLE_DECLARATION');
  const bytes=await loadArchive(entry.resolved);check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=MAX,'Parent archive exceeds bound','BUNDLE_PARENT_INTEGRITY');
  check('sha512-'+digest(bytes,'sha512')===entry.integrity,'Public parent archive SRI differs from native lock','BUNDLE_PARENT_INTEGRITY');
  const inventory=archiveInventory(bytes);
  check(inventory.manifest.name===packageName(owner)&&inventory.manifest.version===entry.version,'Public parent archive manifest differs from lock','BUNDLE_MANIFEST');
  const declared=inventory.manifest.bundleDependencies??inventory.manifest.bundledDependencies;
  check(declared===true||(Array.isArray(declared)&&declared.length>0&&declared.every(name=>typeof name==='string')),'Public parent does not declare bundled dependencies','BUNDLE_DECLARATION');
  check(JSON.stringify(declared===true?true:[...declared].sort())===JSON.stringify(lockDeclared===true?true:[...lockDeclared].sort()),'Parent lock and source TAR bundle declarations differ','BUNDLE_DECLARATION');
  await verifyManifest(project,owner,inventory);publicOwners.set(owner,inventory);return inventory;
 };
 for(const [location,entry]of Object.entries(packages)){
  if(!location.includes('node_modules/'))continue;
  check(safeLocation(location),'Unsafe installed package path','BUNDLE_PACKAGE_PATH');
  if(entry.inBundle===true){
   check(!entry.link,'Bundled package cannot be a workspace link','BUNDLE_PACKAGE_PATH');
   let parent=location,last=parent.lastIndexOf('/node_modules/');
   while(last>=0){parent=parent.slice(0,last);if(packages[parent]&&!packages[parent].inBundle)break;last=parent.lastIndexOf('/node_modules/');}
   check(parent!==location&&packages[parent]&&!packages[parent].inBundle,'Bundle owner is unavailable','BUNDLE_OWNER');
   const source=await sourceForOwner(parent),relative=location.slice(parent.length+1),item=source.bundledPackages?.[relative];
   check(PACKAGE_PATH.test(relative)&&item&&item.name===packageName(location),'Bundled path is absent from exact parent TAR','BUNDLE_PACKAGE_PATH');
   check(item.version===entry.version,'Bundled package version differs from parent TAR','BUNDLE_VERSION');
   await verifyManifest(project,location,item);
   for(const [relative,hash]of Object.entries(item.files)){
    const target=path.join(project,location,relative);check((await lstat(target)).isFile()&&await realpath(target)===target&&digest(await readFile(target))===hash,'Installed bundled file differs from source TAR','BUNDLE_FILE_INTEGRITY');
   }
   bundled++;continue;
  }
  if(entry.link||vendorLocations.has(location))continue;
  check(officialURL(entry.resolved),'External graph must resolve from official npm HTTPS','EXTERNAL_REGISTRY_URL');registry++;
 }
 return {bundled,registry,publicBundleOwners:publicOwners.size};
}
export function assertReplayStable(first,replay,report=value=>console.log(JSON.stringify(value))){
 const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
 if(same(first,replay))return;
 const parse=value=>{try{return typeof value==='string'?new URL(value):null;}catch{return null;}};
 const before=first?.setup,after=replay?.setup,left=parse(before?.accessUrl),right=parse(after?.accessUrl);
 report({stage:'setup replay comparison',fullStateEqual:false,regionEqual:before?.region===after?.region,productIdsEqual:same(before?.products,after?.products),productIdsNamesEqual:same(first?.products,replay?.products),accessKindEqual:before?.accessKind===after?.accessKind,accessURLOriginPathEqual:Boolean(left&&right&&left.origin===right.origin&&left.pathname===right.pathname),accessURLTokenEquality:Boolean(left&&right&&same(left.searchParams.getAll('token'),right.searchParams.getAll('token'))),accessURLExactEquality:before?.accessUrl===after?.accessUrl});
 check(false,'Setup replay changed semantic access, product IDs or names','SETUP_REPLAY_MISMATCH');
}
const DIAGNOSTIC_STAGES=new Set(['candidate-archive','installed-vendor-graph','installed-external-graph','setup-replay','cleanup']);
const DIAGNOSTIC_CHECKS=new Set(['EXTERNAL_REGISTRY_URL','BUNDLE_OWNER','BUNDLE_PACKAGE_PATH','BUNDLE_VERSION','BUNDLE_MANIFEST','BUNDLE_FILE_INTEGRITY','BUNDLE_PARENT_INTEGRITY','BUNDLE_PARENT_DOWNLOAD','BUNDLE_DECLARATION','SETUP_REPLAY_MISMATCH','CLEANUP_REMOVE_FAILED','CLEANUP_ROOT_REMAINS','OWNED_GROUP_REMAINS','OWNED_GROUP_INSPECTION','OWNED_GROUP_STOP']);
const CLEANUP_FS_CODES=new Set(['ENOTEMPTY','EPERM','EBUSY','EACCES','EMFILE','ENFILE','ENOENT','EIO','EROFS']);
export function failureDiagnostic(error){return `stage=${DIAGNOSTIC_STAGES.has(error?.qaStage)?error.qaStage:'consumer'} check=${DIAGNOSTIC_CHECKS.has(error?.qaCheck)?error.qaCheck:'UNCLASSIFIED'}${error?.qaStage==='cleanup'?` fsCode=${CLEANUP_FS_CODES.has(error?.qaFsCode)?error.qaFsCode:'UNKNOWN'}`:''}`;}
async function validation(stage,fn){console.log(`Starting validation ${stage}`);try{const result=await fn();console.log(`Passed validation ${stage}`);return result;}catch(error){error.qaStage=stage;throw error;}}
async function boundedResponse(response,limit){
 check(response.ok,'GitHub asset request failed');const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;check(size<=limit,'GitHub response exceeds bound');chunks.push(chunk);}return Buffer.concat(chunks);
}
export async function download(env=process.env){
 const config=dispatchInputs(env);check(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(env.GITHUB_REPOSITORY??''),'Invalid source repository');
 check(env.GITHUB_API_URL==='https://api.github.com'&&typeof env.GH_TOKEN==='string'&&env.GH_TOKEN.length>0,'Expected GitHub API credentials');
 check(path.isAbsolute(env.RUNNER_TEMP??''),'Invalid download directory');
 const base=`https://api.github.com/repos/${env.GITHUB_REPOSITORY}`,headers={Authorization:`Bearer ${env.GH_TOKEN}`,'X-GitHub-Api-Version':'2022-11-28',Accept:'application/vnd.github+json'};
 const get=async url=>JSON.parse((await boundedResponse(await fetch(url,{headers,signal:AbortSignal.timeout(60000)}),4*1024**2)).toString());
 let match;
 for(let page=1;page<=10&&!match;page++){
  const releases=await get(`${base}/releases?per_page=100&page=${page}`);check(Array.isArray(releases),'Invalid release response');
  for(const release of releases.filter(value=>value.draft===true)){
   for(let assetPage=1;assetPage<=10&&!match;assetPage++){
    const assets=await get(`${base}/releases/${release.id}/assets?per_page=100&page=${assetPage}`);
    check(Array.isArray(assets),'Invalid asset response');match=assets.find(asset=>String(asset.id)===config.assetId);if(assets.length<100)break;
   }
   if(match)break;
  }
  if(releases.length<100)break;
 }
 check(match&&match.name===`create-manta-app-${config.version}.tgz`&&match.size>0&&match.size<=MAX&&match.state==='uploaded','Asset must be bounded CLI TAR in same-repository draft release');
 const bytes=await boundedResponse(await fetch(`${base}/releases/assets/${config.assetId}`,{headers:{...headers,Accept:'application/octet-stream'},signal:AbortSignal.timeout(120000)}),MAX);
 check(bytes.length===match.size&&digest(bytes)===config.sha256,'Downloaded candidate size/SHA256 mismatch');
 const file=path.join(env.RUNNER_TEMP,match.name);await writeFile(file,bytes,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({stage:'candidate downloaded',repository:env.GITHUB_REPOSITORY,assetId:config.assetId,version:config.version,sha256:config.sha256,bytes:bytes.length}));
}
// Never forward the workflow environment to lifecycle scripts. In particular,
// no GitHub/npm tokens, SDK paths, npm configs or local caches are inherited.
export function cleanEnvironment(env,root,cache){return {
 PATH:env.PATH,HOME:root,TMPDIR:root,CI:'true',NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',MEDUSA_DISABLE_TELEMETRY:'true',
 npm_config_registry:REGISTRY,npm_config_cache:cache,npm_config_userconfig:path.join(root,'public.npmrc'),npm_config_globalconfig:path.join(root,'global.npmrc'),npm_config_strict_peer_deps:'true',npm_config_offline:'false',npm_config_audit:'false',npm_config_fund:'false',npm_config_ignore_scripts:'false',
 };}
const pause=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));
async function liveOwnedGroup(group){
 // Query only this session's process metadata, never host command lines/env.
 return new Promise((resolve,reject)=>{
  const query=spawn('/bin/ps',['-s',String(group),'-o','pid=,pgid=,sid=,stat='],{env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},stdio:['ignore','pipe','pipe']});let output='',stderr=false,failed=false;
  const fail=()=>{failed=true;query.kill('SIGKILL');};
  query.stdout.on('data',chunk=>{output+=chunk;if(output.length>65536)fail();});query.stderr.on('data',()=>{stderr=true;});
  const timer=setTimeout(fail,1000);query.once('error',()=>{failed=true;});
  query.once('close',code=>{
   clearTimeout(timer);
   try{
    check(!failed&&!stderr&&(code===0||(code===1&&!output.trim())),'Owned group cannot be inspected','OWNED_GROUP_INSPECTION');
    const rows=output.trim()?output.trim().split('\n').map(line=>line.trim().split(/\s+/)):[];
    check(rows.every(row=>row.length===4&&row.slice(0,3).every(value=>/^\d+$/.test(value))),'Invalid owned group metadata','OWNED_GROUP_INSPECTION');
    resolve(rows.some(([,pgrp,session,state])=>Number(pgrp)===group&&Number(session)===group&&!['Z','X'].includes(state[0])));
   }catch(error){reject(error);}
  });
 });
}
async function drainOwnedGroup(group,kill){
 if(!group)return;
 kill('SIGTERM');let deadline=Date.now()+1000;
 while(await liveOwnedGroup(group)){if(Date.now()>=deadline)break;await pause(25);}
 if(await liveOwnedGroup(group)){
  kill('SIGKILL');deadline=Date.now()+1000;
  while(await liveOwnedGroup(group)){if(Date.now()>=deadline)break;await pause(25);}
 }
 check(!await liveOwnedGroup(group),'Owned command group remains active','OWNED_GROUP_REMAINS');
}
export async function command(stage,executable,args,{cwd,env,inspect,expected,timeout=1800000}){
 console.log(`Starting ${stage}`);
 await new Promise((resolve,reject)=>{
  const child=spawn(executable,args,{cwd,env,detached:true,shell:false,stdio:['ignore','pipe','pipe']});let output='',overflow=false,timedOut=false,escalation,stopping=false,groupError;
  // detached:true creates exactly this new Linux process group and session.
  // Never signal the Factory job, host group or any unrelated process group.
  const kill=signal=>{if(child.pid)try{process.kill(-child.pid,signal);}catch(error){if(error.code!=='ESRCH')groupError=error;}};
  const stop=()=>{if(stopping)return;stopping=true;kill('SIGTERM');escalation=setTimeout(()=>kill('SIGKILL'),1500);};
  const signal=()=>{timedOut=true;stop();};process.once('SIGINT',signal);process.once('SIGTERM',signal);
  child.stdout.on('data',chunk=>{if(inspect||expected!==undefined){output+=chunk;if(output.length>4*1024**2){overflow=true;stop();}}});child.stderr.resume();
  const timer=setTimeout(signal,timeout);let error;
  child.once('error',value=>{error=value;});child.once('exit',stop);
  child.once('close',async code=>{
   clearTimeout(timer);process.off('SIGINT',signal);process.off('SIGTERM',signal);
   let primary;
   try{check(!error&&!overflow&&!timedOut&&code===0,`${stage} failed`);if(expected!==undefined)check(output.trim()===expected,'Unexpected command version');if(inspect)inspect(output);}catch(value){primary=value;}
   try{await drainOwnedGroup(child.pid,kill);check(!groupError,'Owned group stop failed','OWNED_GROUP_STOP');}
   catch(value){value.qaStage='cleanup';if(primary)console.error(`Secondary owned-group failure: ${failureDiagnostic(value)}`);else primary=value;}
   finally{clearTimeout(escalation);}
   if(primary)reject(primary);else resolve();
  });
 });console.log(`Passed ${stage}`);
}
export async function withConsumerCleanup(root,work,{remove=rm,probe=lstat,report=value=>console.log(value),reportError=value=>console.error(value)}={}){
 let result,primary,failed=false,cleanup;
 try{result=await work();}catch(error){primary=error;failed=true;}
 try{
  await remove(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  let absent=false;try{await probe(root);}catch(error){if(error.code==='ENOENT')absent=true;else throw error;}
  check(absent,'Consumer root remains after cleanup','CLEANUP_ROOT_REMAINS');
 }catch(error){cleanup=new Error('Consumer cleanup failed');cleanup.qaStage='cleanup';cleanup.qaCheck=error.qaCheck==='CLEANUP_ROOT_REMAINS'?'CLEANUP_ROOT_REMAINS':'CLEANUP_REMOVE_FAILED';cleanup.qaFsCode=CLEANUP_FS_CODES.has(error.code)?error.code:'UNKNOWN';}
 if(failed){if(cleanup)reportError(`Secondary cleanup failure: ${failureDiagnostic(cleanup)}`);throw primary;}
 if(cleanup)throw cleanup;
 report('Removed isolated candidate files, credentials and both npm caches');
 report(JSON.stringify(result));return result;
}
// Resolve npm's installed public executable. Guards are exercised independently.
export async function installedBin(tool){
 check(path.isAbsolute(tool),'Expected absolute creator installation');
 const executable=path.join(tool,'node_modules/.bin/create-manta-app'),target=path.join(tool,'node_modules/create-manta-app/bin/create-manta-app.mjs');
 check((await lstat(executable)).isSymbolicLink(),'Installed npm bin must be a symlink');
 check(await realpath(executable)===target,'Installed npm bin points outside the selected CLI');
 const info=await lstat(target);check(info.isFile()&&(info.mode&0o111)!==0,'Installed CLI must be executable');
 check((await readFile(target,'utf8')).startsWith('#!/usr/bin/env node\n'),'Installed CLI must use its Node hashbang');
 return executable;
}
async function npmPath(env){for(const dir of env.PATH.split(path.delimiter)){const file=path.join(dir,'npm');if(existsSync(file)){const target=await realpath(file);if(target.endsWith('/npm-cli.js'))return target;}}throw new Error('Native npm not found');}
async function jsonFile(file){return JSON.parse(await readFile(file,'utf8'));}
export async function main(env=process.env){
 const dispatch=dispatchInputs(env),config=configuration({...env,CLI_COMPOSITION:'all'});
 check((config.starter==='manta'&&config.mode==='mixed')||(config.starter==='forge'&&config.mode==='b2b'),'Unsupported candidate qualification case');
 check(process.versions.node==='24.14.1','Node 24.14.1 is required');
 const redis=new URL(env.REDIS_URL);check(redis.protocol==='redis:'&&redis.hostname==='127.0.0.1'&&!redis.username&&!redis.password&&/^\d+$/.test(redis.port),'Redis must be disposable local service');
 const file=path.join(env.RUNNER_TEMP,`create-manta-app-${config.version}.tgz`),expected=await validation('candidate-archive',async()=>inspectCandidate(await verifyLocalArtifact(file,dispatch),config.version));
 const root=await mkdtemp(path.join(env.RUNNER_TEMP,'manta-artifact-consumer-'));await chmod(root,0o700);
 return withConsumerCleanup(root,async()=>{
  const tool=path.join(root,'creator'),project=path.join(root,'commerce'),creatorCache=path.join(root,'creator-cache'),appCache=path.join(root,'application-cache');
  await mkdir(tool);await writeFile(path.join(tool,'package.json'),'{"private":true}');
  await writeFile(path.join(root,'public.npmrc'),`registry=${REGISTRY}\n@mantajs:registry=${REGISTRY}\n`,{mode:0o600});await writeFile(path.join(root,'global.npmrc'),'');
  await assertEmptyCache(creatorCache);await assertEmptyCache(appCache);
  const npm=await npmPath(env);check((await jsonFile(path.resolve(npm,'../../package.json'))).version==='11.21.3','npm 11.21.3 is required');
  const childEnv=cleanEnvironment(env,root,creatorCache);
  const run=(stage,args,cwd=root,options={})=>command(stage,process.execPath,args,{cwd,env:childEnv,...options});
  await run('native strict peer dependency configuration',[npm,'config','get','strict-peer-deps'],root,{env:{...childEnv,npm_config_cache:path.join(root,'configuration-check-cache')},expected:'true'});
  await assertEmptyCache(creatorCache);
  await run('cold candidate creator install',[npm,'install','--prefix',tool,'--save-exact','--no-audit','--no-fund',`--registry=${REGISTRY}`,file]);
  const cli=path.join(tool,'node_modules/create-manta-app');check((await jsonFile(path.join(cli,'package.json'))).version===config.version,'Installed creator version mismatch');
  const executable=await installedBin(tool);
  await command('candidate installed bin version',executable,['--version'],{cwd:root,env:childEnv,expected:config.version});
  const audit=async(stage,cwd)=>run(stage,[npm,'audit','--omit=dev','--audit-level=high','--json',`--registry=${REGISTRY}`],cwd,{timeout:180000,inspect(raw){
   const summary=productionAuditSummary(raw);check(summary.high===0&&summary.critical===0,'High/critical production advisory');console.log(JSON.stringify({stage,nativeReportSha256:digest(raw),...summary}));
  }});
  await audit('creator native production audit',tool);
  await assertEmptyCache(appCache);childEnv.npm_config_cache=appCache;childEnv.DATABASE_URL=config.databaseUrl;childEnv.REDIS_URL=redis.href;
  await command('cold candidate installed bin create, application install and setup',executable,artifactArguments(config,path.join(cli,'vendor')),{cwd:root,env:childEnv});
  const lock=await jsonFile(path.join(project,'package-lock.json'));await validation('installed-vendor-graph',()=>assertVendorGraph(lock,expected,config.version));
  for(const name of Object.keys(expected)){
   for(const location of Object.keys(lock.packages).filter(value=>value.endsWith('node_modules/'+name))){const installed=await jsonFile(path.join(project,location,'package.json'));check(installed.name===name&&installed.version===config.version,'Installed candidate manifest mismatch');}
   check('sha512-'+digest(await readFile(path.join(project,'vendor',expected[name].filename)),'sha512')===expected[name].integrity,'Copied vendor bytes changed');
  }
  const graph=await validation('installed-external-graph',()=>verifyExternalGraph(project,lock,expected));console.log(JSON.stringify({stage:'installed external graph verified',...graph}));
  await audit('application native production audit',project);
  const pg=await import(pathToFileURL(path.join(cli,'node_modules/pg/lib/index.js')));const client=new pg.default.Client({connectionString:config.databaseUrl});await client.connect();
  try{
   const state=async()=>({setup:await setupState(project),products:(await client.query('SELECT id,title FROM product WHERE deleted_at IS NULL ORDER BY id')).rows});
   const first=await state();check(first.products.length>0&&first.products.every(value=>typeof value.title==='string'&&value.title.length>0),'Seed products missing names');
   await run('backend and Admin build',[npm,'run','build','--workspace','apps/backend'],project,{env:{...childEnv,NODE_ENV:'production'}});
   await run('backend types',[npm,'run','typecheck','--workspace','apps/backend'],project,{env:{...childEnv,NODE_ENV:'production'}});
   await run('storefront production build',[npm,'run','build','--workspace','apps/storefront'],project,{env:{...childEnv,NODE_ENV:'production'}});
   await validation('setup-replay',async()=>{
    await run('setup replay',[npm,'run','setup'],project);
    assertReplayStable(first,await state());
   });
  }finally{await client.end();}
  return {result:'PASS',scope:'prepublication TAR candidate; external dependencies cold official npm; not proof of registry publication',version:config.version,assetId:dispatch.assetId,sha256:dispatch.sha256,starter:config.starter,mode:config.mode,packages:9};
 });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{if(process.argv[2]==='--validate-inputs'){dispatchInputs(process.env);console.log('Candidate inputs accepted');}else if(process.argv[2]==='--download')await download();else await main();}
 catch(error){console.error(`Candidate CLI consumer failed: ${failureDiagnostic(error)}; private child output is suppressed.`);process.exitCode=1;}
}
