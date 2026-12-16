import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {mkdtemp,rm} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {selectedVersions,versions,lockName,assertNoExtensions,coreBackendManifest,validateCompositionLock} from '../src/project.mjs'

test('Core and Dashboard are the entire distribution, including both backend-only variants',()=>{
  assert.deepEqual(Object.keys(versions).sort(),['core','dashboard'])
  for(const starter of ['manta','forge'])for(const storefront of [true,false]){
    assert.deepEqual(selectedVersions({starter,storefront}),versions)
    assert.equal(lockName({starter,storefront}),starter+(storefront?'':'-backend')+'.json')
  }
  assert.throws(()=>selectedVersions({composition:'all'}),/composition/i)
})
test('ordinary CLI selects Core and rejects the former full composition before any setup',async t=>{
  const cwd=await mkdtemp(path.join(tmpdir(),'manta-core-'))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const cli=(...extra)=>spawnSync(process.execPath,[fileURLToPath(new URL('../bin/create-manta-app.mjs',import.meta.url)),'shop','--yes','--database','docker','--dry-run',...extra],{cwd,encoding:'utf8',env:{...process.env,DATABASE_URL:'',REDIS_URL:''},timeout:15000})
  const ordinary=cli()
  assert.equal(ordinary.status,0,ordinary.stderr)
  assert.match(ordinary.stdout,/Dashboard \+ Core: included/)
  assert.doesNotMatch(ordinary.stdout,/Quotation|Bank Transfer|Company Credit|Documents/)
  const all=cli('--composition','all')
  assert.equal(all.status,1,all.stderr)
  assert.match(all.stderr,/composition/i)
})

test('stale manifests and nested locks cannot bring optional Manta packages back',()=>{
  const old={dependencies:{'@mantajs/quotation':'1',native:'1'},optionalDependencies:{'@mantajs/documents':'1'}}
  assert.throws(()=>assertNoExtensions(old),/backend workspace/)
  assert.throws(()=>assertNoExtensions({devDependencies:{alias:'npm:@mantajs/documents@1'}}),/backend workspace/)
  const clean=coreBackendManifest(old)
  assert.deepEqual(clean.dependencies,{native:'1','@mantajs/core':versions.core,'@mantajs/dashboard':versions.dashboard})
  assert.deepEqual(clean.optionalDependencies,{})
  for(const entry of [{name:'@mantajs/documents'},{optionalDependencies:{alias:'npm:@mantajs/lists@1'}}]){
    assert.throws(()=>validateCompositionLock({manta:{compositionSchema:2},packages:{'node_modules/alias':entry}},{}),/omitted/)
  }
  assert.throws(()=>validateCompositionLock({manta:{compositionSchema:2},packages:{'apps/backend/node_modules/@mantajs/quotation':{}}},{}),/omitted/)
})
