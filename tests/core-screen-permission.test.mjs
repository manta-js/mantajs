import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import vm from 'node:vm'
const require=createRequire(import.meta.url)
const React=require('react')
const esbuild=require('esbuild')
async function loadPage(handle) {
 let load
 const Guard=()=>null
 const root=fileURLToPath(new URL('../',import.meta.url))
 const built=await esbuild.build({entryPoints:[root+'packages/b2b-core/src/admin/commerce/screen.tsx'],bundle:true,format:'cjs',platform:'node',packages:'external',jsx:'automatic',write:false,plugins:[{name:'native-screen-contract',setup(b){b.onLoad({filter:/\/screens\.js$/},()=>({contents:`export const queryClient={}; export const screens={ draftCreate:{Component:()=>null,handle:${JSON.stringify(handle)}} };`,loader:'js'}))}}]})
 const module={exports:{}}
 vm.runInNewContext(built.outputFiles[0].text,{module,exports:module.exports,require:name=>{
  if(name==='react')return {...React,lazy:fn=>{load=fn;return()=>null}}
  if(name==='@medusajs/ui')return {Skeleton:()=>null}
  if(name==='@tanstack/react-query')return {QueryClientProvider:()=>null}
  if(name==='@medusajs/dashboard/hooks')return {PermissionGuard:Guard}
  return require(name)
 }})
 module.exports.commerceScreen('draftCreate')
 const loaded=await load();const page=loaded.default();const boundary=page.props.children
 return {boundary, Guard}
}
test('Core page forwards native permissions with ALL semantics by default', async()=> {
 const {boundary, Guard}=await loadPage({permissions:['order:create','customer:read']})
 assert.equal(boundary.props.requireAll,true)
 assert.equal(boundary.type,Guard,'route permissions must be checked by the host native PermissionGuard')
 assert.deepEqual([...boundary.props.permissions],['order:create','customer:read'])
})

test('Core page renders a native screen without route requirements', async()=> {
 const {boundary,Guard}=await loadPage({})
 assert.notEqual(boundary.type,Guard)
})
test('Core page preserves explicit ANY route semantics', async()=> {
 const {boundary}=await loadPage({permissions:['order:read','order:update'],requireAll:false})
 assert.equal(boundary.props.requireAll,false)
})
