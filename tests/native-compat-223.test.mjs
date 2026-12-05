import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.NATIVE_COMPAT_ROOT;
const source = (pkg, path) => readFileSync(resolve(root, pkg, path), 'utf8');

test('only exact 2.23.1 patches are active and packaged copies agree', () => {
  const names = readdirSync(resolve(repo, 'patches')).filter(n => n.endsWith('.patch')).sort();
  assert.deepEqual(names, ['@medusajs+core-flows+2.23.1.patch', '@medusajs+medusa+2.23.1.patch']);
  for (const name of names) assert.equal(readFileSync(resolve(repo, 'patches', name), 'utf8'), readFileSync(resolve(repo, 'packages/core/compat', name), 'utf8'));
});

for (const [name, path, expression, setup] of [
  ['shipping', 'cart/workflows/list-shipping-options-for-cart.js', /customer: ([^\n]+),/, 'cart'],
  ['quantity', 'cart/workflows/update-line-item-in-cart.js', /customer: ([^\n]+),/, 'data.cart'],
]) test(`${name} pricing Customer projection wins; personal Customer remains fallback`, { skip: !root }, () => {
  const code = source('core-flows', 'dist/' + path).match(expression)[1];
  const personal = { id: 'personal' }, company = { id: 'personal', company_id: 'company-a' };
  for (const projected of [company, undefined, null]) {
    const context = setup === 'cart' ? { cart: { customer: personal }, setPricingContextResult: { customer: projected } } : { data: { cart: { customer: personal }, setPricingContextResult: { customer: projected } } };
    assert.equal(vm.runInNewContext(code, context), projected ?? personal);
  }
});

test('order variant query loads physical profile and invalidates changed links', { skip: !root }, () => {
  const exports = {}; vm.runInNewContext(source('core-flows', 'dist/order/utils/fields.js'), { exports });
  assert.ok(exports.productVariantsFields.includes('product.shipping_profile.id'));
  assert.ok(exports.productVariantsCacheTags.includes('LinkProductShippingProfile:list:*'));
});

test('native dismiss DELETE dispatches receive-return workflow with unchanged identifiers', { skip: !root }, async () => {
  const exports = {}, calls = [];
  const workflows = new Proxy({}, { get: (_, name) => () => ({ run: async input => { calls.push({ name, ...input }); return { result: 'preview' }; } }) });
  vm.runInNewContext(source('medusa', 'dist/api/admin/returns/[id]/dismiss-items/[action_id]/route.js'), { exports, require: name => name === '@medusajs/core-flows' ? workflows : { ContainerRegistrationKeys: { REMOTE_QUERY: 'query' }, remoteQueryObjectFromString: x => x } });
  let response;
  await exports.DELETE({ params: { id: 'ret_1', action_id: 'act_1' }, scope: { resolve: () => async () => ['return'] }, queryConfig: { fields: [] } }, { json: value => { response = value; } });
  assert.equal(calls[0].name, 'removeItemReceiveReturnActionWorkflow');
  assert.equal(calls[0].input.return_id, 'ret_1'); assert.equal(calls[0].input.action_id, 'act_1');
  assert.equal(response.order_preview, 'preview');
});

test('published Draft Order 2.23.1 has both declared Admin assets without restoration', { skip: !root }, () => {
  const manifest = JSON.parse(source('draft-order', 'package.json'));
  assert.equal(manifest.version, '2.23.1');
  for (const kind of ['import', 'require']) assert.ok(existsSync(resolve(root, 'draft-order', manifest.exports['./admin'][kind])));
});
