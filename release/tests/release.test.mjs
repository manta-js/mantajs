import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm, readFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {validatePlan, verifyArchive, verifyVendorSet, verifySuiteRelationships, boundedRequest, hash, WORKSPACES,npmSemver,releaseTag} from '../prepare-suite.mjs';
import * as releasePolicy from '../prepare-suite.mjs';
import {reconcilePackage,stateStore,assertTagAdvance,READBACK_POLLS,validatePublisherEnvironment} from '../publish-suite.mjs';
const sha='a'.repeat(40), tree='b'.repeat(40), digest='c'.repeat(64), now=Date.parse('2026-12-12T12:00:00Z');
// All transports below are injected simulations. An accidental default fetch is a local failure.
globalThis.fetch=async()=>{throw new Error('Live transport is forbidden in release contract tests');};
function fixture(){
 const packages=Object.entries(WORKSPACES).map(([name,workspace],index)=>({name,workspace,version:'1.0.0',sourceTree:tree,sourceCommit:sha,filename:name.replace('@','').replace('/','-')+'.tgz',assetId:23+index,bytes:1024,sha256:digest,integrity:'sha512-'+Buffer.alloc(64).toString('base64'),tag:'latest'}));
 const plan={schemaVersion:1,enabled:true,releaseId:123,releaseTag:'suite-qualified-1',sourceCommit:sha,repository:'manta-js/mantajs',qualification:{assetId:12,sha256:digest},documentation:{preparedAt:'2026-12-12T10:00:00Z',branch:'docs/prepared-1',baseCommit:sha,coverageSha256:digest,diffSha256:digest,owner:'release-owner'},packages,external:[{name:'@mantajs/bank-transfer',version:'1.0.0',integrity:'sha512-'+Buffer.alloc(64).toString('base64'),sha256:digest,qualificationSha256:digest,sourceRepository:'manta-js/medusa-plugin-bank-transfer',sourceCommit:sha,sourceTree:tree},{name:'@mantajs/documents',version:'1.0.0',integrity:'sha512-'+Buffer.alloc(64).toString('base64'),sha256:digest,qualificationSha256:digest,sourceRepository:'manta-js/medusa-plugin-documents',sourceCommit:sha,sourceTree:tree}]};
 const attestation={schemaVersion:1,sourceCommit:sha,status:'qualified',sanitized:true,qualification:{sha256:digest,checkedAt:'2026-12-12T11:00:00Z',reviewer:'qualified-reviewer'},documentation:plan.documentation,packages:packages.map(p=>({name:p.name,version:p.version,sha256:p.sha256,integrity:p.integrity,sourceCommit:p.sourceCommit,sourceTree:p.sourceTree,checks:{types:'passed',quality:'passed',tests:'passed',build:'passed',distribution:'passed',licenses:'passed',privacy:'passed'},audit:{checkedAt:'2026-12-12T11:00:00Z',expiresAt:'2026-12-13T11:00:00Z',high:0,critical:0,scope:'runtime-and-application-peers-and-bundled'}})),external:plan.external};
 const context={now,head:sha,rootPackage:{private:true,workspaces:Object.values(WORKSPACES)},gitTree:()=>tree,isAncestor:()=>true,commitTime:()=>Date.parse('2026-12-12T10:30:00Z'),packageManifest:p=>({name:packages.find(x=>x.workspace===p).name,version:'1.0.0',private:false})};
 return {plan,attestation,context};
}
test('ten real workspaces, Core first / CLI last; root private, Bank external',()=>{
 const f=fixture(),v=validatePlan(f.plan,f.attestation,f.context);assert.equal(v.packages.length,10);assert.equal(v.packages[0].name,'@mantajs/core');assert.equal(v.packages.at(-1).name,'create-manta-app');assert.ok(v.external.some(p=>p.name==='@mantajs/bank-transfer'));
});
test('reject stale audit, private proof, missing docs, moved source, workspace substitution',()=>{
 for(const mutate of [f=>f.attestation.packages[0].audit.expiresAt='2026-12-12T11:59:59Z',f=>f.attestation.sanitized=false,f=>f.plan.documentation.coverageSha256='',f=>f.context.gitTree=()=> 'd'.repeat(40),f=>f.plan.packages[0].workspace='packages/not-real',f=>f.context.rootPackage.private=false,f=>f.plan.packages.pop(),f=>f.attestation.packages[0].checks.distribution='blocked',f=>f.plan.documentation.preparedAt='2026-12-12T11:30:00Z',f=>f.attestation.packages[0].audit.high=1,f=>f.attestation.packages[0].audit.critical=1,f=>f.plan.packages[1].assetId=f.plan.packages[0].assetId,f=>f.context.isAncestor=()=>false]){
  const f=fixture();mutate(f);assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
 }
});
test('public attestation is allowlisted; no private paths, tokens, arbitrary fields',()=>{
 const f=fixture();f.attestation.privatePath='/home/person/secret';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
});
test('authentic native TAR inspection compares bytes/SRI/name/version and refuses altered bytes',async()=>{
 const d=await mkdtemp(join(tmpdir(),'suite-tar-'));try{
  await mkdir(join(d,'package'));await writeFile(join(d,'package/package.json'),JSON.stringify({name:'@mantajs/core',version:'1.0.0',repository:{url:'git+https://github.com/manta-js/mantajs.git',directory:'packages/core'}}));await writeFile(join(d,'package/index.js'),'export const publicValue=1;');
  execFileSync('tar',['-czf',join(d,'archive.tgz'),'-C',d,'package']);const b=await readFile(join(d,'archive.tgz'));const p={name:'@mantajs/core',version:'1.0.0',bytes:b.length,sha256:hash(b),integrity:'sha512-'+createHash('sha512').update(b).digest('base64')};
  assert.equal(verifyArchive(join(d,'archive.tgz'),p).name,p.name);assert.throws(()=>verifyArchive(join(d,'archive.tgz'),{...p,sha256:digest}));assert.throws(()=>verifyArchive(join(d,'archive.tgz'),{...p,name:'wrong'}));
 }finally{await rm(d,{recursive:true,force:true});}
});
test('registry redirects/DNS never mean absent; GitHub credentials not forwarded',async()=>{
 const response=(status,body,headers={})=>new Response(body,{status,headers});
 await assert.rejects(boundedRequest('https://registry.npmjs.org/a',{},()=>response(302,'',{location:'https://evil.example/'})),/redirect/i);
 await assert.rejects(boundedRequest('https://registry.npmjs.org/a',{},()=>{throw Object.assign(new Error('DNS unavailable'),{code:'ENOTFOUND'});}),/DNS/);
 const calls=[];const b=await boundedRequest('https://api.github.com/repos/manta-js/mantajs/releases/assets/1',{token:'fixture-github',maxBytes:10},(url,o)=>{calls.push([url,o]);return calls.length===1?response(302,'',{location:'https://release-assets.githubusercontent.com/asset?signature=opaque'}):response(200,'exact');});
 assert.equal(b.body.toString(),'exact');assert.match(calls[0][1].headers.Authorization,/fixture/);assert.equal(calls[1][1].headers.Authorization,undefined);assert.equal(calls[1][1].redirect,'manual');
 await assert.rejects(boundedRequest('https://api.github.com/repos/manta-js/mantajs/releases/assets/1',{token:'fixture'},()=>response(302,'',{location:'https://example.com/'})),/redirect|host/i);
 await assert.rejects(boundedRequest('https://registry.npmjs.org/a',{maxBytes:2},()=>response(200,'large')),/limit|bound/i);
});
function scenario(){const f=fixture(),record=f.plan.packages[0],events=[],state={intent:null,confirmed:null},visible=[];return {record,events,state,visible,deps:{lookup:async()=>visible.shift()??null,readback:async()=>events.push('readback'),getState:async()=>state,persistIntent:async()=>{events.push('intent');state.intent={};},persistConfirmed:async()=>{events.push('confirmed');state.confirmed={};},publish:async()=>events.push('publish'),sleep:async()=>{},polls:3}};}
test('intent is durably persisted before publish; delayed202 resolves without second publish',async()=>{
 const s=scenario();s.visible.push(null,null,{dist:{integrity:s.record.integrity}});assert.equal((await reconcilePackage(s.record,s.deps)).status,'confirmed');assert.deepEqual(s.events,['intent','publish','readback','confirmed']);
});
test('existing exact version skips publish and verifies bytes/tag; mismatch stops',async()=>{
 const s=scenario();s.visible.push({dist:{integrity:s.record.integrity}});assert.equal((await reconcilePackage(s.record,s.deps)).status,'already-public');assert.deepEqual(s.events,['readback','confirmed']);
 const b=scenario();b.visible.push({dist:{integrity:'sha512-wrong'}});await assert.rejects(reconcilePackage(b.record,b.deps));assert.deepEqual(b.events,[]);
});
test('uncertain/accepted pending and previous intent never republish, even after crash',async()=>{
 const s=scenario();await assert.rejects(reconcilePackage(s.record,s.deps),/pending/i);assert.equal(s.events.filter(e=>e==='publish').length,1);s.events.length=0;await assert.rejects(reconcilePackage(s.record,s.deps),/pending|uncertain/i);assert.ok(!s.events.includes('publish'));
});
test('intent-write failure, DNS error and native publish failure cannot be retried blindly',async()=>{
 const s=scenario();s.deps.persistIntent=async()=>{throw Error('state conflict');};await assert.rejects(reconcilePackage(s.record,s.deps));assert.ok(!s.events.includes('publish'));
 const d=scenario();d.deps.lookup=async()=>{throw Error('DNS');};await assert.rejects(reconcilePackage(d.record,d.deps));assert.deepEqual(d.events,[]);
 const p=scenario();p.deps.publish=async()=>{p.events.push('publish');throw Error('403 or network failure');};await assert.rejects(reconcilePackage(p.record,p.deps),/pending/i);assert.ok(p.state.intent);assert.equal(p.events.filter(e=>e==='publish').length,1);
});

