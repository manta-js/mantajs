import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {planProject,selectedVersions} from '../src/project.mjs';
async function fixture(t){
 const directory=await mkdtemp(path.join(tmpdir(),'manta-lock-integrity-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const options={template:path.join(directory,'template'),packagesDir:path.join(directory,'archives'),composition:'core',starter:'manta',storefront:false};
 await mkdir(path.join(options.template,'apps/backend'),{recursive:true});await mkdir(path.join(options.template,'locks'));await mkdir(options.packagesDir);
 await writeFile(path.join(options.template,'apps/backend/package.json'),JSON.stringify({dependencies:{}}));
 await writeFile(path.join(options.template,'apps/backend/medusa-config.ts'),await readFile(new URL('../application/apps/backend/medusa-config.ts',import.meta.url)));
 const dependencies={},packages={};
 for(const [name,version]of Object.entries(selectedVersions(options))){const archive=`mantajs-${name}-${version}.tgz`,bytes=Buffer.from(`exact ${name} candidate bytes`);dependencies[`@mantajs/${name}`]=`file:../../vendor/${archive}`;await writeFile(path.join(options.packagesDir,archive),bytes);packages[`node_modules/@mantajs/${name}`]={version,resolved:`file:vendor/${archive}`,integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')};}
 const lock={manta:{compositionSchema:2},lockfileVersion:3,packages:{'':{workspaces:['apps/backend']},'apps/backend':{dependencies},...packages}},lockFile=path.join(options.template,'locks/manta-backend.json');await writeFile(lockFile,JSON.stringify(lock));
 return{options,lock,lockFile};
}
test('exact local archive bytes retain the matching qualified lock',async t=>{const {options,lock}=await fixture(t);assert.deepEqual((await planProject(options)).releaseLock,lock);});
for(const name of ['core','dashboard'])test(`same-version ${name} archive mutation is refused during planning`,async t=>{const {options}=await fixture(t);const version=selectedVersions(options)[name];await writeFile(path.join(options.packagesDir,`mantajs-${name}-${version}.tgz`),'rebuilt archive with unchanged version');await assert.rejects(()=>planProject(options),new RegExp(`@mantajs/${name}.*integrity|integrity.*@mantajs/${name}`));});
test('missing archive integrity cannot qualify an inherited lock',async t=>{const {options,lock,lockFile}=await fixture(t);delete lock.packages['node_modules/@mantajs/core'].integrity;await writeFile(lockFile,JSON.stringify(lock));await assert.rejects(()=>planProject(options),/integrity.*@mantajs\/core|@mantajs\/core.*integrity/);});
test('nested local package entries must not hide a second mismatched archive',async t=>{const {options,lock,lockFile}=await fixture(t);lock.packages['apps/backend/node_modules/@mantajs/core']={...lock.packages['node_modules/@mantajs/core'],integrity:'sha512-'+Buffer.alloc(64).toString('base64')};await writeFile(lockFile,JSON.stringify(lock));await assert.rejects(()=>planProject(options),/integrity.*@mantajs\/core|@mantajs\/core.*integrity/);});
test('missing local lock must never trigger fresh resolution',async t=>{const {options,lockFile}=await fixture(t);await rm(lockFile);await assert.rejects(planProject(options),/missing.*lock/i);});

test('legacy locks are blocked even when their names, versions and integrity match',async t=>{const {options,lock,lockFile}=await fixture(t);delete lock.manta;await writeFile(lockFile,JSON.stringify(lock));await assert.rejects(()=>planProject(options),/predates static composition/);});
test('omitted packages cannot hide transitively in a qualified lock',async t=>{const {options,lock,lockFile}=await fixture(t);lock.packages['node_modules/transitive']={dependencies:{'@mantajs/approvals':'1.1.0-beta.1'}};await writeFile(lockFile,JSON.stringify(lock));await assert.rejects(()=>planProject(options),/omitted @mantajs\/approvals/);});
