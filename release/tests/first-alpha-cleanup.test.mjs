import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
import {FIRST_NAMES} from '../bootstrap-alpha1.mjs';
import {firstAlphaLatestState,reconcileFirstAlphaLatest,nativeRemoveFirstAlphaLatest,cleanupFirstAlphaLatest} from '../cleanup-first-alpha-latest.mjs';
const version='1.1.0-alpha.1',name='@mantajs/lists',initial={alpha:version,latest:version};
const environment={PATH:'/controlled/bin:/usr/bin',ACTIONS_ID_TOKEN_REQUEST_URL:'https://fixture.invalid/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-oidc',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',GITHUB_REPOSITORY:'manta-js/mantajs',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_EVENT_REPOSITORY_PRIVATE:'false',SUITE_ALPHA_BOOTSTRAP_CLEANUP_ENABLED:'true',NPM_ALPHA_BOOTSTRAP_TOKEN:'fixture-secret-owner-token-only-for-local-contract'};
globalThis.fetch=async()=>{throw Error('Live transport forbidden in first Alpha cleanup contracts');};
test('closed four names alone permit exact first Alpha latest cleanup',()=>{
 for(const name of FIRST_NAMES){assert.equal(firstAlphaLatestState(name,initial),'first-alpha-latest');assert.equal(firstAlphaLatestState(name,{alpha:version}),'absent');}
 for(const name of ['@mantajs/core','@mantajs/bank-transfer','@mantajs/documents','other','create-manta-app-other'])assert.throws(()=>firstAlphaLatestState(name,initial),/name refused/);
 for(const tags of [{alpha:version,latest:'1.0.0'},{alpha:version,latest:'1.1.0-alpha.2'},{alpha:'1.1.0-alpha.2',latest:version},{latest:version},{alpha:version,latest:null}])assert.throws(()=>firstAlphaLatestState(name,tags));
});
test('fresh tag checks precede one native removal and public absence readback',async()=>{
 const events=[],values=[initial,initial,initial,{alpha:version}];const result=await reconcileFirstAlphaLatest(name,{lookup:async()=>{events.push('read');return values.shift();},remove:async()=>events.push('remove'),sleep:async()=>events.push('wait'),polls:3});assert.equal(result.status,'latest-absent-confirmed');assert.deepEqual(events,['read','read','remove','read','wait','read']);
 for(const current of [{alpha:version,latest:'1.0.0'},{alpha:'1.1.0-alpha.2',latest:version}]){let reads=0,removals=0;await assert.rejects(reconcileFirstAlphaLatest(name,{lookup:async()=>reads++?current:initial,remove:async()=>removals++}));assert.equal(removals,0);}
 let removals=0;assert.equal((await reconcileFirstAlphaLatest(name,{lookup:async()=>({alpha:version}),remove:async()=>removals++})).status,'already-absent');assert.equal(removals,0);
});
test('cleanup propagation remains bounded and never invokes native removal twice',async()=>{
 let removals=0,waits=0;await assert.rejects(reconcileFirstAlphaLatest(name,{lookup:async()=>initial,remove:async()=>{removals++;throw Error('Native uncertain');},sleep:async()=>waits++,polls:3}),/pending.*never retry/);assert.equal(removals,1);assert.equal(waits,3);
});
test('native cleanup is tag-only with sterile environment, private credential file, and retired directory',()=>{
 let directory,calls=0;nativeRemoveFirstAlphaLatest(name,{token:environment.NPM_ALPHA_BOOTSTRAP_TOKEN,environment:{...environment,HOME:'/inherited',NPM_CONFIG_CACHE:'/inherited-cache',NODE_OPTIONS:'inherited',NPM_ALPHA_BOOTSTRAP_TOKEN:environment.NPM_ALPHA_BOOTSTRAP_TOKEN},execute:(command,args,options)=>{calls++;assert.equal(command,'npm');assert.deepEqual(args.slice(0,4),['dist-tag','rm',name,'latest']);assert(!args.includes('publish'));assert(!args.some(arg=>arg.includes(environment.NPM_ALPHA_BOOTSTRAP_TOKEN)));assert.equal(options.env.NPM_ALPHA_BOOTSTRAP_TOKEN,undefined);assert.equal(options.env.NODE_OPTIONS,undefined);directory=dirname(options.cwd);assert.equal(statSync(directory).mode&0o777,0o700);assert.equal(statSync(options.env.NPM_CONFIG_USERCONFIG).mode&0o777,0o600);assert.equal(readFileSync(options.env.NPM_CONFIG_USERCONFIG,'utf8'),'//registry.npmjs.org/:_authToken='+environment.NPM_ALPHA_BOOTSTRAP_TOKEN+'\n');assert(options.env.HOME.startsWith(directory));assert(options.env.NPM_CONFIG_CACHE.startsWith(directory));}});assert.equal(calls,1);assert(!existsSync(directory));assert.throws(()=>nativeRemoveFirstAlphaLatest('@mantajs/core',{token:environment.NPM_ALPHA_BOOTSTRAP_TOKEN,environment}),/name refused/);
});
test('all four tag sets and GitHub context are checked before any cleanup mutation',async()=>{
 let mutations=0,reads=0;const execute=(command,args)=>{if(args[0]==='--version')return '11.21.3\n';mutations++;};await assert.rejects(cleanupFirstAlphaLatest({environment,execute,request:async(url,options)=>{assert.equal(options,undefined);reads++;return {status:200,body:Buffer.from(JSON.stringify(reads===4?{alpha:version,latest:'1.0.0'}:initial))};}}));assert.equal(reads,4);assert.equal(mutations,0);
 for(const patch of [{GITHUB_REF:'refs/heads/dev'},{GITHUB_EVENT_NAME:'push'},{GITHUB_EVENT_REPOSITORY_PRIVATE:'true'},{SUITE_ALPHA_BOOTSTRAP_CLEANUP_ENABLED:'false'}])await assert.rejects(cleanupFirstAlphaLatest({environment:{...environment,...patch},execute,request:async()=>{throw Error('Transport must not be used');}}));assert.equal(mutations,0);
 const source=readFileSync(new URL('../../.github/workflows/suite-bootstrap-cleanup.yml',import.meta.url),'utf8');assert.match(source,/group: mantajs-suite-npm-release/);assert.match(source,/cancel-in-progress: false/);assert.match(source,/workflow_dispatch:/);assert(!source.includes('publish-suite.mjs'));assert(source.includes('secrets.NPM_ALPHA_BOOTSTRAP_TOKEN'));
});