test('CLI vendor closure binds nine exact TARs, refusing substituted or duplicate bytes',async()=>{
 const d=await mkdtemp(join(tmpdir(),'suite-vendor-'));try{
  await mkdir(join(d,'package/vendor'),{recursive:true});const records=[];
  for(let i=0;i<LAUNCH_VENDOR_NAMES.length;i++){const body=Buffer.from('simulated opaque qualified TAR '+i);await writeFile(join(d,`package/vendor/module-${i}.tgz`),body);records.push({name:LAUNCH_VENDOR_NAMES[i],sha256:hash(body),integrity:'sha512-'+createHash('sha512').update(body).digest('base64')});}
  execFileSync('tar',['-czf',join(d,'cli.tgz'),'-C',d,'package']);assert.equal(verifyVendorSet(join(d,'cli.tgz'),records).archives,9);
  await writeFile(join(d,'package/vendor/module-0.tgz'),'unqualified');execFileSync('tar',['-czf',join(d,'bad.tgz'),'-C',d,'package']);assert.throws(()=>verifyVendorSet(join(d,'bad.tgz'),records));
 }finally{await rm(d,{recursive:true,force:true});}
});
test('absent/disabled plan is a successful no-op without network or npm',async()=>{
 const {prepare}=await import('../prepare-suite.mjs');assert.equal((await prepare('/never-existing-release-plan.json','/not-created')).disabled,true);
});

test('append-only intention survives new-plan replay and concurrent intent writers',async()=>{
 const s=scenario(),assets=[],contents=new Map();let writes=0;
 const transport={githubFn:async()=>[{id:123,assets}],request:async(url,o)=>{
  if(o.method==='POST'){writes++;const name=new URL(url).searchParams.get('name');assert(!assets.some(a=>a.name===name));const id=100+assets.length;assets.push({id,name});contents.set(id,o.body);return {status:201,body:Buffer.from('{}')};}
  return {status:200,body:contents.get(Number(url.split('/').at(-1)))};
 }};
 const first=stateStore(123,'a'.repeat(64),s.record,transport);await first.persistIntent();assert((await first.getState()).intent);await assert.rejects(first.persistIntent(),/intention already exists/i);assert.equal(writes,1);
 const next=stateStore(999,'b'.repeat(64),s.record,transport);assert((await next.getState()).intent);await assert.rejects(next.persistIntent());assert.equal(writes,1);
});

