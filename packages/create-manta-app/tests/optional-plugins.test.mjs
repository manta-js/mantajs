import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {selectedVersions,bundleLocks} from '../src/project.mjs'
import {renderBackendConfig,renderStorefrontConfig} from '../src/static-configuration.mjs'
const template = readFileSync(new URL('../application/apps/backend/medusa-config.ts',import.meta.url),'utf8')
const front='/* BEGIN MANTA CONFIG */ /* END MANTA CONFIG */'
for(const composition of ['core','sales-desk','approvals','sales-desk-approvals'])for(const stripe of [false,true])test(composition+' stripe='+stripe,()=>{
  const options={composition,stripe}
  const cfg=renderBackendConfig(template,options)
  assert.equal(renderBackendConfig(cfg,options),cfg)
  const next=renderStorefrontConfig(front,options)
  const packages=selectedVersions(options)
  assert.equal(cfg.includes('createApprovalsExtension()'),composition.includes('approvals'))
  assert.equal(cfg.includes('payment-stripe'),stripe)
  for(const name of ['sales-proposals','approvals']){
    const enabled=composition.includes(name==='approvals'?name:'sales-desk')
    assert.equal(cfg.includes('@mantajs/'+name+'"'),enabled)
    assert.equal(next.includes('"'+name+'"'),enabled)
    assert.equal(Object.hasOwn(packages,name),enabled)
  }
  assert.doesNotMatch(next,/STRIPE_API_KEY|WEBHOOK_SECRET/)
})
test('suite builds eight distinct locks per starter',()=>{
  assert.equal(new Set(bundleLocks('forge','sales-desk-approvals').map(x=>x.filename)).size,8)
})
test('unattended configuration and invalid selections',()=>{
  const cli=(...args)=>spawnSync(process.execPath,['bin/create-manta-app.mjs','cli-dry','--yes','--dry-run',...args],{encoding:'utf8'})
  const result=cli('--composition','sales-proposals,approvals','--stripe')
  assert.equal(result.status,0,result.stderr)
  assert.equal(cli().stdout,result.stdout)
  assert.doesNotMatch(cli('--composition','core','--no-stripe').stdout,/Sales Proposal|Approvals|Stripe/)
  assert.match(result.stdout,/Sales Proposal.*Approvals/)
  assert.match(result.stdout,/Stripe/)
  assert.notEqual(cli('--stripe','--no-stripe').status,0)
})
import {stripeSettings} from '../src/plugins.mjs'
import {projectEnvironment} from '../src/process.mjs'
import {writeStorefrontEnv} from '../application/scripts/setup.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('Stripe test credentials stay scoped to the selected backend and public key', t=>{
 const options={stripe:true,install:true}
 const env={STRIPE_API_KEY:'sk_test_example',STRIPE_WEBHOOK_SECRET:'whsec_example',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_test_example'}
 assert.deepEqual(stripeSettings({stripe:false},env),{})
 assert.deepEqual(projectEnvironment(env),{})
 assert.throws(()=>stripeSettings(options,{...env,STRIPE_API_KEY:'sk_live_example'}),/test mode/)
 assert.deepEqual(Object.values(stripeSettings(options,{})),['','',''])
 assert.throws(()=>stripeSettings(options,{STRIPE_API_KEY:env.STRIPE_API_KEY}),/STRIPE_WEBHOOK_SECRET/)
 assert.deepEqual(stripeSettings(options,env),env)
 assert.ok(!('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY' in stripeSettings({...options,storefront:false},env)))
 const dir=mkdtempSync(join(tmpdir(),'manta-keys-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'.env.local')
 writeStorefrontEnv(options,{publishable_key:'pk_medusa',region_id:'reg',sales_channel_id:'sc'},{file,env})
 const output=readFileSync(file,'utf8')
 assert.match(output,/pk_test_example/)
 assert.doesNotMatch(output,/sk_test|whsec|STRIPE_API_KEY/)
})
