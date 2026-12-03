import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const source = await readFile(new URL('../packages/b2b-core/src/admin/commerce/screens.js',import.meta.url),'utf8')
test('generated Core screens use the host native permission context', () => {
 assert.ok(!source.includes('usePermissions must be used within a PermissionsProvider'),'a private permission hook would read a different context from the host')
 assert.ok(!/var PermissionsContext\s*=/.test(source),'Core must not create another permission context')
 assert.ok(source.includes('from "@medusajs/dashboard/hooks"'),'public native permission exports stay external')
})

test('commercial native editor retains host permission hooks and forbids bound-draft deletion', async () => {
 const commercial=await readFile(new URL('../packages/b2b-proposition-management/src/admin/commerce/screens.js',import.meta.url),'utf8')
 assert.match(commercial,/Native Medusa2\.23\.1 MIT draft screens/)
 assert.match(commercial,/import \{[^}]*usePermissions[^}]*\} from "@medusajs\/dashboard\/hooks"/)
 assert.match(commercial,/import \{[^}]*PermissionGuard[^}]*\} from "@medusajs\/dashboard\/hooks"/)
 assert.ok(!commercial.includes('usePermissions must be used within a PermissionsProvider'))
 assert.match(commercial,/canDelete = false;/)
})
