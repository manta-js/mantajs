// Temporary native npm Alpha channel for the four exact names until trusted publishing is configured.
import assert from 'node:assert/strict';
import {writeFileSync,chmodSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepare,verifyArchive,boundedRequest,REPOSITORY} from './prepare-suite.mjs';
import {stateStore,reconcilePackage,registryLookup,registryReadback,tagAdvance,nativePublisher,validatePublisherEnvironment} from './publish-suite.mjs';
export const FIRST_NAMES=Object.freeze(['@mantajs/lists','@mantajs/approvals','@mantajs/sales-representative','create-manta-app']);
// A scoped package's anonymous dist-tags endpoint can return401 before the
// package exists. Only the exact first Alpha publication uses its package404.
export async function verifyTemporaryAlphaTag(record,{request=boundedRequest,advance=tagAdvance}={}){
 assert(FIRST_NAMES.includes(record.name),'Temporary publisher name refused');assert.match(record.version,/^1\.1\.0-alpha\.[1-9]\d*$/);assert.equal(record.tag,'alpha');
 const response=await request('https://registry.npmjs.org/'+encodeURIComponent(record.name));
 if(record.version==='1.1.0-alpha.1'){
  assert.equal(response.status,404,'First Alpha1 bootstrap requires a genuinely absent package');return;
 }
 assert.equal(response.status,200,'Later temporary Alpha requires the genuine package to exist');const value=JSON.parse(response.body);assert.equal(value.name,record.name);assert(value.versions?.['1.1.0-alpha.1'],'Initial Alpha1 must already be public before corrective Alpha');await advance(record);
}
export async function bootstrap(planFile,out){
 assert.equal(process.env.SUITE_ALPHA_BOOTSTRAP_ENABLED,'true','One-off bootstrap disabled');assert.equal(process.env.GITHUB_REPOSITORY,REPOSITORY);assert.equal(process.env.GITHUB_REF,'refs/heads/main');const token=process.env.NPM_ALPHA_BOOTSTRAP_TOKEN;assert(token&&token.length>20&&!/[\r\n]/.test(token),'Temporary npm owner token required');const environment={...process.env};delete environment.NPM_ALPHA_BOOTSTRAP_TOKEN;validatePublisherEnvironment(environment,execFileSync('npm',['--version'],{encoding:'utf8'}).trim());const ready=await prepare(planFile,out);assert(!ready.disabled);assert.equal(ready.plan.qualification.assetId>0,true);const records=FIRST_NAMES.map(name=>ready.archives.find(row=>row.name===name));assert(records.every(Boolean));
 const results=await Promise.all(records.map(async record=>{assert.match(record.version,/^1\.1\.0-alpha\.[1-9]\d*$/);assert.equal(record.tag,'alpha');assert(Date.now()<ready.auditExpiresAt,'Candidate approval expired');verifyArchive(record.path,record);const state=stateStore(ready.plan.releaseId,ready.planSha256,record);return {name:record.name,...await reconcilePackage(record,{...state,lookup:()=>registryLookup(record),readback:value=>registryReadback(record,value),beforeIntent:()=>verifyTemporaryAlphaTag(record),publish:async()=>{await verifyTemporaryAlphaTag(record);nativePublisher(record,{environment,execute:(command,args,options)=>{writeFileSync(options.env.NPM_CONFIG_USERCONFIG,'//registry.npmjs.org/:_authToken='+token+'\n',{mode:0o600});chmodSync(options.env.NPM_CONFIG_USERCONFIG,0o600);execFileSync(command,args,options);}});}})};}));
 return {status:'first-four-registry-confirmed-pipeline-pending',results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){bootstrap(process.argv[2]??'release/plan.json',process.argv[3]??process.env.RUNNER_TEMP+'/alpha1-bootstrap').then(r=>console.log(JSON.stringify(r))).catch(error=>{console.error(error.message);process.exitCode=1;});}
