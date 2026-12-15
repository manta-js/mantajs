import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,access,rm} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {pathToFileURL} from 'node:url'
import {pruneApplicationIntegrations} from '../src/project.mjs'

for (const composition of ['all','core']) test(`generated ${composition} application includes only its installed payment adapter`,async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'manta-payment-composition-'))
 const backend=path.join(dir,'apps/backend')
 const integration='integrations/admin/bank-transfer-payments.tsx'
 const source=path.join(backend,integration)
 const compositionFile=path.join(backend,'admin-composition.mjs')
 try{
  await mkdir(path.dirname(source),{recursive:true})
  await writeFile(source,'import {OrderBankTransfer} from "@mantajs/bank-transfer/ui"')
  const helper=path.join(backend,'integrations/admin/bank-transfer-payment-presentation.ts')
  await writeFile(helper,'export const presentation = {}')
  await writeFile(path.join(backend,'admin-composition.ts'),`export const dashboardIntegrations = {orderPaymentsAdapter:'./${integration}'}\n`)
  await pruneApplicationIntegrations(dir,{composition})
  // The generated config is plain static JavaScript, with no package loading.
  await writeFile(compositionFile,await readFile(path.join(backend,'admin-composition.ts')))
  const {dashboardIntegrations}=await import(pathToFileURL(compositionFile).href)
  if(composition==='core'){
   await assert.rejects(access(source),{code:'ENOENT'})
   await assert.rejects(access(helper),{code:'ENOENT'})
   assert.deepEqual(dashboardIntegrations,{})
  }else{
   await access(source)
   await access(helper)
   assert.equal(dashboardIntegrations.orderPaymentsAdapter,'./'+integration)
  }
 }finally{await rm(dir,{recursive:true,force:true})}
})
