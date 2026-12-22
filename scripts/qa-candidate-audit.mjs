import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,realpath} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {boundedRequest} from '../release/prepare-suite.mjs';
import {auditLevel,assertProductionAudit,productionAuditSummary,validateVersion,selectedPackages,supportsSalesDesk} from './qa-cli-consumer.mjs';
const REPO='manta-js/mantajs',REGISTRY='https://registry.npmjs.org/';
const sha=raw=>createHash('sha256').update(raw).digest('hex');
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const artifactFile=(name,version)=>`${name.replace('@','').replace('/','-')}-${version}.tgz`;
const ordered=x=>JSON.stringify(Object.entries(x??{}).sort(([a],[b])=>a.localeCompare(b)));
export function validateAuditPayload(payload,version){
 validateVersion(version);assert(record(payload)&&payload.schemaVersion===1&&payload.version===version);
 const compositions=supportsSalesDesk(version)?['core','sales-desk']:['core'];
 const owned=selectedPackages(compositions.at(-1));
 const expected=new Map();
 for(const composition of compositions)for(const starter of ['manta','forge'])for(const kind of ['backend','frontend']){
  expected.set([starter,composition,kind].join('-'),selectedPackages(composition));
 }
 assert(Array.isArray(payload.artifacts));assert.deepEqual(payload.artifacts.map(a=>a.name).sort(),[...owned].sort());
 const artifacts=new Map(payload.artifacts.map(a=>{assert.equal(a.version,version);assert(/^sha512-[A-Za-z0-9+/]{86}==$/.test(a.integrity));return[a.name,a];}));
 assert(Array.isArray(payload.graphs));assert.deepEqual(payload.graphs.map(g=>g.name).sort(),[...expected.keys()].sort());
 for(const g of payload.graphs){
  assert(record(g.packageJson)&&record(g.workspaces)&&record(g.packageLock));
  const full=g.name.endsWith('-frontend');assert.deepEqual(Object.keys(g.workspaces).sort(),full?['apps/backend/package.json','apps/storefront/package.json']:['apps/backend/package.json']);
  const lock=g.packageLock;assert.equal(lock.lockfileVersion,3);assert(record(lock.packages)&&record(lock.packages['']));
  const manifests=[['',g.packageJson],...Object.entries(g.workspaces).map(([name,p])=>[name.slice(0,-'/package.json'.length),p])];
  for(const [location,manifest]of manifests){assert(record(manifest)&&record(lock.packages[location]));for(const key of ['dependencies','devDependencies','optionalDependencies'])assert.equal(ordered(manifest[key]),ordered(lock.packages[location][key]),'Manifest differs from the native lock');}
  const wanted=expected.get(g.name),found=[];
  for(const [location,entry]of Object.entries(lock.packages)){
   assert(record(entry));
   const name=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1];
   assert(!entry.name?.startsWith('@mantajs/')||entry.name===name,'Package alias is outside the release');
   for(const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']){
    for(const [key,spec]of Object.entries(entry[field]??{})){
     assert(!key.startsWith('@mantajs/')||wanted.includes(key),'Unexpected Manta dependency');
     assert(!String(spec).startsWith('npm:@mantajs/'),'Manta dependency aliases are not allowed');
    }
   }
   if(entry.link){assert(!name);assert(['apps/backend','apps/storefront'].includes(entry.resolved));assert(full||entry.resolved==='apps/backend');continue;}
   if(name){assert(wanted.includes(name));assert.equal(entry.version,version);assert.equal(entry.integrity,artifacts.get(name).integrity);found.push(name);}
   if(entry.resolved?.startsWith('file:')){assert(name&&wanted.includes(name));assert.equal(entry.resolved,`file:vendor/${artifactFile(name,version)}`);}
   else if(entry.resolved!==undefined){const url=new URL(entry.resolved);assert.equal(url.origin,'https://registry.npmjs.org');assert(!url.username&&!url.password&&!url.hash);}
  }
  assert.deepEqual(found.sort(),[...wanted].sort(),'Native composition is incomplete');
 }
 return payload.graphs;
}
export function candidateAuditArguments(version){
 return ['audit','--package-lock-only','--omit=dev','--audit-level='+auditLevel(version),'--ignore-scripts','--json',`--registry=${REGISTRY}`];
}
async function main(){
 const {CANDIDATE_RELEASE_ID:releaseId,CANDIDATE_ASSET_ID:assetId,CANDIDATE_SHA256:digest,CANDIDATE_VERSION:version,GH_TOKEN:token,RUNNER_TEMP:temp}=process.env;
 assert(/^\d{1,15}$/.test(releaseId??'')&&/^\d{1,15}$/.test(assetId??'')&&/^[a-f0-9]{64}$/.test(digest??''));validateVersion(version);assert(token&&temp);
 const meta=await boundedRequest(`https://api.github.com/repos/${REPO}/releases/${releaseId}`,{token,maxBytes:2*1024**2});assert.equal(meta.status,200);
 const asset=JSON.parse(meta.body).assets.find(a=>String(a.id)===assetId);assert(asset&&asset.name===`candidate-audit-inputs-${version}.json`&&asset.size<=16*1024**2&&asset.digest===`sha256:${digest}`);
 const fetched=await boundedRequest(`https://api.github.com/repos/${REPO}/releases/assets/${assetId}`,{token,accept:'application/octet-stream',maxBytes:16*1024**2});assert.equal(fetched.status,200);assert.equal(sha(fetched.body),digest);
 const graphs=validateAuditPayload(JSON.parse(fetched.body),version),directory=await mkdtemp(path.join(temp,'manta-native-audit-'));
 let npm;for(const entry of process.env.PATH.split(path.delimiter)){const file=path.join(entry,'npm');if(existsSync(file)){const target=await realpath(file);if(target.endsWith('/npm-cli.js')){npm=target;break;}}}assert(npm);
 assert.equal(JSON.parse(await readFile(path.resolve(npm,'../../package.json'),'utf8')).version,'11.21.3');
 const results=[];
 for(const graph of graphs){
  const cwd=path.join(directory,graph.name);await mkdir(cwd);const json=x=>JSON.stringify(x,null,2)+'\n';
  await writeFile(path.join(cwd,'package.json'),json(graph.packageJson));await writeFile(path.join(cwd,'package-lock.json'),json(graph.packageLock));
  for(const [name,value]of Object.entries(graph.workspaces)){await mkdir(path.dirname(path.join(cwd,name)),{recursive:true});await writeFile(path.join(cwd,name),json(value));}
  const home=path.join(cwd,'home');await mkdir(home);const config=path.join(cwd,'user.npmrc'),globalConfig=path.join(cwd,'global.npmrc');await writeFile(config,'');await writeFile(globalConfig,'');
  const env={PATH:process.env.PATH,HOME:home,CI:'true',LANG:'C.UTF-8',NPM_CONFIG_USERCONFIG:config,NPM_CONFIG_GLOBALCONFIG:globalConfig,NPM_CONFIG_CACHE:path.join(cwd,'cache'),NPM_CONFIG_LOGS_MAX:'0',NPM_CONFIG_IGNORE_SCRIPTS:'true',NPM_CONFIG_UPDATE_NOTIFIER:'false'};
  let raw,error;try{raw=execFileSync(process.execPath,[npm,...candidateAuditArguments(version)],{cwd,env,timeout:120000,maxBuffer:16*1024**2,stdio:['ignore','pipe','pipe']});}catch(e){raw=e.stdout;error=e;}
  assert(raw,'Native audit response missing');const summary=productionAuditSummary(raw.toString());const result={graph:graph.name,inputSha256:digest,lockSha256:sha(Buffer.from(json(graph.packageLock))),...summary};console.log(JSON.stringify(result));assertProductionAudit(summary,version);assert(!error,'Native audit did not succeed');results.push(result);
 }
 console.log(JSON.stringify({status:'passed',version,scope:'Native production advisory audit of all exact candidate lock graphs; actual installed graph equality is qualified separately by the cold consumer.',inputSha256:digest,graphs:results.length}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error('Candidate dependency audit failed:',e.message);process.exitCode=1;});
