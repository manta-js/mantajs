import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {readCommercePermissions} from '../scripts/core-commerce-permissions.mjs'
function fixture(run) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'core-permission-data-'))
 try {
  const dir=path.join(root,'src/routes/test');fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'index.ts'),'export {handle} from "./metadata";')
  fs.writeFileSync(path.join(dir,'constants.ts'),'export const READ = ["order:read"] as const;')
  fs.writeFileSync(path.join(dir,'metadata.ts'),'import {READ} from "./constants"; throw new Error("UI must not run"); export const handle={permissions:[...READ,"order:update"], requireAll:false};')
  fs.writeFileSync(path.join(root,'draft.mjs'),'const PERMS=["order:read"]; const handle={permissions:PERMS}; const plugin={routes:[{Component:Page,path:"/draft",handle}]};')
  run(root,()=>readCommercePermissions({dashboardRoot:root,draftSource:path.join(root,'draft.mjs'),entries:{page:'test'},draftScreens:{detail:'/draft'}}))
 } finally {fs.rmSync(root,{recursive:true,force:true})}
}
test('native permission data follows reexports/constants/spreads without executing UI and retains ANY',()=>fixture((_root,read)=>{
 assert.deepEqual(read(),{page:{permissions:['order:read','order:update'],requireAll:false},detail:{permissions:['order:read'],requireAll:true}})
}))
test('an unguarded native handle remains empty',()=>fixture((root,read)=>{
 fs.writeFileSync(path.join(root,'src/routes/test/metadata.ts'),'export const handle={breadcrumb:()=>"Label"};')
 assert.deepEqual(read().page,{})
}))
test('computed runtime native permissions fail closed instead of silently dropping a guard',()=>fixture((root,read)=>{
 fs.writeFileSync(path.join(root,'src/routes/test/metadata.ts'),'export const handle={permissions:computePermissions()};')
 assert.throws(read,/Non-declarative/)
}))