test('native npm semver prevents tag downgrade/equal visibility and incompatible suite ranges',()=>{
 assertTagAdvance('1.2.0','1.1.9');assertTagAdvance('2.0.0-rc.2','2.0.0-rc.1');assertTagAdvance('1.0.0',undefined);
 for(const [a,b]of [['1.1.0','1.2.0'],['1.1.0','1.1.0'],['2.0.0-rc.1','2.0.0'],['invalid','1.0.0']])assert.throws(()=>assertTagAdvance(a,b));
 assert.equal(npmSemver().satisfies('1.1.0','^1.0.0'),true);assert.equal(npmSemver().satisfies('1.1.0','>=2.0.0'),false);
});
test('advanced dist-tag refuses before durable intention/native npm',async()=>{
 const s=scenario();s.deps.beforeIntent=async()=>assertTagAdvance('1.1.0','1.2.0');await assert.rejects(reconcilePackage(s.record,s.deps));assert.deepEqual(s.events,[]);
});

test('archived dependency and peer ranges are independently checked against selected versions',()=>{
 const core={name:'@mantajs/core',version:'1.1.0'},q={name:'@mantajs/quotation',version:'1.0.0',dependencies:{'@mantajs/core':'^1.0.0'},peerDependencies:{'@mantajs/core':'>=1.1.0'}};
 assert.equal(verifySuiteRelationships([core,q],[]).edges,2);assert.throws(()=>verifySuiteRelationships([core,{...q,dependencies:{'@mantajs/core':'>=2.0.0'}}],[]));assert.throws(()=>verifySuiteRelationships([core,{...q,peerDependencies:{'@mantajs/core':'>=2.0.0'}}],[]));
});
test('archive package manifest must be a regular file, not a symlink',async()=>{
 const d=await mkdtemp(join(tmpdir(),'suite-link-'));try{await mkdir(join(d,'package'));await writeFile(join(d,'package/manifest.json'),JSON.stringify({name:'@mantajs/core',version:'1.0.0',repository:{url:'git+https://github.com/manta-js/mantajs.git',directory:'packages/core'}}));await symlink('manifest.json',join(d,'package/package.json'));execFileSync('tar',['-czf',join(d,'link.tgz'),'-C',d,'package']);const b=await readFile(join(d,'link.tgz'));assert.throws(()=>verifyArchive(join(d,'link.tgz'),{name:'@mantajs/core',version:'1.0.0',bytes:b.length,sha256:hash(b),integrity:'sha512-'+createHash('sha512').update(b).digest('base64')}),/regular|director/);}finally{await rm(d,{recursive:true,force:true});}
});

test('default readback tolerates twenty minutes of polling then stays pending without republishing',async()=>{
 const s=scenario();delete s.deps.polls;let reads=0,waited=0;s.deps.lookup=async()=>{reads++;return null;};s.deps.sleep=async ms=>{waited+=ms;};
 await assert.rejects(reconcilePackage(s.record,s.deps),/pending\/uncertain/);assert.equal(reads,1+READBACK_POLLS);assert.equal(waited,20*60*1000);assert.equal(s.events.filter(e=>e==='publish').length,1);assert.ok(s.state.intent);
});

