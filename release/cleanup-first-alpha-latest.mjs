// Native tag-only cleanup of npm's first-publication default on four new names.
import assert from 'node:assert/strict';
import {writeFileSync,mkdtempSync,mkdirSync,rmSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {FIRST_NAMES} from './bootstrap-alpha1.mjs';
import {boundedRequest,REPOSITORY} from './prepare-suite.mjs';
import {nativePublisherEnvironment,validatePublisherEnvironment,READBACK_POLLS} from './publish-suite.mjs';
const VERSION='1.1.0-alpha.1';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function firstAlphaLatestState(name,tags){
 assert(FIRST_NAMES.includes(name),'First Alpha cleanup name refused');assert(tags&&typeof tags==='object'&&!Array.isArray(tags),'Invalid public tags');assert.equal(tags.alpha,VERSION,'Exact first Alpha tag required');
 if(!Object.hasOwn(tags,'latest'))return 'absent';assert.equal(tags.latest,VERSION,'Refuse to remove any other latest version');return 'first-alpha-latest';
}
export async function reconcileFirstAlphaLatest(name,{lookup,remove,polls=READBACK_POLLS,sleep:wait=sleep}){
 if(firstAlphaLatestState(name,await lookup(name))==='absent')return {name,status:'already-absent'};
 // A second anonymous check immediately precedes the only native mutation.
 if(firstAlphaLatestState(name,await lookup(name))==='absent')return {name,status:'already-absent'};
 let nativeError;try{await remove(name);}catch(error){nativeError=error;}
 for(let attempt=0;attempt<polls;attempt++){
  if(firstAlphaLatestState(name,await lookup(name))==='absent')return {name,status:'latest-absent-confirmed'};
  await wait(5000);
 }
 throw Error(`Latest cleanup visibility pending${nativeError?' after native-phase error':''}; never retry native removal automatically`);
}
export function nativeRemoveFirstAlphaLatest(name,{token,environment=process.env,execute=execFileSync}){
 assert(FIRST_NAMES.includes(name),'First Alpha cleanup name refused');assert(token&&token.length>20&&!/[\r\n]/.test(token),'Temporary npm owner token required');
 const directory=mkdtempSync(join(tmpdir(),'suite-native-tag-cleanup-'));try{
  const env=nativePublisherEnvironment(environment,directory),cwd=join(directory,'CWD');for(const path of [cwd,env.HOME,env.TMPDIR,env.NPM_CONFIG_CACHE])mkdirSync(path);
  writeFileSync(env.NPM_CONFIG_USERCONFIG,'//registry.npmjs.org/:_authToken='+token+'\n',{mode:0o600});chmodSync(env.NPM_CONFIG_USERCONFIG,0o600);writeFileSync(env.NPM_CONFIG_GLOBALCONFIG,'');
  execute('npm',['dist-tag','rm',name,'latest','--ignore-scripts','--registry=https://registry.npmjs.org',`--cache=${env.NPM_CONFIG_CACHE}`,`--userconfig=${env.NPM_CONFIG_USERCONFIG}`,`--globalconfig=${env.NPM_CONFIG_GLOBALCONFIG}`],{cwd,env,stdio:'inherit',timeout:120000});
 }finally{rmSync(directory,{recursive:true,force:true});}
}
export async function cleanupFirstAlphaLatest({environment=process.env,request=boundedRequest,execute=execFileSync}={}){
 assert.equal(environment.SUITE_ALPHA_BOOTSTRAP_CLEANUP_ENABLED,'true','First Alpha cleanup disabled');assert.equal(environment.GITHUB_REPOSITORY,REPOSITORY);assert.equal(environment.GITHUB_REF,'refs/heads/main');assert.equal(environment.GITHUB_EVENT_NAME,'workflow_dispatch');assert.equal(environment.GITHUB_EVENT_REPOSITORY_PRIVATE,'false');
 const token=environment.NPM_ALPHA_BOOTSTRAP_TOKEN;assert(token&&token.length>20&&!/[\r\n]/.test(token),'Temporary npm owner token required');const clean={...environment};delete clean.NPM_ALPHA_BOOTSTRAP_TOKEN;validatePublisherEnvironment(clean,execute('npm',['--version'],{encoding:'utf8'}).trim());
 const lookup=async name=>{const response=await request('https://registry.npmjs.org/-/package/'+encodeURIComponent(name)+'/dist-tags');assert.equal(response.status,200,'Public tag readback failed');return JSON.parse(response.body);};
 // All four must be public and within the closed rule before any removal.
 for(const name of FIRST_NAMES)firstAlphaLatestState(name,await lookup(name));
 const results=[];for(const name of FIRST_NAMES)results.push(await reconcileFirstAlphaLatest(name,{lookup,remove:name=>nativeRemoveFirstAlphaLatest(name,{token,environment:clean,execute})}));return {kind:'first-alpha-latest-cleanup',results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))cleanupFirstAlphaLatest().then(value=>console.log(JSON.stringify(value))).catch(error=>{console.error(error.message);process.exitCode=1;});
