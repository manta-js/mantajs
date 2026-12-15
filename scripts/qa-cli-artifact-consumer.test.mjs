import test from 'node:test';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink,truncate,readFile,chmod} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {dispatchInputs,artifactArguments,assertEmptyCache,verifyLocalArtifact,assertVendorGraph,tarEntries,cleanEnvironment,installedBin,verifyExternalGraph,archiveInventory,failureDiagnostic,officialRegistryArchive,assertReplayStable,withConsumerCleanup,command} from './qa-cli-artifact-consumer.mjs';
const version='1.1.0-alpha.3',sha='a'.repeat(64);
test('dispatch accepts only exact prereleases, numeric asset ID and SHA256',()=>{
 assert.equal(dispatchInputs({CLI_VERSION:version,CLI_ASSET_ID:'123',CLI_SHA256:sha}).version,version);
 for(const field of [{CLI_VERSION:'latest'},{CLI_VERSION:'1.1.0-alpha.03'},{CLI_ASSET_ID:'12;echo bad'},{CLI_ASSET_ID:'0'},{CLI_SHA256:'bad'}])assert.throws(()=>dispatchInputs({CLI_VERSION:version,CLI_ASSET_ID:'123',CLI_SHA256:sha,...field}));
});
test('candidate command explicitly uses local packages and retains storefront installation',()=>{
 const args=artifactArguments({starter:'manta',mode:'mixed'},'/tmp/cli/vendor');
 assert.equal(args[args.indexOf('--packages-dir')+1],'/tmp/cli/vendor');
 for(const flag of ['--no-install','--no-storefront','--skip-db'])assert.ok(!args.includes(flag));
 for(const flag of ['--no-start','--no-browser'])assert.ok(args.includes(flag));
});
test('cold caches must start absent or empty; local archive must be regular and hash exact',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'artifact-contract-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const cache=path.join(root,'cache');await assertEmptyCache(cache);await mkdir(cache);await assertEmptyCache(cache);await writeFile(path.join(cache,'hydrated'),'x');await assert.rejects(assertEmptyCache(cache));
 const file=path.join(root,`create-manta-app-${version}.tgz`);await writeFile(file,'bytes');const hash=createHash('sha256').update('bytes').digest('hex');
 await verifyLocalArtifact(file,{version,sha256:hash});await assert.rejects(verifyLocalArtifact(file,{version,sha256:sha}));
 const link=path.join(root,'link.tgz');await symlink(file,link);await assert.rejects(verifyLocalArtifact(link,{version,sha256:hash}));
 await assert.rejects(verifyLocalArtifact('https://example.com/archive.tgz',{version,sha256:hash}));
 await truncate(file,64*1024**2+1);await assert.rejects(verifyLocalArtifact(file,{version,sha256:hash}));
});
test('vendor graph requires every selected package with exact bytes integrity and refuses extra Manta modules',()=>{
 const names=['core','dashboard','quotation','sales-proposals','company-credit','bank-transfer','documents','lists','sales-representative'];
 const expected=Object.fromEntries(names.map(name=>[`@mantajs/${name}`,{integrity:'sha512-'+Buffer.alloc(64,7).toString('base64')} ]));
 const packages=Object.fromEntries(Object.entries(expected).map(([name,value])=>['node_modules/'+name,{version,resolved:`file:vendor/mantajs-${name.split('/')[1]}-${version}.tgz`,...value}]));
 assert.equal(assertVendorGraph({packages},expected,version),9);
 assert.throws(()=>assertVendorGraph({packages:{...packages,'node_modules/@mantajs/approvals':{version}}},expected,version));
 assert.throws(()=>assertVendorGraph({packages:{...packages,'node_modules/@mantajs/core':{version,integrity:'sha512-Zml4dHVyZQ=='}}},expected,version));
 assert.throws(()=>assertVendorGraph({packages:{...packages,'node_modules/@mantajs/core':{...packages['node_modules/@mantajs/core'],version:'1.1.0-alpha.2'}}},expected,version));
});
test('TAR guard refuses traversal, links, truncated data and duplicate entries',()=>{
 const entry=(name,type='0')=>{const b=Buffer.alloc(1024);b.write(name);b.write('00000000001\0',124);b.write(type,156);b[512]=65;for(let i=148;i<156;i++)b[i]=32;const sum=b.subarray(0,512).reduce((a,v)=>a+v,0);b.write(sum.toString(8).padStart(6,'0')+'\0 ',148);return b;};
 assert.equal(tarEntries(Buffer.concat([entry('package/a'),Buffer.alloc(1024)])).get('package/a').toString(),'A');
 for(const data of [entry('package/../escape'),entry('package/link','2'),entry('/absolute'),entry('package/a').subarray(0,513),Buffer.concat([entry('package/a'),entry('package/a')])])assert.throws(()=>tarEntries(data));
});