test('native OIDC/static-auth preconditions fail before any durable intention or polling',async()=>{
 const s=scenario();s.deps.beforeIntent=async()=>validatePublisherEnvironment({},'11.21.3');await assert.rejects(reconcilePackage(s.record,s.deps),/OIDC/);assert.deepEqual(s.events,[]);assert.equal(s.state.intent,null);
 const valid={ACTIONS_ID_TOKEN_REQUEST_URL:'https://fixture.invalid/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-only',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted'};validatePublisherEnvironment(valid,'11.21.3');assert.throws(()=>validatePublisherEnvironment({...valid,NPM_TOKEN:'fixture-only'},'11.21.3'),/Static/);assert.throws(()=>validatePublisherEnvironment(valid,'old'),/toolchain/);
});

test('TAR provenance repository metadata must match its known publisher',async()=>{
 const d=await mkdtemp(join(tmpdir(),'suite-repository-'));try{await mkdir(join(d,'package'));for(const repository of [undefined,{url:'https://github.com/manta-js/foreign.git'},'https://github.com/manta-js/mantajs.git']){await writeFile(join(d,'package/package.json'),JSON.stringify({name:'@mantajs/core',version:'1.0.0',repository}));execFileSync('tar',['-czf',join(d,'candidate.tgz'),'-C',d,'package']);const b=await readFile(join(d,'candidate.tgz')),record={name:'@mantajs/core',version:'1.0.0',bytes:b.length,sha256:hash(b),integrity:'sha512-'+createHash('sha512').update(b).digest('base64')};if(typeof repository==='string')assert.equal(verifyArchive(join(d,'candidate.tgz'),record).name,record.name);else assert.throws(()=>verifyArchive(join(d,'candidate.tgz'),record),/repository/);}}finally{await rm(d,{recursive:true,force:true});}
});

const REQUIRED_V2_NAMES=['@mantajs/core','@mantajs/dashboard','@mantajs/quotation','@mantajs/sales-proposals','@mantajs/purchase-rules','@mantajs/company-credit','@mantajs/lists','@mantajs/approvals','@mantajs/sales-representative','create-manta-app'];
const REQUIRED_V2_VENDOR_NAMES=[...REQUIRED_V2_NAMES.filter(name=>name!=='create-manta-app'),'@mantajs/bank-transfer','@mantajs/documents'];
const LAUNCH_VENDOR_NAMES=REQUIRED_V2_VENDOR_NAMES.filter(name=>!['@mantajs/approvals','@mantajs/purchase-rules'].includes(name));
test('Sales Proposal and Approvals workspaces are the exact private distribution and preserve the historical catalogue',async()=>{
 const root=JSON.parse(await readFile(new URL('../../package.json',import.meta.url)));assert.equal(root.private,true);
 const manifests=await Promise.all(root.workspaces.map(async workspace=>JSON.parse(await readFile(new URL(`../../${workspace}/package.json`,import.meta.url)))));
 const selected=['@mantajs/approvals','@mantajs/core','@mantajs/dashboard','@mantajs/sales-proposals','create-manta-app'];
 assert.deepEqual([...releasePolicy.releaseSelection('sales-desk-approvals').packages].sort(),selected);
 assert.deepEqual(manifests.map(p=>p.name).sort(),selected);
 assert(manifests.every(p=>p.version===(p.name==='create-manta-app'&&root.version==='1.1.0-beta.9'?'1.1.0-beta.9.1':root.version)));assert(manifests.every(p=>p.private!==true));
 assert.deepEqual(Object.keys(WORKSPACES),REQUIRED_V2_NAMES);assert.deepEqual(selected.map(name=>WORKSPACES[name]).sort(),[...root.workspaces].sort());assert(!Object.hasOwn(WORKSPACES,'@mantajs/bank-transfer'));
});
test('each V2 addon is required independently in the plan and archive attestation',()=>{
 for(const name of ['@mantajs/lists','@mantajs/approvals','@mantajs/sales-representative']){
  const f=fixture();assert(f.plan.packages.some(p=>p.name===name),'Missing required fixture addon '+name);
  f.plan.packages=f.plan.packages.filter(p=>p.name!==name);assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
  const a=fixture();a.attestation.packages=a.attestation.packages.filter(p=>p.name!==name);assert.throws(()=>validatePlan(a.plan,a.attestation,a.context));
 }
 const duplicate=fixture();duplicate.plan.packages.at(-2).name='@mantajs/core';assert.throws(()=>validatePlan(duplicate.plan,duplicate.attestation,duplicate.context));
 const extra=fixture();extra.plan.packages.at(-2).name='@mantajs/unapproved-addon';assert.throws(()=>validatePlan(extra.plan,extra.attestation,extra.context));
});
test('nine launch vendors retain exact names while the suite catalogue retains twelve packages',async()=>{
 const d=await mkdtemp(join(tmpdir(),'suite-v2-vendor-'));try{
  await mkdir(join(d,'package/vendor'),{recursive:true});const records=[];
  for(const name of LAUNCH_VENDOR_NAMES){const body=Buffer.from('labelled opaque qualified fixture TAR for '+name);await writeFile(join(d,'package/vendor',name.replace('@','').replace('/','-')+'.tgz'),body);records.push({name,sha256:hash(body),integrity:'sha512-'+createHash('sha512').update(body).digest('base64')});}
  const archive=join(d,'cli.tgz');execFileSync('tar',['-czf',archive,'-C',d,'package']);
  assert.deepEqual(verifyVendorSet(archive,records).exactPackageNames,[...LAUNCH_VENDOR_NAMES].sort());
  for(const name of LAUNCH_VENDOR_NAMES){
   assert.throws(()=>verifyVendorSet(archive,records.filter(p=>p.name!==name)));
   const substituted=records.map(p=>p.name===name?{...p,name:'@mantajs/unapproved-addon'}:p);assert.throws(()=>verifyVendorSet(archive,substituted));
  }
  assert.equal(Object.keys(WORKSPACES).length+Object.keys(releasePolicy.EXTERNAL_REPOSITORIES).length,12);
  assert.deepEqual(releasePolicy.VENDOR_NAMES,[...REQUIRED_V2_VENDOR_NAMES]);
  const wrongSri=records.map((p,i)=>i===0?{...p,integrity:'sha512-'+Buffer.alloc(64).toString('base64')}:p);
  assert.throws(()=>verifyVendorSet(archive,wrongSri));
  for(const name of ['@mantajs/approvals','@mantajs/purchase-rules']){
   const body=Buffer.from('qualified but omitted '+name),file=join(d,'package/vendor/omitted.tgz');
   const extra={name,sha256:hash(body),integrity:'sha512-'+createHash('sha512').update(body).digest('base64')};
   assert.throws(()=>verifyVendorSet(archive,[...records,extra]));
   await writeFile(file,body);execFileSync('tar',['-czf',archive,'-C',d,'package']);
   assert.throws(()=>verifyVendorSet(archive,records));
   await rm(file);execFileSync('tar',['-czf',archive,'-C',d,'package']);
  }
  const duplicateBody=await readFile(join(d,'package/vendor/mantajs-core.tgz'));await writeFile(join(d,'package/vendor/mantajs-lists.tgz'),duplicateBody);execFileSync('tar',['-czf',archive,'-C',d,'package']);assert.throws(()=>verifyVendorSet(archive,records));
 }finally{await rm(d,{recursive:true,force:true});}
});
test('shipped plans remain disabled and example claims stay unqualified for the complete V2 set',async()=>{
 const plan=JSON.parse(await readFile(new URL('../plan.json',import.meta.url)));assert.equal(plan.schemaVersion,1);assert.equal(typeof plan.enabled,'boolean');if(!plan.enabled)assert.deepEqual(plan,{schemaVersion:1,enabled:false});else{assert.equal(plan.repository,'manta-js/mantajs');const selection=releasePolicy.releaseSelection(plan.composition);assert.deepEqual(plan.packages.map(row=>row.name),selection.packages);assert.deepEqual(plan.external.map(row=>row.name).sort(),[...selection.external].sort());}
 const example=JSON.parse(await readFile(new URL('../plan.example.json',import.meta.url))),attestation=JSON.parse(await readFile(new URL('../qualification.example.json',import.meta.url)));
 assert.equal(example.enabled,false);assert.equal(attestation.status,'template-not-qualified');assert.deepEqual(example.packages.map(p=>p.name),REQUIRED_V2_NAMES);assert.deepEqual(attestation.packages.map(p=>p.name),REQUIRED_V2_NAMES);
 for(const row of attestation.packages)assert(Object.values(row.checks).every(value=>value==='pending'));
 const {prepare}=await import('../prepare-suite.mjs');if(!plan.enabled)assert.equal((await prepare(new URL('../plan.json',import.meta.url),'unused-local-output')).disabled,true); // Activated plans are fully validated by the following real prepare job, never fetched by synthetic contracts.
});

test('deferred V2 addons stay outside main and their historical peers cannot join the new distribution',async()=>{
 const core=JSON.parse(await readFile(new URL('../../packages/core/package.json',import.meta.url)));
 for(const workspace of ['lists','approvals','sales-representative','quotation','sales-proposals','company-credit','purchase-rules']){
  const file=new URL(`../../packages/${workspace}/package.json`,import.meta.url);
  if(['sales-proposals','approvals'].includes(workspace)){
   const active=JSON.parse(await readFile(file));
   assert.equal(active.name,'@mantajs/'+workspace);
   assert.equal(active.version,core.version);
   assert.equal(active.peerDependencies['@mantajs/core'],core.version);
   assert(verifySuiteRelationships([core,active],[]).edges>=1);
  }else await assert.rejects(readFile(file),{code:'ENOENT'});
  const addon={name:`@mantajs/${workspace}`,version:'1.1.0-alpha.2',peerDependencies:{'@mantajs/core':'1.1.0-alpha.2'}};
  const historic={...core,version:addon.version};
  assert(verifySuiteRelationships([historic,addon],[]).edges>=1);
  assert.throws(()=>verifySuiteRelationships([addon,historic],[]));
  assert.throws(()=>verifySuiteRelationships([core,addon],[]));
  assert.throws(()=>verifySuiteRelationships([{...core,version:'1.1.0'},addon],[]));
  assert.throws(()=>verifySuiteRelationships([addon,core],[]));
 }
});


test('alpha publishes only to alpha and an absent alpha tag permits its first advance',()=>{
 assert.equal(releaseTag('1.1.0-alpha.1'),'alpha');assert.equal(releaseTag('1.1.0-beta.1'),'beta');assert.equal(releaseTag('2.0.0-rc.1'),'next');assert.equal(releaseTag('1.1.0'),'latest');
 assert.doesNotThrow(()=>assertTagAdvance('1.1.0-alpha.1',undefined));
 assert.throws(()=>assertTagAdvance('1.1.0-alpha.1','1.1.0-alpha.2'));
 const f=fixture();
 for(const row of f.plan.packages){row.version='1.1.0-alpha.1';row.tag='alpha';}
 for(const row of f.attestation.packages)row.version='1.1.0-alpha.1';
 f.attestation.qualification.profile='alpha-artifact-pipeline-v1';f.attestation.qualification.checks=Object.fromEntries(['coldInstall','coldMigration','contracts','secrets','licenses','dependencyAudit','artifactPack','nativePublisherDryRun'].map(name=>[name,'passed']));
 for(const row of f.plan.external)row.version='1.1.0-alpha.1';
 f.context.packageManifest=workspace=>({name:f.plan.packages.find(row=>row.workspace===workspace).name,version:'1.1.0-alpha.1',private:false});
 assert.equal(validatePlan(f.plan,f.attestation,f.context).packages.at(-1).tag,'alpha');
 for(const forbidden of ['latest','next','beta']){f.plan.packages.at(-1).tag=forbidden;assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));}
});

