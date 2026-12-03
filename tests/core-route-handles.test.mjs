import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import vm from 'node:vm'
const require=createRequire(import.meta.url), esbuild=require('esbuild'), React=require('react')
test('native Draft detail permissions are synchronous before its lazy component or loader executes',async()=>{
 let loaded=false
 const root=fileURLToPath(new URL('../',import.meta.url))
 const built=await esbuild.build({entryPoints:[root+'packages/b2b-core/src/admin/commerce/screen.tsx'],bundle:true,format:'cjs',platform:'node',packages:'external',jsx:'automatic',write:false,plugins:[{name:'no-screen-evaluation',setup(b){b.onLoad({filter:/\/screens\.js$/},()=>({contents:'throw new Error("UI snapshot must stay lazy"); export const screens={}; export const queryClient={};',loader:'js'}))}}]})
 const module={exports:{}}
 vm.runInNewContext(built.outputFiles[0].text,{module,exports:module.exports,require:name=>{
  if(name==='react')return {...React,lazy:()=>()=>{loaded=true}}
  if(name==='@medusajs/ui')return {Skeleton:()=>null}
  if(name==='@tanstack/react-query')return {QueryClientProvider:()=>null}
  if(name==='@medusajs/dashboard/hooks')return {PermissionGuard:()=>null}
  return require(name)
 }})
 const detail=module.exports.commerceDetail('draftDetail')
 assert.deepEqual([...detail.handle.permissions],['order:read'])
 assert.equal(detail.handle.requireAll,true)
 assert.equal(typeof detail.handle.breadcrumb,'function')
 assert.deepEqual([...module.exports.commerceScreen('draftItems').handle.permissions],['order:read','order:update'])
 assert.equal(loaded,false)
})
