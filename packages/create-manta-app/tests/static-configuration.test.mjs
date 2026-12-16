import {installationFixture} from './installation-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,cp} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {stripTypeScriptTypes} from 'node:module';
import {pathToFileURL} from 'node:url';
import {scaffold,checkTemplate} from '../src/project.mjs';
const application=new URL('../application/',import.meta.url);
for(const composition of [undefined,'core'])for(const mode of ['b2b','mixed'])test(`static composition ${composition}/${mode}`,async()=>{
 const cwd=await mkdtemp(path.join(os.tmpdir(),'manta-static-'));
 try {
  const template=path.join(cwd,'template');await cp(application,template,{recursive:true});
  await mkdir(path.join(template,'apps/storefront'),{recursive:true});
  await writeFile(path.join(template,'apps/storefront/package.json'),'{}');
  await writeFile(path.join(template,'apps/storefront/next.config.ts'),'export default withManta({ /* BEGIN MANTA CONFIG */ /* END MANTA CONFIG */ })');
  const packagesDir=await installationFixture(template,path.join(cwd,'archives'));
  const dest=await scaffold({cwd,template,packagesDir,name:'shop',mode,composition,database:'external',dbPort:5432,adminEmail:'admin@example.test',install:false});
  const backend=path.join(dest,'apps/backend');
  const config=await readFile(path.join(backend,'medusa-config.ts'),'utf8');
  assert.match(config,new RegExp(`commerce: \{ mode: "${mode==='b2b'?'b2b_only':'mixed'}" as const \}`));
  assert.doesNotMatch(config,/MANTA_PROFILE|COMMERCE_MODE|MANTA_COMPOSITION|mantaPlugins|enabledFlag|MANTA_APPROVALS|MANTA_PURCHASE_RULES/);
  assert.doesNotMatch(config,/@mantajs\/(approvals|purchase-rules)/);
  const module={exports:{}};
  const body=stripTypeScriptTypes(config.replace(/^import .* from ".*"\n/gm,''));
  const credit={id:'credit'},bank={id:'bank'};
  const compositionFile=path.join(backend,'admin-composition.mjs');
  await writeFile(compositionFile,await readFile(path.join(backend,'admin-composition.ts')));
  const {dashboardIntegrations}=await import(pathToFileURL(compositionFile).href);
  assert.deepEqual(dashboardIntegrations,{});
  const dashboardCalls=[];
  const requireDashboard=name=>{
   assert.equal(name,'@mantajs/dashboard/config');
   return {withB2BDashboard:(value,integrations)=>{assert.equal(integrations,dashboardIntegrations);dashboardCalls.push(integrations);return value;}};
  };
  new Function('module','require','process','loadEnv','defineConfig','fileProviderModule','emailProviderModules','companyCreditExtension','bankTransferExtension','dashboardIntegrations',body)(module,requireDashboard,{env:{COMMERCE_MODE:'invalid',MANTA_PROFILE:'b2c',MANTA_APPROVALS:'true'},cwd:()=>backend},()=>{},value=>value,()=>({resolve:'file'}),()=>[],credit,bank,dashboardIntegrations);
  const resolved=module.exports;
  assert.equal(resolved.projectConfig.sessionOptions.name,mode==='b2b'?'manta_b2b_admin':'manta_mixed_admin');
  // One merchant edit of Core's mode also changes the derived cookie boundary.
  const editedBody=stripTypeScriptTypes(config.replace(/^import .* from ".*"\n/gm,'').replace(/mode: "(?:mixed|b2b_only)" as const/,'mode: "b2b_only" as const'));
  const edited={exports:{}};
  new Function('module','require','process','loadEnv','defineConfig','fileProviderModule','emailProviderModules','companyCreditExtension','bankTransferExtension','dashboardIntegrations',editedBody)(edited,requireDashboard,{env:{},cwd:()=>backend},()=>{},value=>value,()=>({resolve:'file'}),()=>[],credit,bank,dashboardIntegrations);
  assert.equal(edited.exports.projectConfig.sessionOptions.name,'manta_b2b_admin');
  assert.equal(dashboardCalls.length,2);
  assert.equal(resolved.plugins[0].options.commerce.mode,mode==='b2b'?'b2b_only':'mixed');
  assert.deepEqual(resolved.plugins[0].options.extensions,[]);
  assert.equal(resolved.plugins.length,1);
  const payments=resolved.modules.filter(value=>value.resolve==='@medusajs/medusa/payment');
  assert.equal(payments.length,0);
  assert.equal(config.includes('@mantajs/bank-transfer'),false);
  assert.equal(config.includes('companyCreditExtension'),false);
  assert.equal(config.includes('bankTransferExtension'),false);
  {
   assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(backend,'package.json'))).dependencies).filter(k=>k.startsWith('@mantajs/')).sort(),['@mantajs/core','@mantajs/dashboard']);
   const initial=await readFile(path.join(backend,'src/migration-scripts/initial-data-seed.ts'),'utf8');
   assert.match(initial,/pp_system_default/);
   assert.doesNotMatch(initial,/pp_bank-transfer|registeredProviders/);
   assert.doesNotMatch(await readFile(path.join(backend,'src/lib/addon-capabilities.ts'),'utf8'),/@mantajs\/bank-transfer/);
   assert.match(await readFile(path.join(backend,'src/lib/demo-commerce-seed.ts'),'utf8'),/assertDemoCommerceSeedAllowed/);
   assert.match(await readFile(path.join(backend,'src/scripts/seed-starter-demo.ts'),'utf8'),/seedDemoPricesRuntime/);
   const middlewares=await readFile(path.join(backend,'src/api/middlewares.ts'),'utf8');
   assert.doesNotMatch(middlewares,/registerBankTransfer|registerDocumentCommerce|bank-transfers|admin\/manta\/documents/);
   const policy=await readFile(path.join(backend,'src/api/middlewares/commerce-policy.ts'),'utf8');
   assert.doesNotMatch(policy,/registerBankTransfer|bank-transfer/);
   const seed=await readFile(path.join(backend,'src/lib/demo-commerce-seed-runtime.ts'),'utf8');
   assert.doesNotMatch(seed,/@mantajs\/|companyCredit|purchase_rules|bank_transfer/);
  }
  const env=await readFile(path.join(backend,'.env'),'utf8');
  assert.doesNotMatch(env,/MANTA_PROFILE|COMMERCE_MODE|MANTA_COMPOSITION|MANTA_DASHBOARD|MANTA_LISTS|MANTA_APPROVALS|MANTA_PURCHASE_RULES|MANTA_COMPANY_CREDIT|MANTA_BANK_TRANSFER|MANTA_DOCUMENTS/);
  const next=await readFile(path.join(dest,'apps/storefront/next.config.ts'),'utf8');
  const frontend=new Function('withManta',next.replace('export default','return'))(value=>value).manta;
  assert.equal(frontend.commerce.mode,mode==='b2b'?'b2b_only':'mixed');
  assert.deepEqual(frontend.plugins,[]);
  await assert.rejects(readFile(path.join(dest,'apps/storefront/storefront.config.mjs')),{code:'ENOENT'});
 } finally {await rm(cwd,{recursive:true,force:true});}
});