test('mixed suite versions including external Bank cannot form a coordinated publication plan',()=>{
 const f=fixture();f.plan.external[0].version='1.1.0-alpha.1';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context),/coordinated version/);
});

test('alpha dependency and peer pins reject caret ranges and the incompatible old stable Core',()=>{
 const core={name:'@mantajs/core',version:'1.1.0-alpha.1'},addon={name:'@mantajs/quotation',version:'1.1.0-alpha.1',dependencies:{'@mantajs/core':'1.1.0-alpha.1'},peerDependencies:{'@mantajs/core':'1.1.0-alpha.1'}};
 assert.equal(verifySuiteRelationships([core,addon],[]).edges,2);
 for(const kind of ['dependencies','peerDependencies'])assert.throws(()=>verifySuiteRelationships([core,{...addon,[kind]:{'@mantajs/core':'^1.1.0-alpha.1'}}],[]),/pinned exactly/);
 assert.throws(()=>verifySuiteRelationships([{...core,version:'1.1.0'},addon],[]),/violates archived requirement/);
});

 test('both external repositories are mandatory, closed and never substituted as workspaces',()=>{
 for(const name of ['@mantajs/bank-transfer','@mantajs/documents']){
  const f=fixture();f.plan.external=f.plan.external.filter(row=>row.name!==name);f.attestation.external=f.plan.external;assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
  const wrong=fixture();wrong.plan.external.find(row=>row.name===name).sourceRepository='manta-js/mantajs';assert.throws(()=>validatePlan(wrong.plan,wrong.attestation,wrong.context));
  assert(!Object.hasOwn(WORKSPACES,name));
 }
 const duplicate=fixture();duplicate.plan.external[1]={...duplicate.plan.external[0]};assert.throws(()=>validatePlan(duplicate.plan,duplicate.attestation,duplicate.context));
 });