test('lifecycle environment cannot inherit token, SDK, npm cache/config or NODE_OPTIONS',()=>{
 const clean=cleanEnvironment({PATH:'/tools/bin',GH_TOKEN:'private',NPM_TOKEN:'private',SDKROOT:'/sdk',NODE_OPTIONS:'--require malicious',npm_config_cache:'/hydrated',npm_config_userconfig:'/private/npmrc'},'/owned','/owned/fresh');
 assert.equal(clean.npm_config_strict_peer_deps,'true');assert.equal(clean.npm_config_cache,'/owned/fresh');assert.equal(clean.npm_config_registry,'https://registry.npmjs.org/');
 for(const field of ['GH_TOKEN','NPM_TOKEN','SDKROOT','NODE_OPTIONS'])assert.ok(!(field in clean));
});
test('workflow is manual with draft-read access and isolates token to GET download without artifact/cache actions',async()=>{
 const source=await readFile(new URL('../.github/workflows/cli-artifact-consumer.yml',import.meta.url),'utf8');
 assert.match(source,/on:\n  workflow_dispatch:/);assert.doesNotMatch(source,/^  (push|pull_request|schedule|release):/m);
 assert.match(source,/permissions:\n  contents: read/);assert.match(source,/consume:\n    permissions:\n      contents: write/);assert.doesNotMatch(source,/uses: actions\/(cache|upload-artifact|download-artifact)@/);
 assert.equal((source.match(/GH_TOKEN:/g)||[]).length,1);assert.match(source,/GH_TOKEN:.*\n        run: node scripts\/qa-cli-artifact-consumer.mjs --download/);
 assert.match(source,/starter: manta, mode: mixed/);assert.match(source,/starter: forge, mode: b2b/);
});

test('installed executable must be the npm symlink to executable CLI with Node hashbang',async t=>{
 const tool=await mkdtemp(path.join(os.tmpdir(),'installed-bin-'));t.after(()=>rm(tool,{recursive:true,force:true}));
 const directory=path.join(tool,'node_modules/.bin'),cli=path.join(tool,'node_modules/create-manta-app/bin');
 await mkdir(directory,{recursive:true});await mkdir(cli,{recursive:true});
 const executable=path.join(directory,'create-manta-app'),target=path.join(cli,'create-manta-app.mjs');
 await writeFile(target,'#!/usr/bin/env node\nconsole.log("fixture");\n',{mode:0o755});
 await symlink('../create-manta-app/bin/create-manta-app.mjs',executable);
 assert.equal(await installedBin(tool),executable);
 await chmod(target,0o644);await assert.rejects(installedBin(tool));await chmod(target,0o755);
 await writeFile(target,'console.log("missing hashbang");');await assert.rejects(installedBin(tool));
 await writeFile(target,'#!/usr/bin/env node\n');await rm(executable);await writeFile(executable,'#!/usr/bin/env node\n',{mode:0o755});await assert.rejects(installedBin(tool));
 await rm(executable);const outside=path.join(tool,'other.mjs');await writeFile(outside,'#!/usr/bin/env node\n',{mode:0o755});await symlink(outside,executable);await assert.rejects(installedBin(tool));
});

