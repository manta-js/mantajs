import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { adaptCoreDraftCustomerActions } from './adapt-core-draft-customer-actions.mjs'
const source = await readFile(new URL('../packages/core/src/admin/commerce/draft-source.mjs', import.meta.url), 'utf8')
const begin = source.indexOf('var Header = () => {', source.indexOf('// src/admin/components/draft-orders/customer-section.tsx'))
const end = source.indexOf('var ID$1 = ({ order }) => {', begin)
const adapted = adaptCoreDraftCustomerActions(source)
const adaptedEnd = adapted.indexOf('var ID$1 = ({ order }) => {', begin)
const render = (canEdit) => {
  const jsx = (type, props) => ({ type, ...props })
  const permissions = []
  const tree = runInNewContext(`${adapted.slice(begin, adaptedEnd)}\nHeader()`, {
    jsx, jsxs: jsx, Heading: 'Heading', ActionMenu: 'ActionMenu', FlyingBox: 'FlyingBox', Envelope: 'Envelope',
    EDIT_DRAFT_ORDER_PERMISSIONS: ['draft_order:update'],
    usePermissions: () => ({ hasAllPermissions: (requested) => { permissions.push(...requested); return canEdit } }),
  })
  return { tree, permissions }
}
test('native Customer header keeps only Company draft shipping and email actions', () => {
  const { tree, permissions } = render(true)
  const menu = tree.children.find(child => child?.type === 'ActionMenu')
  assert.deepEqual(Array.from(menu.groups, group => Array.from(group.actions, action => [action.label, action.to])).flat(), [
    ['Edit shipping address', 'shipping-address'], ['Edit email', 'email'],
  ])
  assert.deepEqual(permissions, ['draft_order:update'])
})
test('native edit permission still hides all Customer edit actions', () => {
  assert.equal(render(false).tree.children.some(child => child?.type === 'ActionMenu'), false)
})
test('only the uniquely bounded native Customer Header is changed', () => {
  assert.equal(adapted.slice(0, begin), source.slice(0, begin))
  assert.equal(adapted.slice(adaptedEnd), source.slice(end))
  assert.throws(() => adaptCoreDraftCustomerActions(adapted), /changed; review native source/)
})
test('native source drift fails closed', () => {
  for (const changed of [
    source.replace('// src/admin/components/draft-orders/customer-section.tsx', '// changed'),
    source.replace('to: "billing-address",', 'to: "new-billing-address",'),
    source + '\n// src/admin/components/draft-orders/customer-section.tsx\n',
  ]) assert.throws(() => adaptCoreDraftCustomerActions(changed), /changed; review native source/)
})
