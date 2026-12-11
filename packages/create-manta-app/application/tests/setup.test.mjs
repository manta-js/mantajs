import test from 'node:test';
import assert from 'node:assert/strict';
import { setupPlan } from '../scripts/setup.mjs';
test('Manta only accepts B2B or mixed profiles',()=>{
assert.throws(()=>setupPlan({mode:'b2c',adminEmail:'admin@example.test'}));
assert.throws(()=>setupPlan({mode:'broken',adminEmail:'admin@example.test'}));
});
test('mixed and B2B configure the Core through guarded fixtures',()=>{
for(const mode of ['mixed','b2b']) assert.ok(setupPlan({mode,adminEmail:'admin@example.test'}).some(args=>args.includes('./src/scripts/seed-starter-demo.ts')));
});
import { setup, writeStorefrontEnv } from '../scripts/setup.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

test('setup forwards mode to each process, configures real seed IDs and stores the invitation privately',()=>{
const rootDir=mkdtempSync(path.join(tmpdir(),'manta-setup-'));
try {
 mkdirSync(path.join(rootDir,'apps/backend/.starter'),{recursive:true});mkdirSync(path.join(rootDir,'apps/storefront'));
 writeFileSync(path.join(rootDir,'manta.project.json'),JSON.stringify({mode:'mixed',adminEmail:'admin@example.test'}));
 writeFileSync(path.join(rootDir,'apps/backend/.env'),'DATABASE_URL=postgres://localhost/dedicated\n');
 const manifest={region_id:'reg_real',sales_channel_id:'sc_real',publishable_key:'pk_real'};
 writeFileSync(path.join(rootDir,'apps/backend/.starter/demo-manifest.json'),JSON.stringify(manifest));
 const calls=[];
 setup({rootDir,environment:{DATABASE_URL:'postgres://legacy/unrelated'},run:(binary,args,options)=>{calls.push({binary,args,options});return Buffer.from('Invite token: private');}});
 assert.equal(calls.length,5);assert.ok(calls.every(call=>call.options.env.DATABASE_URL==='postgres://localhost/dedicated'));assert.ok(calls.every(call=>call.options.env.MANTA_PROFILE==='mixed'));
 const invitation=path.join(rootDir,'apps/backend/.starter/admin-invitation.txt');
 assert.match(readFileSync(invitation,'utf8'),/token=private/);assert.equal(statSync(invitation).mode&0o777,0o600);
 const storefrontEnv=parseEnv(readFileSync(path.join(rootDir,'apps/storefront/.env.local'),'utf8'));
 assert.equal(storefrontEnv.MEDUSA_BACKEND_URL,'http://localhost:9000');
 assert.equal(storefrontEnv.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,'pk_real');
 assert.equal(storefrontEnv.MEDUSA_REGION_ID,'reg_real');
 assert.equal(storefrontEnv.MEDUSA_SALES_CHANNEL_ID,'sc_real');
 for (const key of ['MANTA_BACKEND_URL','MANTA_PUBLISHABLE_KEY','MANTA_REGION_ID','MANTA_SALES_CHANNEL_ID']) assert.equal(Object.hasOwn(storefrontEnv,key),false);
 assert.equal(storefrontEnv.MANTA_COMMERCE_MODE,'mixed');
 assert.equal(storefrontEnv.MANTA_PUBLIC_ORIGIN,'http://localhost:8000');
 assert.equal(storefrontEnv.MANTA_COOKIE_SECURE,'false');
 assert.ok(storefrontEnv.MANTA_COOKIE_SECRET.length>=48);
 assert.equal(statSync(path.join(rootDir,'apps/storefront/.env.local')).mode&0o777,0o600);
 const existing=readFileSync(path.join(rootDir,'apps/storefront/.env.local'),'utf8');
 assert.equal(writeStorefrontEnv({mode:'mixed'},manifest,{file:path.join(rootDir,'apps/storefront/.env.local')}),false);
 assert.equal(readFileSync(path.join(rootDir,'apps/storefront/.env.local'),'utf8'),existing);
}finally{rmSync(rootDir,{recursive:true,force:true});}
});
test('a failed migration stops before invitation or storefront configuration',()=>{
const rootDir=mkdtempSync(path.join(tmpdir(),'manta-fail-'));try{
 mkdirSync(path.join(rootDir,'apps/backend'),{recursive:true});mkdirSync(path.join(rootDir,'apps/storefront'),{recursive:true});
 writeFileSync(path.join(rootDir,'manta.project.json'),JSON.stringify({mode:'mixed',adminEmail:'admin@example.test'}));
 writeFileSync(path.join(rootDir,'apps/backend/.env'),'DATABASE_URL=postgres://localhost/dedicated\nNODE_ENV=development\n');
 let calls=0;
 assert.throws(()=>setup({rootDir,environment:{DATABASE_URL:'postgres://localhost/dedicated'},run:()=>{calls++;throw new Error('migration failed');}}),/migration failed/);
 assert.equal(calls,1);assert.equal(existsSync(path.join(rootDir,'apps/storefront/.env.local')),false);
 assert.throws(()=>setup({rootDir,environment:{NODE_ENV:'production',DATABASE_URL:'postgres://localhost/db'},run:()=>{throw new Error('must not run');}}),/production/);
}finally{rmSync(rootDir,{recursive:true,force:true});}
});

test('backend-only setup and replay create merchant invitation without a storefront directory',()=>{
 const rootDir=mkdtempSync(path.join(tmpdir(),'manta-backend-only-'));
 try {
  mkdirSync(path.join(rootDir,'apps/backend'),{recursive:true});
  writeFileSync(path.join(rootDir,'manta.project.json'),JSON.stringify({mode:'b2b',storefront:false,adminEmail:'admin@example.test'}));
  writeFileSync(path.join(rootDir,'apps/backend/.env'),'DATABASE_URL=postgres://localhost/dedicated\n');
  const calls=[];
  const run=(binary,args)=>{calls.push(args);return Buffer.from('Invite token: private');};
  setup({rootDir,environment:{},run});setup({rootDir,environment:{},run});
  assert.equal(calls.filter(args=>args[0]==='user').length,1);
  assert.ok(existsSync(path.join(rootDir,'apps/backend/.starter/admin-invitation.txt')));
  assert.equal(existsSync(path.join(rootDir,'apps/storefront')),false);
 } finally {rmSync(rootDir,{recursive:true,force:true});}
});


test('standard backend connection URL is validated before creating storefront configuration',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'manta-setup-url-'));
 try {
  const file=path.join(dir,'.env.local');
  const manifest={region_id:'reg_real',sales_channel_id:'sc_real',publishable_key:'pk_real'};
  for(const url of ['ftp://backend.example.test','https://user:password@backend.example.test','https://backend.example.test?secret=1','https://backend.example.test#fragment']) {
   assert.throws(()=>writeStorefrontEnv({mode:'mixed'},manifest,{file,env:{STARTER_BACKEND_URL:url}}),/MEDUSA_BACKEND_URL/);
   assert.equal(existsSync(file),false);
  }
  assert.equal(writeStorefrontEnv({mode:'b2b'},manifest,{file,env:{STARTER_BACKEND_URL:'https://backend.example.test'}}),true);
  assert.equal(parseEnv(readFileSync(file,'utf8')).MEDUSA_BACKEND_URL,'https://backend.example.test');
 } finally {rmSync(dir,{recursive:true,force:true});}
});