test('registered manual caller preserves registry matrix and routes candidate to local reusable workflow',async()=>{
 const caller=await readFile(new URL('../.github/workflows/cli-consumer.yml',import.meta.url),'utf8');
 const child=await readFile(new URL('../.github/workflows/cli-artifact-consumer.yml',import.meta.url),'utf8');
 assert.match(caller,/on:\n  workflow_dispatch:/);assert.doesNotMatch(caller,/^  (push|pull_request|schedule|workflow_call|release):/m);
 assert.equal((caller.match(/- \{node:/g)||[]).length,4);
 assert.match(caller,/consume:\n    needs: validate-inputs\n    if: inputs\.asset_id == ''/);
 assert.match(caller,/artifact:\n    needs: validate-inputs\n    if: inputs\.asset_id != ''/);
 assert.match(caller,/uses: \.\/\.github\/workflows\/cli-artifact-consumer\.yml/);
 assert.match(caller,/artifact:[\s\S]*permissions:\n      contents: write/);
 assert.doesNotMatch(caller,/secrets: inherit|id-token:|npm publish/);assert.doesNotMatch(child,/secrets: inherit|id-token:|npm publish/);
 assert.match(child,/workflow_call:\n    inputs:/);assert.match(child,/if: github\.event_name == 'workflow_dispatch'/);
 for(const field of ['version','asset_id','sha256'])assert.match(child,new RegExp('workflow_call:[\\s\\S]*      '+field+':\\n        required: true\\n        type: string'));
});
test('registered input pair guard refuses either missing half before any consumer is eligible',async()=>{
 const caller=await readFile(new URL('../.github/workflows/cli-consumer.yml',import.meta.url),'utf8');
 const code=caller.match(/run: node -e '([^'\n]+)'/)?.[1];assert.ok(code,'manual caller must validate input pairing');
 for(const [asset,hash,expected]of [['','',0],['123','a'.repeat(64),0],['123','',1],['','a'.repeat(64),1]]){
  const result=spawnSync(process.execPath,['-e',code],{env:{ASSET_ID:asset,ASSET_SHA256:hash},encoding:'utf8'});
  assert.equal(result.status,expected,`pair accepted/refused incorrectly: asset=${Boolean(asset)}, sha=${Boolean(hash)}`);
 }
});
test('reusable gate admits only manual invocations from the registered caller or direct candidate workflow',async()=>{
 const child=await readFile(new URL('../.github/workflows/cli-artifact-consumer.yml',import.meta.url),'utf8');
 const expression=child.match(/^    if: (.+)$/m)?.[1];assert.ok(expression);
 const evaluate=new Function('github','startsWith','format',`return (${expression});`);
 const repository='manta-js/mantajs',ref=file=>`${repository}/.github/workflows/${file}@refs/heads/candidate`;
 const allowed=(event,file,source=repository)=>evaluate({event_name:event,workflow_ref:ref(file),repository:source},(value,prefix)=>value.startsWith(prefix),(pattern,value)=>pattern.replace('{0}',value));
 assert.equal(allowed('workflow_dispatch','cli-consumer.yml'),true);
 assert.equal(allowed('workflow_dispatch','cli-artifact-consumer.yml'),true);
 assert.equal(allowed('workflow_dispatch','other.yml'),false);
 assert.equal(allowed('push','cli-consumer.yml'),false);
 assert.equal(allowed('schedule','cli-artifact-consumer.yml'),false);
 assert.equal(allowed('workflow_dispatch','cli-consumer.yml','another/repository'),false);
});

