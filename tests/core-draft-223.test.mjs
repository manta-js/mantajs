import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {adaptCoreDraftSource, rewriteCoreDraftHooks, assertCoreDashboardHooks} from '../scripts/adapt-core-draft-order.mjs'
const source = await readFile(process.env.CORE_DRAFT_INPUT || new URL('../packages/b2b-dashboard/src/extensions/draft-order/admin.mjs', import.meta.url), 'utf8')
test('Core wraps Company columns and creation while retaining native permission checks and metadata', () => {
 const out=adaptCoreDraftSource(source)
 assert.match(out,/useSpaceDraftColumns\(useColumns\$1\(\)\)/)
 assert.match(out,/useSpaceDraftCreatePage\(Create\)/)
 for (const token of ['PermissionGuard','usePermissions','hasAllPermissions','permissions:'])
  assert.equal(out.split(token).length,source.split(token).length, token)
})
test('Core generator keeps public native permission hooks external and owns only its space hooks', () => {
 const out=rewriteCoreDraftHooks(adaptCoreDraftSource(source),'/native','/core')
 assert.match(out,/import \{ usePermissions, PermissionGuard \} from "@medusajs\/dashboard\/hooks"/)
 assert.doesNotThrow(()=>assertCoreDashboardHooks(out))
 assert.throws(()=>assertCoreDashboardHooks('import { useCommerceSpace } from "@medusajs/dashboard/hooks";'),/fork-only/)
})
test('changed native Core insertion points fail closed', () => {
 assert.throws(()=>adaptCoreDraftSource(source.replace('const columns = useColumns$1();','const columns = unknownColumns();')),/columns/)
})