test('native publisher isolates HOME/cache/temp/config and retains only exact OIDC provenance context',async()=>{
 const module=await import('../publish-suite.mjs');assert.equal(typeof module.nativePublisherEnvironment,'function');
 const inherited={PATH:'/controlled/bin:/usr/bin',HOME:'/inherited-home',TMPDIR:'/inherited-tmp',NPM_CONFIG_CACHE:'/inherited-cache',NPM_CONFIG_USERCONFIG:'/inherited.npmrc',NODE_OPTIONS:'inherited-node-option',NODE_AUTH_TOKEN:'fixture-static',GH_TOKEN:'fixture-github',SIGSTORE_ID_TOKEN:'fixture-static',HTTPS_PROXY:'fixture-proxy',GITHUB_ACTIONS:'true',ACTIONS_ID_TOKEN_REQUEST_URL:'https://fixture.invalid/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-oidc',GITHUB_REPOSITORY:'manta-js/mantajs',GITHUB_WORKFLOW_REF:'manta-js/mantajs/.github/workflows/suite-release.yml@refs/heads/main',GITHUB_SERVER_URL:'https://github.com',GITHUB_REPOSITORY_ID:'42',GITHUB_REPOSITORY_OWNER_ID:'43',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_SHA:sha,GITHUB_REF:'refs/heads/main',GITHUB_RUN_ID:'44',GITHUB_RUN_ATTEMPT:'1',RUNNER_ENVIRONMENT:'github-hosted'};
 const environment=module.nativePublisherEnvironment(inherited,'/owned-sterile');
 for(const name of ['NODE_OPTIONS','NODE_AUTH_TOKEN','GH_TOKEN','SIGSTORE_ID_TOKEN','HTTPS_PROXY'])assert.equal(environment[name],undefined,name);
 for(const name of ['HOME','TMPDIR','TMP','TEMP','NPM_CONFIG_CACHE','NPM_CONFIG_USERCONFIG','NPM_CONFIG_GLOBALCONFIG'])assert(environment[name].startsWith('/owned-sterile/'),name);
 for(const name of ['ACTIONS_ID_TOKEN_REQUEST_URL','ACTIONS_ID_TOKEN_REQUEST_TOKEN','GITHUB_REPOSITORY','GITHUB_WORKFLOW_REF','GITHUB_SHA','GITHUB_RUN_ID'])assert.equal(environment[name],inherited[name]);
 assert.equal(environment.NPM_CONFIG_REGISTRY,'https://registry.npmjs.org');assert.equal(environment.NPM_CONFIG_IGNORE_SCRIPTS,'true');assert.equal(environment.PATH,inherited.PATH);
});
test('native invocation uses an empty owned cwd/cache/home/temp and removes them after completion',async()=>{
 const module=await import('../publish-suite.mjs');assert.equal(typeof module.nativePublisherEnvironment,'function');const {existsSync,readdirSync,readFileSync}=await import('node:fs');const d=await mkdtemp(join(tmpdir(),'suite-native-layout-'));let actualRoot;
 try{await mkdir(join(d,'package'));await writeFile(join(d,'package/package.json'),JSON.stringify({name:'@mantajs/core',version:'1.1.0-alpha.1',repository:'https://github.com/manta-js/mantajs.git'}));const path=join(d,'owned.tgz');execFileSync('tar',['-czf',path,'-C',d,'package']);const bytes=await readFile(path);const record={name:'@mantajs/core',version:'1.1.0-alpha.1',tag:'alpha',path,bytes:bytes.length,sha256:hash(bytes),integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')};
 module.nativePublisher(record,{environment:{PATH:'/controlled/bin:/usr/bin',HOME:'/untrusted-home',NPM_CONFIG_CACHE:'/untrusted-cache'},execute:(command,args,options)=>{assert.equal(command,'npm');actualRoot=join(options.cwd,'..');assert.deepEqual(readdirSync(options.cwd),[]);for(const field of ['HOME','TMPDIR','NPM_CONFIG_CACHE']){assert(existsSync(options.env[field]));assert.deepEqual(readdirSync(options.env[field]),[]);}assert.equal(readFileSync(options.env.NPM_CONFIG_USERCONFIG,'utf8'),'');assert.equal(readFileSync(options.env.NPM_CONFIG_GLOBALCONFIG,'utf8'),'');assert(args.includes('--cache='+options.env.NPM_CONFIG_CACHE));assert(args.includes('--ignore-scripts'));assert(args.includes('--provenance'));assert.equal(args[args.indexOf('--tag')+1],'alpha');return '';}});assert(actualRoot);assert.equal(existsSync(actualRoot),false);
 }finally{await rm(d,{recursive:true,force:true});}
});

test('explicit pre-cold Alpha profile keeps pipeline/audit status pending and never qualifies Beta',()=>{
 const f=fixture();for(const row of f.plan.packages){row.version='1.1.0-alpha.1';row.tag='alpha';}for(const row of f.plan.external)row.version='1.1.0-alpha.1';
 f.attestation.status='candidate-publication-pipeline-pending';f.attestation.qualification={...f.attestation.qualification,profile:'alpha-candidate-before-cold-v1',checks:{artifactPack:'passed',contracts:'passed',secrets:'passed',licenses:'passed',nativePublisherDryRun:'passed'},deferred:{coldInstall:'pending-after-publication',coldMigration:'pending-after-publication',dependencyAudit:'pending-after-publication',functionalAcceptance:'pending-after-publication'}};
 for(const row of f.attestation.packages){row.version='1.1.0-alpha.1';row.checks={build:'passed',archiveContent:'passed',licenses:'passed',privacy:'passed'};row.audit={status:'deferred-after-publication',scope:'runtime-and-application-peers-and-bundled'};}
 f.context.packageManifest=workspace=>({name:f.plan.packages.find(row=>row.workspace===workspace).name,version:'1.1.0-alpha.1'});assert.equal(validatePlan(f.plan,f.attestation,f.context).packages.length,10);f.attestation.qualification.checks.secrets='pending';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));f.attestation.qualification.checks.secrets='passed';f.attestation.status='qualified';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
});
test('temporary native bootstrap is closed to exactly four genuine package names',async()=>{const {FIRST_NAMES}=await import('../bootstrap-alpha1.mjs');assert.deepEqual(FIRST_NAMES,['@mantajs/lists','@mantajs/approvals','@mantajs/sales-representative','create-manta-app']);});