test('native vendor-bundled ExcelJS is accepted only from owned archive manifest and exact files',async t=>{
 const project=await mkdtemp(path.join(os.tmpdir(),'bundled-graph-'));t.after(()=>rm(project,{recursive:true,force:true}));
 const directory='node_modules/@mantajs/documents/node_modules/exceljs',manifest=JSON.stringify({name:'exceljs',version:'4.4.0'}),implementation='module.exports = {};\n';
 await mkdir(path.join(project,directory),{recursive:true});await writeFile(path.join(project,directory,'package.json'),manifest);await writeFile(path.join(project,directory,'excel.js'),implementation);
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const expected={'@mantajs/documents':{bundledPackages:{'node_modules/exceljs':{name:'exceljs',version:'4.4.0',manifestSha256:hash(manifest),files:{'package.json':hash(manifest),'excel.js':hash(implementation)}}}}};
 const ownerManifest=JSON.stringify({name:'@mantajs/documents',version,bundleDependencies:['exceljs']});await writeFile(path.join(project,'node_modules/@mantajs/documents/package.json'),ownerManifest);
 const packages={'node_modules/@mantajs/documents':{version,resolved:'file:vendor/documents.tgz'},[directory]:{version:'4.4.0',inBundle:true}};
 const result=await verifyExternalGraph(project,{packages},expected);assert.equal(result.bundled,1);
 for(const [location,entry]of [[directory,{version:'0.0.0',inBundle:true}],['node_modules/exceljs',{version:'4.4.0',inBundle:true}],['node_modules/@mantajs/core/node_modules/exceljs',{version:'4.4.0',inBundle:true}],[directory+'/node_modules/injected',{version:'1.0.0',inBundle:true}],['node_modules/@mantajs/documents/node_modules/../injected',{version:'1.0.0',inBundle:true}]])await assert.rejects(verifyExternalGraph(project,{packages:{'node_modules/@mantajs/documents':packages['node_modules/@mantajs/documents'],[location]:entry}},expected));
 await writeFile(path.join(project,directory,'package.json'),JSON.stringify({name:'fake-exceljs',version:'4.4.0'}));await assert.rejects(verifyExternalGraph(project,{packages},expected));
 await writeFile(path.join(project,directory,'package.json'),manifest);await writeFile(path.join(project,directory,'excel.js'),'tampered');await assert.rejects(verifyExternalGraph(project,{packages},expected));
});
test('unbundled dependencies retain official HTTPS registry validation even under a vendor owner',async()=>{
 const owner={'@mantajs/documents':{bundledPackages:{}}};
 await assert.rejects(verifyExternalGraph('/unused',{packages:{'node_modules/@mantajs/documents/node_modules/injected':{version:'1.0.0',resolved:'file:../injected'}}},owner));
 await assert.rejects(verifyExternalGraph('/unused',{packages:{'node_modules/unrelated':{version:'1.0.0',inBundle:true,resolved:'https://registry.npmjs.org/unrelated/-/unrelated-1.0.0.tgz'}}},owner));
 assert.equal((await verifyExternalGraph('/unused',{packages:{'node_modules/valid':{version:'1.0.0',resolved:'https://registry.npmjs.org/valid/-/valid-1.0.0.tgz'}}},owner)).registry,1);
});

