import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink,truncate,readFile,chmod} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {dispatchInputs,artifactArguments,assertEmptyCache,verifyLocalArtifact,assertVendorGraph,tarEntries,cleanEnvironment,installedBin} from './qa-cli-artifact-consumer.mjs';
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
 assert.match(source,/on:\n  workflow_dispatch:/);assert.doesNotMatch(source,/^  (push|pull_request|schedule|release|workflow_call):/m);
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