test('seed and setup consume static composition without restoring legacy authorities',async()=>{
 const seed=await readFile(new URL('../application/apps/backend/src/scripts/seed-starter-demo.ts',import.meta.url),'utf8');
 assert.doesNotMatch(seed,/COMMERCE_MODE|initializeStarterCommerceMode|writeCommerceMode|createCommerceSettings|updateCommerceSettings/);
});

test('setup replay strips obsolete composition env and preserves both configuration files',async t=>{
 const {setup}=await import('../application/scripts/setup.mjs');
 const {readFileSync,writeFileSync}=await import('node:fs');
 const cwd=await mkdtemp(path.join(os.tmpdir(),'manta-setup-static-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const backend=path.join(cwd,'apps/backend');await mkdir(backend,{recursive:true});
 await writeFile(path.join(cwd,'manta.project.json'),JSON.stringify({mode:'b2b',adminEmail:'admin@example.test',storefront:false}));
 await writeFile(path.join(backend,'.env'),'DATABASE_URL=postgres://localhost/disposable\nMANTA_PROFILE=mixed\nCOMMERCE_MODE=mixed\nMANTA_APPROVALS=true\n');
 await writeFile(path.join(backend,'medusa-config.ts'),'merchant edited static composition');
 const calls=[];
 const run=(_binary,args,{env})=>{
  calls.push(env);
  if(args[1]?.endsWith('reconcile-admin-access.ts')){
   const request=JSON.parse(readFileSync(env.MANTA_ADMIN_ACCESS_INPUT,'utf8'));
   writeFileSync(path.join(backend,'.starter/admin-access.json'),JSON.stringify({version:1,requestId:request.requestId,email:request.email,kind:'login',url:'http://localhost:9000/app/login'}));
  }
 };
 setup({rootDir:cwd,environment:{},run});setup({rootDir:cwd,environment:{},run});
 assert.ok(calls.length===10);
 for(const env of calls)for(const key of ['MANTA_PROFILE','COMMERCE_MODE','MANTA_APPROVALS'])assert.equal(Object.hasOwn(env,key),false);
 assert.equal(await readFile(path.join(backend,'medusa-config.ts'),'utf8'),'merchant edited static composition');
});

test('custom templates containing a generated .manta manifest are refused',async t=>{
 const cwd=await mkdtemp(path.join(os.tmpdir(),'manta-generated-template-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 await cp(application,cwd,{recursive:true});await mkdir(path.join(cwd,'.manta'));
 await writeFile(path.join(cwd,'.manta/manifest.json'),'{}');
 await assert.rejects(checkTemplate(cwd,{storefront:false}),/runtime files/);
});