function tgz(files){
 const chunks=[];
 for(const [name,value]of Object.entries(files)){
  const body=Buffer.from(value),header=Buffer.alloc(512);assert.ok(name.length<100);
  header.write(name);header.write('0000644\0',100);header.write(body.length.toString(8).padStart(11,'0')+'\0',124);header.write('0',156);
  for(let i=148;i<156;i++)header[i]=32;
  header.write(header.reduce((sum,v)=>sum+v,0).toString(8).padStart(6,'0')+'\0 ',148);
  chunks.push(header,body,Buffer.alloc((512-body.length%512)%512));
 }
 return gzipSync(Buffer.concat([...chunks,Buffer.alloc(1024)]));
}
test('closed bundle inventory comes from actual TAR manifest bytes and runtime files',()=>{
 const raw=JSON.stringify({name:'exceljs',version:'4.4.0'}),implementation='module.exports = {};';
 const bytes=tgz({'package/package.json':JSON.stringify({name:'@mantajs/documents',version,bundleDependencies:['exceljs']}),'package/node_modules/exceljs/package.json':raw,'package/node_modules/exceljs/excel.js':implementation});
 const inventory=archiveInventory(bytes),excel=inventory.bundledPackages['node_modules/exceljs'];
 assert.equal(excel.name,'exceljs');assert.equal(excel.version,'4.4.0');assert.equal(excel.manifestSha256,createHash('sha256').update(raw).digest('hex'));assert.equal(excel.files['excel.js'],createHash('sha256').update(implementation).digest('hex'));assert.equal(Object.keys(inventory.bundledPackages).length,1);
 assert.throws(()=>archiveInventory(tgz({'package/package.json':'{}','package/node_modules/exceljs/package.json':JSON.stringify({name:'injected',version:'4.4.0'})})));
});
test('public native bundles require exact official parent TAR/SRI/declaration and physical source files',async t=>{
 const project=await mkdtemp(path.join(os.tmpdir(),'public-bundled-graph-'));t.after(()=>rm(project,{recursive:true,force:true}));
 const parent='node_modules/@tailwindcss/oxide-wasm32-wasi',child=parent+'/node_modules/@emnapi/core';
 const owner={name:'@tailwindcss/oxide-wasm32-wasi',version:'4.3.5',bundleDependencies:['@emnapi/core']},manifest=JSON.stringify(owner),childManifest=JSON.stringify({name:'@emnapi/core',version:'1.11.3'}),body='exports.native = true;';
 const bytes=tgz({'package/package.json':manifest,'package/node_modules/@emnapi/core/package.json':childManifest,'package/node_modules/@emnapi/core/index.js':body}),url='https://registry.npmjs.org/@tailwindcss/oxide-wasm32-wasi/-/oxide-wasm32-wasi-4.3.5.tgz',integrity='sha512-'+createHash('sha512').update(bytes).digest('base64');
 await mkdir(path.join(project,child),{recursive:true});await writeFile(path.join(project,parent,'package.json'),manifest);await writeFile(path.join(project,child,'package.json'),childManifest);await writeFile(path.join(project,child,'index.js'),body);
 const packages={[parent]:{version:'4.3.5',resolved:url,integrity,bundleDependencies:owner.bundleDependencies},[child]:{version:'1.11.3',inBundle:true}};let loads=0;const loadArchive=async requested=>{assert.equal(requested,url);loads++;return bytes;};
 const result=await verifyExternalGraph(project,{packages},{},{loadArchive});assert.equal(result.bundled,1);assert.equal(result.publicBundleOwners,1);assert.equal(loads,1);
 for(const changed of [{[parent]:{...packages[parent],bundleDependencies:undefined}},{[parent]:{...packages[parent],bundleDependencies:['injected']}},{[parent]:{...packages[parent],integrity:'sha512-'+Buffer.alloc(64).toString('base64')}},{[parent]:{...packages[parent],resolved:'https://example.com/parent.tgz'}},{[child]:{...packages[child],version:'1.0.0'}},{[parent+'/node_modules/injected']:{version:'1.0.0',inBundle:true}}])await assert.rejects(verifyExternalGraph(project,{packages:{...packages,...changed}},{},{loadArchive}));
 const undeclared=tgz({'package/package.json':JSON.stringify({...owner,bundleDependencies:undefined}),'package/node_modules/@emnapi/core/package.json':childManifest});
 await assert.rejects(verifyExternalGraph(project,{packages:{...packages,[parent]:{...packages[parent],integrity:'sha512-'+createHash('sha512').update(undeclared).digest('base64')}}},{},{loadArchive:async()=>undeclared}));
 await writeFile(path.join(project,child,'package.json'),JSON.stringify({name:'@emnapi/core',version:'spoofed'}));await assert.rejects(verifyExternalGraph(project,{packages},{},{loadArchive}));
});
test('official parent transport forbids other hosts and disables redirects; diagnostics expose only constants',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(options.redirect,'error');return {ok:true,body:(async function*(){yield Buffer.from('archive');})()};};
 await assert.rejects(officialRegistryArchive('https://registry.npmjs.org.evil.test/parent.tgz'));assert.equal(calls,0);
 assert.equal((await officialRegistryArchive('https://registry.npmjs.org/parent.tgz')).toString(),'archive');assert.equal(calls,1);
 assert.equal(failureDiagnostic({qaStage:'installed-external-graph',qaCheck:'BUNDLE_VERSION',message:'PRIVATE_DATABASE_PASSWORD'}),'stage=installed-external-graph check=BUNDLE_VERSION');
 assert.equal(failureDiagnostic({qaStage:'PRIVATE_TOKEN',qaCheck:'PRIVATE_DATABASE_PASSWORD'}),'stage=consumer check=UNCLASSIFIED');
});

