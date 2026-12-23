// Owner-authenticated inspection only. No package publication or trust mutation.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const TRUST_READ_NAMES=Object.freeze(['@mantajs/core','@mantajs/dashboard','@mantajs/sales-proposals','@mantajs/approvals','create-manta-app']);
const errors=Object.freeze({EOTP:'Owner verification required by registry.',E403:'Registry denied trust inspection.',E401:'Registry authentication denied.',ENEEDAUTH:'Registry authentication denied.',E404:'Registry trust endpoint unavailable.',ETIMEDOUT:'Registry inspection timed out.',ESOCKETTIMEDOUT:'Registry inspection timed out.',ENOTFOUND:'Registry could not be reached.',EAI_AGAIN:'Registry could not be reached.'});
function jsonDocuments(raw){
 const values=[];let cursor=0;
 while(cursor<raw.length){
  while(cursor<raw.length&&/\s/.test(raw[cursor]))cursor++;
  if(cursor===raw.length)break;
  const start=cursor;
  if('{["'.includes(raw[cursor])){
   let depth=0,quoted=false,escaped=false;
   for(;cursor<raw.length;cursor++){
    const character=raw[cursor];
    if(quoted){if(escaped)escaped=false;else if(character==='\\')escaped=true;else if(character==='"')quoted=false;}
    else if(character==='"')quoted=true;else if(character==='{'||character==='[')depth++;else if(character==='}'||character===']')depth--;
    if(!quoted&&depth===0){cursor++;break;}
   }
  }else while(cursor<raw.length&&!/\s/.test(raw[cursor]))cursor++;
  values.push(JSON.parse(raw.slice(start,cursor)));
 }
 return values.length===1?values[0]:values;
}
function nativeJson(raw){
 assert(typeof raw==='string'&&raw.length<=128*1024,'Unreadable native output');
 let value=jsonDocuments(raw);
 // npm11.21.3 emits one JSON document per publisher. Display can also encode
 // JSON text again. Preserve every record without logging raw API claims.
 for(let depth=0;typeof value==='string'&&depth<2;depth++)value=jsonDocuments(value);
 return value;
}
export function trustReadCommand(name){
 assert(TRUST_READ_NAMES.includes(name),'Unsupported diagnostic package');
 return ['trust','list',name,'--json','--registry=https://registry.npmjs.org/','--fetch-retries=0','--fetch-timeout=20000'];
}
export function safeTrustObservation(name,result){
 assert(TRUST_READ_NAMES.includes(name),'Unsupported diagnostic package');
 const empty={package:name,configurationMatches:false,repositoryMatch:false,workflowMatch:false,environmentMatch:false,publishAllowed:false};
 let value;try{value=nativeJson(String(result.stdout??''));}catch{return {...empty,code:result.status===0?'UNREADABLE_OUTPUT':'NATIVE_ERROR',summary:'Native npm did not return a readable trust result.'};}
 if(result.status!==0||value?.error){
  const code=value?.error?.code??result.error?.code;
  const known=typeof code==='string'&&Object.hasOwn(errors,code);
  return {...empty,code:known?code:'NATIVE_ERROR',summary:known?errors[code]:'Native npm trust inspection failed.'};
 }
 const records=Array.isArray(value)?value:[value];
 if(!records.every(row=>row&&typeof row==='object'&&!Array.isArray(row)))return {...empty,code:'UNREADABLE_OUTPUT',summary:'Native npm did not return a readable trust result.'};
 const checks=records.map(row=>({repositoryMatch:row.type==='github'&&row.repository==='manta-js/mantajs',workflowMatch:row.file==='suite-release.yml',environmentMatch:row.environment==='npm-release',publishAllowed:Array.isArray(row.permissions)&&row.permissions.includes('createPackage')}));
 const matching=checks.find(row=>Object.values(row).every(Boolean));
 return {...empty,...(matching??Object.fromEntries(['repositoryMatch','workflowMatch','environmentMatch','publishAllowed'].map(key=>[key,checks.some(row=>row[key])]))),code:'OK',configurationMatches:!!matching,summary:matching?'Expected GitHub publisher with publish permission observed.':'No matching publisher was returned by native npm.'};
}
export function inspectNpmTrust({environment=process.env,execute=spawnSync,emit=value=>console.log(JSON.stringify(value))}={}){
 assert.equal(environment.GITHUB_ACTIONS,'true','GitHub-hosted diagnostic context required');
 assert.equal(environment.GITHUB_REPOSITORY,'manta-js/mantajs','Unexpected diagnostic repository');
 assert.equal(environment.GITHUB_REF,'refs/heads/main','Diagnostic requires main');
 assert.equal(environment.RUNNER_ENVIRONMENT,'github-hosted','GitHub-hosted diagnostic context required');
 const token=environment.NPM_ALPHA_BOOTSTRAP_TOKEN;
 assert(typeof token==='string'&&token.length>20&&!/[\r\n]/.test(token),'Existing automation credential required');
 assert(environment.RUNNER_TEMP&&environment.PATH,'Diagnostic runtime required');
 const directory=mkdtempSync(join(environment.RUNNER_TEMP,'npm-trust-read-'));
 try{
  const auth=join(directory,'owner.npmrc'),global=join(directory,'global.npmrc');
  writeFileSync(auth,'//registry.npmjs.org/:_authToken='+token+'\n',{mode:0o600,flag:'wx'});writeFileSync(global,'',{mode:0o600,flag:'wx'});
  for(const name of ['home','cache'])mkdirSync(join(directory,name),{mode:0o700});
  const env={PATH:environment.PATH,HOME:join(directory,'home'),CI:'true',LANG:'C.UTF-8',NPM_CONFIG_USERCONFIG:auth,NPM_CONFIG_GLOBALCONFIG:global,NPM_CONFIG_CACHE:join(directory,'cache'),NPM_CONFIG_IGNORE_SCRIPTS:'true',NPM_CONFIG_LOGS_MAX:'0',NPM_CONFIG_AUDIT:'false',NPM_CONFIG_FUND:'false',NPM_CONFIG_UPDATE_NOTIFIER:'false',NPM_CONFIG_BROWSER:'false'};
  const options={cwd:directory,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:25000,maxBuffer:128*1024};
  const version=execute('npm',['--version'],options);
  assert(version.status===0&&String(version.stdout).trim()==='11.21.3','Exact native npm11.21.3 required');
  const results=[];
  for(const name of TRUST_READ_NAMES){
   let result;try{result=execute('npm',trustReadCommand(name),options);}catch{result={status:null};}
   // Raw results stay in ephemeral mode600 files and are never uploaded/logged.
   const stem=name.replace('@','').replace('/','-');
   writeFileSync(join(directory,stem+'.stdout'),String(result.stdout??''),{mode:0o600,flag:'wx'});writeFileSync(join(directory,stem+'.stderr'),String(result.stderr??''),{mode:0o600,flag:'wx'});
   const observation=safeTrustObservation(name,result);results.push(observation);emit(observation);
  }
  return results;
 }finally{rmSync(directory,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const results=inspectNpmTrust();process.exitCode=results.every(row=>row.configurationMatches)?0:1;}
 catch{console.error('Read-only npm trust diagnostic could not complete. No configuration change was attempted.');process.exitCode=1;}
}
