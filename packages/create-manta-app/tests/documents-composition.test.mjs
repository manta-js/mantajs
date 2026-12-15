import test from 'node:test'
import assert from 'node:assert/strict'
import {selectedVersions,versions} from '../src/project.mjs'
test('the complete starter selects the compatible Documents candidate',()=>{
 assert.equal(selectedVersions({composition:'all'}).documents,versions.core)
})
test('Core-only does not acquire a Documents dependency',()=>{
 assert.ok(!Object.hasOwn(selectedVersions({composition:'core'}),'documents'))
})

import {mkdtemp,mkdir,writeFile,access,rm} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {pruneApplicationIntegrations} from '../src/project.mjs'
test('Core-only removes Documents routes and imports but preserves the generic application adapter',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'manta-optional-documents-'))
 const backend=path.join(dir,'apps/backend')
 const paths=['src/documents/demo-line-sheet.ts','src/documents/demo-packing-slip.ts','src/lib/demo-documents.ts','src/lib/demo-documents-middleware.ts','src/admin/widgets/order-documents.tsx','src/admin/components/order-documents-summary.tsx','src/admin/components/order-documents-table.tsx','src/lib/admin-order-documents.ts','src/api/admin/b2b/orders/[order_id]/documents/route.ts','src/api/admin/b2b/orders/[order_id]/documents/[document_id]/download/route.ts','src/api/admin/b2b/orders/[order_id]/fulfillments/[fulfillment_id]/packing-slip/route.ts','tests/demo-admin-order-documents.test.mjs','src/api/store/b2b/companies/[company_id]/documents/route.ts','src/api/admin/orders/[order_id]/documents/route.ts','src/api/admin/orders/[order_id]/fulfillments/[fulfillment_id]/packing-slip/route.ts','tests/demo-documents.test.mjs','tests/demo-documents-express.test.mjs','tests/demo-order-documents.test.mjs','src/api/store/b2b/companies/[company_id]/orders/[order_id]/documents/route.ts','src/api/store/b2b/companies/[company_id]/orders/[order_id]/documents/[document_id]/download/route.ts']
 try{
  for(const name of [...paths,'src/lib/application-middlewares.ts']){const target=path.join(backend,name);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,'optional integration fixture')}
  await pruneApplicationIntegrations(dir,{composition:'all'})
  for(const name of paths)await access(path.join(backend,name))
  await pruneApplicationIntegrations(dir,{composition:'core'})
  for(const name of paths)await assert.rejects(access(path.join(backend,name)),{code:'ENOENT'})
  await access(path.join(backend,'src/lib/application-middlewares.ts'))
 }finally{await rm(dir,{recursive:true,force:true})}
})