test('setup replay mismatch diagnostics identify changed fields using booleans only and retain full equality',()=>{
 const first={setup:{region:'reg_PRIVATE',products:['prod_PRIVATE'],accessKind:'invite',accessUrl:'http://localhost:9000/app/invite?token=PRIVATE_INITIAL_TOKEN'},products:[{id:'prod_PRIVATE',title:'PRIVATE_PRODUCT_NAME'}]};
 const cases=[
  ['regionEqual',value=>{value.setup.region='reg_CHANGED';}],
  ['productIdsEqual',value=>{value.setup.products=['prod_CHANGED'];}],
  ['productIdsNamesEqual',value=>{value.products[0].title='PRIVATE_CHANGED_NAME';}],
  ['accessKindEqual',value=>{value.setup.accessKind='login';}],
  ['accessURLOriginPathEqual',value=>{value.setup.accessUrl='http://localhost:9000/app/login?token=PRIVATE_INITIAL_TOKEN';}],
  ['accessURLTokenEquality',value=>{value.setup.accessUrl='http://localhost:9000/app/invite?token=PRIVATE_ROTATED_TOKEN';}],
 ];
 for(const [field,mutate]of cases){
  const changed=structuredClone(first),reports=[];mutate(changed);
  assert.throws(()=>assertReplayStable(first,changed,report=>reports.push(report)),error=>error.qaCheck==='SETUP_REPLAY_MISMATCH');
  assert.equal(reports.length,1);assert.equal(reports[0][field],false);assert.equal(reports[0].fullStateEqual,false);
  for(const [key,value]of Object.entries(reports[0]))assert.equal(typeof value,key==='stage'?'string':'boolean');
  assert.doesNotMatch(JSON.stringify(reports),/PRIVATE|localhost|token=|reg_|prod_/);
 }
 const unknown=structuredClone(first);unknown.extra='PRIVATE_UNKNOWN_FIELD';
 assert.throws(()=>assertReplayStable(first,unknown,()=>{}),error=>error.qaCheck==='SETUP_REPLAY_MISMATCH');
 const reports=[];assertReplayStable(first,structuredClone(first),value=>reports.push(value));assert.deepEqual(reports,[]);
});
test('malformed access URLs still fail replay with a closed diagnostic and no raw URL output',()=>{
 const before={setup:{region:'reg_PRIVATE',products:[],accessKind:'invite',accessUrl:'http://localhost:9000/app/invite?token=PRIVATE_TOKEN'},products:[]};
 const after=structuredClone(before);after.setup.accessUrl='PRIVATE_INVALID_URL';const reports=[];
 assert.throws(()=>assertReplayStable(before,after,value=>reports.push(value)),error=>error.qaCheck==='SETUP_REPLAY_MISMATCH');
 assert.equal(reports[0].accessURLOriginPathEqual,false);assert.equal(reports[0].accessURLTokenEquality,false);assert.doesNotMatch(JSON.stringify(reports),/PRIVATE/);
});

