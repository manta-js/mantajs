// Only this helper mutates a draft's append-only state and calls native npm.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {prepare, boundedRequest, github, verifyArchive, hash, REPOSITORY} from './prepare-suite.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// A prior intention is a publication barrier, not permission to retry.
export async function reconcilePackage(record,d){
 const current=await d.lookup();const state=await d.getState();
 const confirm=async(status,value)=>{assert.equal(value.dist?.integrity,record.integrity,'Existing registry integrity differs');await d.readback(value);await d.persistConfirmed();return {status};};
 if(current)return confirm('already-public',current);
 if(state.confirmed)throw Error('Previously confirmed version disappeared; operator reconciliation required');
 if(state.intent)throw Error('Previous publication intent pending/uncertain; never republish automatically');
 await d.persistIntent(); // Must be durably acknowledged and read back before npm.
 let nativeError;try{await d.publish();}catch(e){nativeError=e;}
 for(let attempt=0;attempt<(d.polls??24);attempt++){
  let value;try{value=await d.lookup();}catch{value=null;}
  if(value)return confirm('confirmed',value);await (d.sleep??sleep)(5000);
 }
 throw Error(`Publication pending/uncertain${nativeError?' after native npm error':''}; intent retained, reconcile registry without republishing`);
}
function identity(record,planSha256){return {schemaVersion:1,planSha256,package:record.name,version:record.version,sha256:record.sha256,integrity:record.integrity};}
function assertIdentity(value,expected){for(const [k,v]of Object.entries(expected)){if(k==='planSha256'){assert.match(value[k]??'',/^[a-f0-9]{64}$/);continue;}assert.equal(value[k],v,`Persisted intention identity differs: ${k}`);}}
export function stateStore(releaseId,planSha256,record,{githubFn=github,request=boundedRequest}={}){
 const expected=identity(record,planSha256),stem=`suite-publication-${record.name.replace('@','').replace('/','-')}-${record.version}`;
 async function find(kind){const r=await githubFn(`/repos/${REPOSITORY}/releases/${releaseId}`);const name=`${stem}-${kind}.json`;const entries=r.assets.filter(a=>a.name===name);assert(entries.length<=1,'Duplicate durable state');if(!entries.length)return null;const res=await request(`https://api.github.com/repos/${REPOSITORY}/releases/assets/${entries[0].id}`,{token:process.env.GH_TOKEN,accept:'application/octet-stream',maxBytes:32768});assert.equal(res.status,200);const value=JSON.parse(res.body);assertIdentity(value,expected);assert.equal(value.kind,kind);return value;}
 async function append(kind){const existing=await find(kind);if(existing){assert.notEqual(kind,'intent','An intention already exists; refuse another native publish');return existing;}const value={...expected,kind,at:new Date().toISOString(),workflowRun:String(process.env.GITHUB_RUN_ID??'unknown')};const bytes=Buffer.from(JSON.stringify(value)+'\n');const name=`${stem}-${kind}.json`;const result=await request(`https://uploads.github.com/repos/${REPOSITORY}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`,{token:process.env.GH_TOKEN,method:'POST',body:bytes,maxBytes:65536,accept:'application/vnd.github+json'});assert.equal(result.status,201,'State append failed/conflicted; do not invoke npm');const actual=await find(kind);assert.deepEqual(actual,value,'Durable intention readback differs');return actual;}
 return {getState:async()=>({intent:await find('intent'),confirmed:await find('confirmed')}),persistIntent:()=>append('intent'),persistConfirmed:()=>append('confirmed')};
}
async function registryLookup(record){
 const result=await boundedRequest(`https://registry.npmjs.org/${encodeURIComponent(record.name)}/${encodeURIComponent(record.version)}`);if(result.status===404)return null;assert.equal(result.status,200,`Registry lookup failed (${result.status}); not absence`);const value=JSON.parse(result.body);assert.equal(value.name,record.name);assert.equal(value.version,record.version);return value;
}
async function registryReadback(record,value){
 assert.equal(value.dist?.integrity,record.integrity);const url=new URL(value.dist.tarball);assert.equal(url.origin,'https://registry.npmjs.org');const tar=await boundedRequest(url.href,{maxBytes:record.bytes});assert.equal(tar.status,200);assert.equal(tar.body.length,record.bytes);assert.equal(hash(tar.body),record.sha256);assert.equal('sha512-'+createHash('sha512').update(tar.body).digest('base64'),record.integrity);
 const tags=await boundedRequest(`https://registry.npmjs.org/-/package/${encodeURIComponent(record.name)}/dist-tags`);assert.equal(tags.status,200);assert.equal(JSON.parse(tags.body)[record.tag??'latest'],record.version,'Dist-tag differs; never move it automatically');
}
function nativePublisher(record){
 assert.equal(execFileSync('npm',['--version'],{encoding:'utf8'}).trim(),'11.21.3','Exact npm toolchain required');
 for(const [key,value]of Object.entries(process.env))if(value&&(/^(NODE_AUTH_TOKEN|NPM_TOKEN)$/i.test(key)||/npm_config_.*(token|_auth|password)/i.test(key)))throw Error('Static npm authentication is forbidden');
 assert(process.env.ACTIONS_ID_TOKEN_REQUEST_URL&&process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,'GitHub OIDC must be provided');assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
 verifyArchive(record.path,record);const dir=mkdtempSync(join(tmpdir(),'suite-native-npm-'));try{writeFileSync(join(dir,'empty-user.npmrc'),'');writeFileSync(join(dir,'empty-global.npmrc'),'');
  // Absolute qualified TAR, sterile cwd/config, no source lifecycle or token fallback.
  execFileSync('npm',['publish',record.path,'--ignore-scripts','--provenance','--access','public','--tag',record.tag,'--registry=https://registry.npmjs.org',`--userconfig=${join(dir,'empty-user.npmrc')}`,`--globalconfig=${join(dir,'empty-global.npmrc')}`],{cwd:dir,stdio:'inherit',timeout:120000,env:{...process.env,NPM_CONFIG_REGISTRY:'https://registry.npmjs.org',NPM_CONFIG_IGNORE_SCRIPTS:'true'}});
 }finally{rmSync(dir,{recursive:true,force:true});}
}
export async function publish(planFile,out){
 assert.equal(process.env.SUITE_NPM_RELEASE_ENABLED,'true','Publication activation is false by default');const ready=await prepare(planFile,out);if(ready.disabled)return {disabled:true};if(process.env.EXPECTED_PLAN_SHA256)assert.equal(ready.planSha256,process.env.EXPECTED_PLAN_SHA256,'Prepare/publish plan changed');
 // Bank has its own publisher/repository; require actual exact public bytes first.
 for(const bank of ready.plan.external){const value=await registryLookup(bank);assert(value,'External Bank release not public');assert.equal(value.dist.integrity,bank.integrity);const url=new URL(value.dist.tarball);assert.equal(url.origin,'https://registry.npmjs.org');const res=await boundedRequest(url.href,{maxBytes:64*1024**2});assert.equal(res.status,200);assert.equal(hash(res.body),bank.sha256);assert.equal('sha512-'+createHash('sha512').update(res.body).digest('base64'),bank.integrity);}
 const results=[];for(const record of ready.archives){
  // Recheck the digest and source qualification immediately before each phase.
  assert(Date.now()<ready.auditExpiresAt,'Audit expired during publication; renew qualification before continuing');verifyArchive(record.path,record);
  const state=stateStore(ready.plan.releaseId,ready.planSha256,record);const result=await reconcilePackage(record,{...state,lookup:()=>registryLookup(record),readback:value=>registryReadback(record,value),publish:()=>nativePublisher(record)});results.push({name:record.name,version:record.version,...result});
 }
 const receipt={kind:'suite-publication-registry-readback',status:'registry-confirmed-documentation-pending',planSha256:ready.planSha256,sourceHead:ready.sourceHead,packages:results,documentation:'Public consumer replay and qualified documentation deployment must still be completed; this workflow does not claim delivery.'};writeFileSync(resolve(out,'REGISTRY_READBACK.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});return receipt;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [planFile='release/plan.json',out=process.env.RUNNER_TEMP+'/suite-publish']=process.argv.slice(2);publish(planFile,out).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1;});
}