function cliBetaFixture(version){
 const f=fixture();
 for(const row of f.plan.packages){row.version=version;row.tag=row.name==='create-manta-app'&&/^1\.1\.0-beta\.[1-9]\d*$/.test(version)?'latest':releaseTag(version);}
 for(const row of f.attestation.packages)row.version=version;
 for(const row of f.plan.external)row.version=version;
 f.context.packageManifest=workspace=>({name:Object.entries(WORKSPACES).find(([,path])=>path===workspace)[0],version,private:false});
 if(releaseTag(version)==='alpha')Object.assign(f.attestation.qualification,{profile:'alpha-artifact-pipeline-v1',checks:Object.fromEntries(releasePolicy.ALPHA_PIPELINE_CHECKS.map(name=>[name,'passed']))});
 return f;
}
test('coordinated Beta CLI is the bare npx default while nine plugin workspace tags stay beta',()=>{
 for(const version of ['1.1.0-beta.1','1.1.0-beta.2','1.1.0-beta.12']){
  const f=cliBetaFixture(version),plan=validatePlan(f.plan,f.attestation,f.context);
  assert.equal(plan.packages.find(row=>row.name==='create-manta-app').tag,'latest');
  assert(plan.packages.filter(row=>row.name!=='create-manta-app').every(row=>row.tag==='beta'));
  assert.equal(new Set([...plan.packages,...plan.external].map(row=>row.version)).size,1);
  assert.equal(releaseTag(version),'beta','Qualification keeps the strict Beta channel');
 }
});
test('CLI default publication exception is limited to positive coordinated 1.1.0 Beta numbers',()=>{
 assert.equal(typeof releasePolicy.publicationTag,'function');
 for(const version of ['1.1.0-beta.1','1.1.0-beta.2','1.1.0-beta.12']){
  assert.equal(releasePolicy.publicationTag('create-manta-app',version),'latest');
  for(const name of [...Object.keys(WORKSPACES).filter(name=>name!=='create-manta-app'),'@mantajs/bank-transfer','@mantajs/documents'])assert.equal(releasePolicy.publicationTag(name,version),'beta');
 }
 for(const version of ['1.1.0-alpha.1','1.1.0-alpha.2','1.1.0-alpha.4','1.1.0-beta.0','1.2.0-beta.1','2.0.0-beta.1','1.1.0-rc.1','1.1.0'])assert.equal(releasePolicy.publicationTag('create-manta-app',version),releaseTag(version));
 for(const version of ['1.1.0-beta.01','1.1.0-beta.1+build.1'])assert.throws(()=>releasePolicy.publicationTag('create-manta-app',version));
});
test('Beta plan rejects plugin latest, CLI beta, and Alpha candidate qualification exceptions',()=>{
 for(const name of Object.keys(WORKSPACES).filter(name=>name!=='create-manta-app')){
  const f=cliBetaFixture('1.1.0-beta.1');f.plan.packages.find(row=>row.name===name).tag='latest';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
 }
 const wrongCli=cliBetaFixture('1.1.0-beta.1');wrongCli.plan.packages.find(row=>row.name==='create-manta-app').tag='beta';assert.throws(()=>validatePlan(wrongCli.plan,wrongCli.attestation,wrongCli.context));
 const alphaProof=cliBetaFixture('1.1.0-beta.1');alphaProof.attestation.status='candidate-publication-pipeline-pending';Object.assign(alphaProof.attestation.qualification,{profile:'alpha-candidate-before-cold-v1',checks:{artifactPack:'passed',contracts:'passed',secrets:'passed',licenses:'passed',nativePublisherDryRun:'passed'},deferred:{coldInstall:'pending-after-publication',coldMigration:'pending-after-publication',dependencyAudit:'pending-after-publication',functionalAcceptance:'pending-after-publication'}});assert.throws(()=>validatePlan(alphaProof.plan,alphaProof.attestation,alphaProof.context),/Alpha only/);
});
test('Alpha remains on alpha for every workspace including CLI and cannot move latest',()=>{
 for(const version of ['1.1.0-alpha.1','1.1.0-alpha.2','1.1.0-alpha.4']){
  const f=cliBetaFixture(version);assert(validatePlan(f.plan,f.attestation,f.context).packages.every(row=>row.tag==='alpha'));
  f.plan.packages.find(row=>row.name==='create-manta-app').tag='latest';assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
 }
});


