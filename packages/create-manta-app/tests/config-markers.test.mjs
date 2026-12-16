import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {renderBackendConfig} from '../src/static-configuration.mjs';
import {planProject} from '../src/project.mjs';
import {MantaProjectCreator} from '../src/manta-project-creator.mjs';
const source=await readFile(new URL('../application/apps/backend/medusa-config.ts',import.meta.url),'utf8');
const variants=[];
for(const name of ['IMPORTS','OPTIONS','PLUGINS','MODULES']) {
 const block=name==='MODULES';
 const begin=block?`/* BEGIN MANTA ${name} */`:`// BEGIN MANTA ${name}`;
 const end=block?`/* END MANTA ${name} */`:`// END MANTA ${name}`;
 variants.push([`${name} wrong comment style`,source.replace(begin,block?`// BEGIN MANTA ${name}\n`:`/* BEGIN MANTA ${name} */`).replace(end,block?`\n// END MANTA ${name}\n`:`/* END MANTA ${name} */`)]);
 variants.push([`${name} duplicate`,source+'\n'+begin+'\n'+end+'\n']);
 variants.push([`${name} nested duplicate`,source.replace(begin,begin+'\n'+begin).replace(end,end+'\n'+end)]);
 variants.push([`${name} missing end`,source.replace(end,'')]);
 variants.push([`${name} reversed`,source.replace(begin,'TEMP_MARKER').replace(end,begin).replace('TEMP_MARKER',end)]);
}
function swap(source,left,right){return source.replace(left,'TEMP_MARKER').replace(right,left).replace('TEMP_MARKER',right);}
variants.push(['crossed sections',swap(source,'// END MANTA IMPORTS','// END MANTA OPTIONS')]);
variants.push(['nested sections',swap(source,'// END MANTA IMPORTS','// BEGIN MANTA OPTIONS')]);
for(const [name,config]of variants)test(`preflight rejects ${name} before destination or database work`,async t=>{
 assert.throws(()=>renderBackendConfig(config,{composition:'core',mode:'b2b'}),/static composition|composition markers/i);
 const cwd=await mkdtemp(path.join(os.tmpdir(),'manta-marker-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const template=path.join(cwd,'template');await mkdir(path.join(template,'apps/backend'),{recursive:true});
 await writeFile(path.join(template,'package.json'),'{}');await writeFile(path.join(template,'apps/backend/package.json'),'{}');
 await writeFile(path.join(template,'apps/backend/medusa-config.ts'),config);
 // With install/local DB requested, reaching prerequisites would fail differently.
 // Destination creation is also forbidden while the composition cannot be rendered.
 const creator=new MantaProjectCreator({cwd,template,name:'shop',storefront:false,mode:'b2b',composition:'core',install:true,database:'local',dbPort:5432,adminEmail:'admin@example.test'});
 await assert.rejects(planProject({template,composition:'core',storefront:false}),/static composition|composition markers/i);
 // A failing Git sentinel prevents any DB/network activity even if a future
 // regression accidentally skips the configuration preflight.
 const commands=path.join(cwd,'commands');await mkdir(commands);
 await writeFile(path.join(commands,'git'),'#!/bin/sh\nexit 91\n',{mode:0o755});
 const previousPath=process.env.PATH;
 try {
  process.env.PATH=commands;
  await assert.rejects(creator.initializeProject(),/static composition|composition markers/i);
 } finally {process.env.PATH=previousPath;}
 await assert.rejects(readFile(path.join(cwd,'shop/package.json')),{code:'ENOENT'});
});
test('valid markers remove Bank and payments in Core, preserve infrastructure, and render deterministically',()=>{
 const core=renderBackendConfig(source,{composition:'core',mode:'b2b'});
 assert.doesNotMatch(core,/@mantajs\/bank-transfer|@medusajs\/medusa\/payment|companyCreditExtension/);
 assert.match(core,/databaseUrl: process.env.DATABASE_URL/);
 assert.match(core,/locking-redis/);
 assert.equal(renderBackendConfig(core,{composition:'core',mode:'b2b'}),core);
 assert.throws(()=>renderBackendConfig(core,{composition:'all',mode:'mixed'}),/composition/);
 const mixed=renderBackendConfig(core,{mode:'mixed'});
 assert.equal(renderBackendConfig(mixed,{composition:'core',mode:'b2b'}),core);
});