test('cleanup uses bounded native retries, verifies absence and reports PASS only after deletion',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'consumer-cleanup-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await writeFile(path.join(root,'private'),'PRIVATE_CREDENTIAL');const events=[];
 const result=await withConsumerCleanup(root,async()=>({result:'PASS'}),{remove:async(directory,options)=>{events.push('remove');assert.equal(events.some(value=>value.includes('PASS')),false);assert.equal(options.maxRetries,5);assert.equal(options.retryDelay,200);await rm(directory,options);},probe:async directory=>{events.push('probe');return readFile(directory);},report:value=>events.push(value)});
 assert.equal(result.result,'PASS');assert.equal(events[0],'remove');assert.equal(events[1],'probe');assert.equal(events.filter(value=>value.includes('PASS')).length,1);await assert.rejects(readFile(path.join(root,'private')));assert.doesNotMatch(JSON.stringify(events),/PRIVATE|consumer-cleanup-/);
});
test('cleanup failures remain failures, preserve primary error and never expose private paths',async()=>{
 for(const code of ['ENOTEMPTY','EPERM','EBUSY','PRIVATE_UNLISTED']){
  const reports=[],fsError=Object.assign(new Error('PRIVATE_CREDENTIAL /private/path'),{code,path:'/private/path'});
  await assert.rejects(withConsumerCleanup('/owned/private',async()=>({result:'PASS'}),{remove:async()=>{throw fsError;},report:value=>reports.push(value)}),error=>error.qaStage==='cleanup'&&error.qaCheck==='CLEANUP_REMOVE_FAILED'&&!failureDiagnostic(error).includes('PRIVATE'));
  assert.deepEqual(reports,[]);
  const primary=Object.assign(new Error('PRIVATE_PRIMARY'),{qaStage:'setup-replay',qaCheck:'SETUP_REPLAY_MISMATCH'}),secondary=[];
  await assert.rejects(withConsumerCleanup('/owned/private',async()=>{throw primary;},{remove:async()=>{throw fsError;},report:()=>{},reportError:value=>secondary.push(value)}),error=>error===primary);
  assert.equal(secondary.length,1);assert.doesNotMatch(JSON.stringify(secondary),/PRIVATE|private\/path/);
 }
 await assert.rejects(withConsumerCleanup('/owned/private',async()=>({result:'PASS'}),{remove:async()=>{},probe:async()=>({}),report:()=>{}}),error=>error.qaCheck==='CLEANUP_ROOT_REMAINS');
});
test('command stops its own background writer after a successful parent exit',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'consumer-owned-group-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=path.join(root,'writer'),childScript=path.join(root,'child.mjs'),parentScript=path.join(root,'parent.mjs');
 await writeFile(childScript,`import {writeFileSync} from 'node:fs';process.on('SIGTERM',()=>{});let count=0;setInterval(()=>writeFileSync(${JSON.stringify(file)},String(count++)),10);`);
 await writeFile(parentScript,`import {spawn} from 'node:child_process';import {existsSync} from 'node:fs';const child=spawn(process.execPath,[${JSON.stringify(childScript)}],{stdio:'ignore'});child.unref();while(!existsSync(${JSON.stringify(file)}))await new Promise(resolve=>setTimeout(resolve,5));`);
 // The old implementation leaves this writer alive; test cleanup kills only
 // its recorded group, never another Factory job or shared service.
 await command('owned writer test',process.execPath,[parentScript],{cwd:root,env:{PATH:process.env.PATH},timeout:5000});
 const snapshot=await readFile(file,'utf8').catch(()=>null);await new Promise(resolve=>setTimeout(resolve,150));assert.equal(await readFile(file,'utf8').catch(()=>null),snapshot);
});
