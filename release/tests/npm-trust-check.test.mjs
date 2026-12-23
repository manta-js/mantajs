import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,statSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TRUST_READ_NAMES,trustReadCommand,safeTrustObservation,inspectNpmTrust} from '../check-npm-trust.mjs';
const publisher={id:'private-publisher-id',type:'github',repository:'manta-js/mantajs',file:'suite-release.yml',environment:'npm-release',permissions:['createPackage','createStagedPackage']};
test('native flattened and JSON-text publisher outputs match only the exact publishing binding',()=>{
 for(const value of [publisher,[publisher],JSON.stringify(publisher)])assert.equal(safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout:JSON.stringify(value)}).configurationMatches,true);
 for(const change of [p=>p.type='gitlab',p=>p.repository='other/repo',p=>p.file='suite-bootstrap.yml',p=>p.environment='other',p=>p.permissions=['createStagedPackage']]){const value=structuredClone(publisher);change(value);assert.equal(safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout:JSON.stringify(value)}).configurationMatches,false);}
 const split=[{...publisher,file:'other.yml'},{...publisher,repository:'other/repo'}];assert.equal(safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout:JSON.stringify(split)}).configurationMatches,false);
});
test('native npm emits separate JSON documents for multiple publishers and the matching publisher need not be first',()=>{
 const first={...publisher,repository:'other/repo',id:'escaped " } { publisher'};
 const stdout='\n'+JSON.stringify(first,null,2)+'\n\n'+JSON.stringify(publisher,null,2)+'\n';
 assert.equal(safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout}).configurationMatches,true);
 assert.equal(safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout:JSON.stringify(stdout)}).configurationMatches,true);
});
test('native denial and malformed output never echo credentials, URLs, fingerprints or provider IDs',()=>{
 const secret='PRIVATE_TOKEN_VALUE',url='https://www.npmjs.com/auth/cli/private-challenge';
 for(const code of ['EOTP','E403','E401','UNTRUSTED_'+secret,'constructor','__proto__',{private:secret}]){
  const row=safeTrustObservation(TRUST_READ_NAMES[0],{status:1,stdout:JSON.stringify({error:{code,summary:secret,detail:url,authUrl:url}}),stderr:secret});
  assert.equal(row.configurationMatches,false);assert.equal(typeof row.summary,'string');assert.doesNotMatch(JSON.stringify(row),/PRIVATE_TOKEN|private-challenge|https:|UNTRUSTED/);
 }
 const success=safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout:JSON.stringify(publisher)});assert.doesNotMatch(JSON.stringify(success),/private-publisher-id|sha256|credentialMarker/);
 for(const stdout of ['', 'not-json '+secret,'null','"'+secret+'"']){const row=safeTrustObservation(TRUST_READ_NAMES[0],{status:0,stdout});assert.equal(row.configurationMatches,false);assert.doesNotMatch(JSON.stringify(row),/PRIVATE_TOKEN/);}
});
test('diagnostic command construction accepts only four fixed native GET trust reads',()=>{
 assert.deepEqual(TRUST_READ_NAMES,['@mantajs/core','@mantajs/dashboard','@mantajs/sales-proposals','@mantajs/approvals','create-manta-app']);
 for(const name of TRUST_READ_NAMES)assert.deepEqual(trustReadCommand(name).slice(0,3),['trust','list',name]);
 for(const name of ['@mantajs/lists','--publish','../secret','create-manta-app; npm publish'])assert.throws(()=>trustReadCommand(name));
});
test('the hosted diagnostic pipes raw output, uses private config, emits only safe observations and removes ephemeral files',()=>{
 const root=mkdtempSync(join(tmpdir(),'npm-read-contract-'));const token='PRIVATE_EXISTING_AUTOMATION_TOKEN';const calls=[],logs=[];let privateDirectory;
 try{
  const environment={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'manta-js/mantajs',GITHUB_REF:'refs/heads/main',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_TEMP:root,PATH:'/native/npm/bin',NPM_ALPHA_BOOTSTRAP_TOKEN:token,NODE_OPTIONS:'untrusted-loader',GITHUB_TOKEN:'private-github-token'};
  const result=inspectNpmTrust({environment,emit:row=>logs.push(row),execute:(command,args,options)=>{
   assert.equal(command,'npm');calls.push(args);privateDirectory=options.cwd;assert.deepEqual(options.stdio,['ignore','pipe','pipe']);assert.equal(options.timeout,25000);
   assert.equal(statSync(options.env.NPM_CONFIG_USERCONFIG).mode&0o777,0o600);assert.equal(statSync(options.cwd).mode&0o777,0o700);assert.match(readFileSync(options.env.NPM_CONFIG_USERCONFIG,'utf8'),/PRIVATE_EXISTING_AUTOMATION_TOKEN/);
   assert.equal(options.env.NPM_ALPHA_BOOTSTRAP_TOKEN,undefined);assert.equal(options.env.GITHUB_TOKEN,undefined);assert.equal(options.env.NODE_OPTIONS,undefined);
   if(args[0]==='--version')return{status:0,stdout:'11.21.3\n'};
   assert.equal(args[0],'trust');assert.equal(args[1],'list');assert(TRUST_READ_NAMES.includes(args[2]));
   return args[2]===TRUST_READ_NAMES[0]?{status:1,stdout:JSON.stringify({error:{code:'EOTP',detail:token}}),stderr:token}:{status:0,stdout:JSON.stringify(JSON.stringify(publisher)),stderr:token};
  }});
  assert.equal(calls.length,6);assert.equal(result.length,5);assert.equal(result[0].code,'EOTP');assert.equal(logs.length,5);assert.doesNotMatch(JSON.stringify(logs),/PRIVATE_|private-publisher|https:|fingerprint|sha256/);assert.equal(existsSync(privateDirectory),false);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('wrong hosted context and wrong npm version stop before registry inspection',()=>{
 const root=mkdtempSync(join(tmpdir(),'npm-read-context-'));let calls=0;
 try{
  const environment={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'manta-js/mantajs',GITHUB_REF:'refs/heads/main',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_TEMP:root,PATH:'/native/npm/bin',NPM_ALPHA_BOOTSTRAP_TOKEN:'PRIVATE_EXISTING_AUTOMATION_TOKEN'};
  assert.throws(()=>inspectNpmTrust({environment:{...environment,GITHUB_REF:'refs/heads/dev'},execute:()=>{calls++;}}));assert.equal(calls,0);
  assert.throws(()=>inspectNpmTrust({environment,execute:()=>{calls++;return{status:0,stdout:'12.0.0'};}}));assert.equal(calls,1);
 }finally{rmSync(root,{recursive:true,force:true});}
});