test('CLI Beta archive tag must match the validated latest plan tag exactly',async()=>{
 const d=await mkdtemp(join(tmpdir(),'owned-cli-beta-tar-'));
 try{
  await mkdir(join(d,'package'));const manifest={name:'create-manta-app',version:'1.1.0-beta.1',repository:{url:'git+https://github.com/manta-js/mantajs.git',directory:'packages/create-manta-app'},publishConfig:{access:'public',tag:'latest'}};
  const pack=async()=>{await writeFile(join(d,'package/package.json'),JSON.stringify(manifest));execFileSync('tar',['-czf',join(d,'archive.tgz'),'-C',d,'package']);const bytes=await readFile(join(d,'archive.tgz'));return {name:manifest.name,version:manifest.version,tag:'latest',bytes:bytes.length,sha256:hash(bytes),integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')};};
  const correct=await pack();assert.equal(verifyArchive(join(d,'archive.tgz'),correct).publishConfig.tag,'latest');
  manifest.publishConfig.tag='beta';const mismatch=await pack();assert.throws(()=>verifyArchive(join(d,'archive.tgz'),mismatch));
 }finally{await rm(d,{recursive:true,force:true});}
});

const coreNames=['@mantajs/core','@mantajs/dashboard','create-manta-app'];
function coreFixture(version='1.1.0-alpha.4'){
 const f=cliBetaFixture(version);
 f.context.rootPackage.workspaces=coreNames.map(name=>WORKSPACES[name]);
 for(const document of [f.plan,f.attestation]){
  document.composition='core';
  document.packages=document.packages.filter(row=>coreNames.includes(row.name)).reverse();
  document.external=[];
 }
 return f;
}
test('Core selection is explicit in both documents and rejects drift',()=>{
 const {plan,attestation,context}=coreFixture();
 const selected=validatePlan(plan,attestation,context);
 assert.deepEqual(selected.packages.map(row=>row.name),coreNames);
 assert.deepEqual(selected.external,[]);
 assert.deepEqual(selected.packages.map(row=>row.tag),['alpha','alpha','alpha']);
 const beta=coreFixture('1.1.0-beta.1');
 assert.deepEqual(validatePlan(beta.plan,beta.attestation,beta.context).packages.map(row=>row.tag),['beta','beta','latest']);
 for(const mutate of [
  f=>delete f.plan.composition,f=>delete f.attestation.composition,
  f=>f.context.rootPackage.workspaces=Object.values(WORKSPACES),
  f=>f.context.rootPackage.workspaces.pop(),
  f=>f.plan.composition=f.attestation.composition='unknown',
  f=>f.plan.packages.pop(),f=>f.attestation.packages.pop(),
  f=>f.plan.packages.push(fixture().plan.packages[2]),
  f=>f.plan.external=f.attestation.external=fixture().plan.external,
  f=>f.attestation.packages[0].integrity='sha512-'+Buffer.alloc(64,2).toString('base64'),
  f=>f.plan.packages[1].version='1.0.1',
  f=>f.plan.packages[0].assetId=f.plan.qualification.assetId,
  f=>f.attestation.packages[0].audit.high=1
 ]){
  const f=coreFixture();mutate(f);
  assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
 }
});
test('Core CLI binds the exact two qualified TARs and rejects extras and renamed files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'suite-core-'));
 try{
  const vendor=join(root,'package/vendor'),cli=join(root,'cli.tgz');
  await mkdir(vendor,{recursive:true});
  const bodies=[Buffer.from('qualified-core'),Buffer.from('qualified-dashboard')];
  const records=coreNames.slice(0,2).map((name,i)=>({name,version:'1.1.0-alpha.4',sha256:hash(bodies[i]),integrity:'sha512-'+createHash('sha512').update(bodies[i]).digest('base64')}));
  const pack=()=>execFileSync('tar',['-czf',cli,'-C',root,'package']);
  const names=records.map(row=>join(vendor,row.name.slice(1).replace('/','-')+'-'+row.version+'.tgz'));
  for(const [i,path] of names.entries())await writeFile(path,bodies[i]);
  pack();
  const verify=(r=records,profile='core')=>verifyVendorSet(cli,r,undefined,profile);
  assert.deepEqual(verify().exactPackageNames,coreNames.slice(0,2));
  assert.throws(()=>verifyVendorSet(cli,records));
  assert.throws(()=>verify(records,'unknown'));
  assert.throws(()=>verify(records.slice(1)));
  assert.throws(()=>verify([{...records[0],integrity:records[1].integrity},records[1]]));
  await writeFile(names[0],bodies[1]);await writeFile(names[1],bodies[0]);pack();
  assert.throws(()=>verify());
  for(const [i,path] of names.entries())await writeFile(path,bodies[i]);
  await mkdir(join(vendor,'extra'));await writeFile(join(vendor,'extra','addon.tgz'),'unqualified');pack();
  assert.throws(()=>verify());
 }finally{await rm(root,{recursive:true,force:true});}
});
test('Core rejects optional dependencies on omitted Manta extensions',()=>{
 const packages=coreNames.map(name=>({name,version:'1.1.0-alpha.4'}));
 packages[0].optionalDependencies={'@mantajs/quotation':'1.1.0-alpha.4'};
 assert.throws(()=>verifySuiteRelationships(packages,[]),/Unqualified external Manta dependency/);
});

test('Core beta 2 requires a zero moderate count for each published archive',()=>{
 for (const name of coreNames) {
  const f=coreFixture('1.1.0-beta.2');
  for(const p of f.attestation.packages)p.audit.moderate=0;
  validatePlan(f.plan,f.attestation,f.context);
  const pkg=f.attestation.packages.find(p=>p.name===name);
  pkg.audit.moderate=1;
  assert.throws(()=>validatePlan(f.plan,f.attestation,f.context),/moderate/i);
  delete pkg.audit.moderate;
  assert.throws(()=>validatePlan(f.plan,f.attestation,f.context));
 }
});

const deskNames = ['@mantajs/core', '@mantajs/dashboard', '@mantajs/sales-proposals', 'create-manta-app'];
function deskFixture() {
 const f = cliBetaFixture('1.1.0-beta.5');
 f.context.rootPackage.workspaces = deskNames.map(name => WORKSPACES[name]);
 for (const document of [f.plan, f.attestation]) {
  document.composition = 'sales-desk';
  document.packages = document.packages.filter(row => deskNames.includes(row.name)).reverse();
  document.external = [];
 }
 for (const row of f.attestation.packages) row.audit.moderate = 0;
 return f;
}
test('Sales Desk requires an explicit, matching four-package plan with no external archives', () => {
 const validate = f => validatePlan(f.plan, f.attestation, f.context);
 const plan = validate(deskFixture());
 assert.deepEqual(plan.packages.map(row => row.name), deskNames);
 assert.deepEqual(plan.packages.map(row => row.tag), ['beta','beta','beta','latest']);
 assert.deepEqual(plan.external, []);
 assert.deepEqual(releasePolicy.releaseSelection('core').packages, coreNames);
 assert.deepEqual(releasePolicy.releaseSelection().packages, Object.keys(WORKSPACES));
 for (const mutate of [
  f => delete f.plan.composition,
  f => f.attestation.composition = 'core',
  f => f.context.rootPackage.workspaces.push('packages/quotation'),
  f => f.plan.packages.splice(1, 1),
  f => f.attestation.packages.splice(1, 1),
  f => f.plan.external = f.attestation.external = fixture().plan.external,
  f => f.attestation.packages[1].checks.privacy = 'pending',
  f => f.attestation.packages[1].integrity = 'sha512-'+Buffer.alloc(64,2).toString('base64'),
 ]) {
  const f = deskFixture();
  mutate(f);
  assert.throws(() => validate(f));
 }
 for (const row of deskFixture().attestation.packages) {
  const f = deskFixture();
  const audit = f.attestation.packages.find(pkg => pkg.name === row.name).audit;
  audit.moderate = 1;
  assert.throws(() => validate(f), /moderate/i);
  delete audit.moderate;
  assert.throws(() => validate(f));
 }
});
test('Sales Desk CLI embeds only the three qualified TARs at their exact paths', async () => {
 const root = await mkdtemp(join(tmpdir(),'suite-desk-'));
 try {
  const vendor = join(root,'package/vendor'), cli = join(root,'cli.tgz');
  await mkdir(vendor,{recursive:true});
  const records = deskNames.slice(0,-1).map(name => ({
   name,version:'1.1.0-beta.5',sha256:hash(Buffer.from(name)),
   integrity:'sha512-'+createHash('sha512').update(name).digest('base64'),
  }));
  const files = records.map(row => join(vendor,row.name.slice(1).replace('/','-')+'-'+row.version+'.tgz'));
  for(const [i,file] of files.entries()) await writeFile(file,records[i].name);
  function verify(rows=records) {
   execFileSync('tar',['-czf',cli,'-C',root,'package']);
   return verifyVendorSet(cli,rows,undefined,'sales-desk');
  }
  assert.deepEqual(verify().exactPackageNames,deskNames.slice(0,-1));
  assert.throws(() => verify(records.slice(0,2)), /vendor records/);
  await writeFile(files[2],records[1].name);
  await writeFile(files[1],records[2].name);
  assert.throws(() => verify(), /archive path/);
  for(const [i,file] of files.entries()) await writeFile(file,records[i].name);
  await writeFile(join(root,'package','extra.tgz'),'unqualified');
  assert.throws(() => verify(), /Unexpected archive/);
 } finally { await rm(root,{recursive:true,force:true}); }
});
