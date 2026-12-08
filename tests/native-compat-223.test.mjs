import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
// Resolve the graph actually used by this checkout; missing native dependencies
// fail qualification instead of silently skipping the upstream contracts.
function packageRoot(pkg) {
  const name = `@medusajs/${pkg}`;
  // Some native packages intentionally do not export package.json.
  let entry;
  for (const specifier of [`${name}/package.json`, name, `${name}/admin`]) {
    try { entry = require.resolve(specifier); break; }
    catch (error) {
      if (!['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND'].includes(error.code)) throw error;
    }
  }
  assert.ok(entry, `No exported native entry can be resolved for ${name}`);
  let directory = dirname(entry);
  for (;;) {
    const manifest = resolve(directory, 'package.json');
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === name) return directory;
    const parent = dirname(directory);
    assert.notEqual(parent, directory, `Cannot locate installed manifest for ${name}`);
    directory = parent;
  }
}
const source = (pkg, path) => readFileSync(resolve(packageRoot(pkg), path), 'utf8');
const json = file => JSON.parse(readFileSync(file, 'utf8'));

test('Core uses exact native Medusa peers without installing or packaging native patches', () => {
  const root = json(resolve(repo, 'package.json'));
  const core = json(resolve(repo, 'packages/core/package.json'));
  assert.equal(existsSync(resolve(repo, 'patches')), false);
  assert.equal(existsSync(resolve(repo, 'packages/core/compat')), false);
  assert.ok(!core.files.some(file => /(?:^|\/)(?:compat|patches)(?:\/|$)/.test(file)));
  for (const manifest of [root, core]) {
    assert.equal(manifest.scripts?.postinstall, undefined);
    for (const script of Object.values(manifest.scripts ?? {})) assert.doesNotMatch(script, /patch-package|apply-compat|apply-patches/);
  }
  for (const pkg of ['framework', 'medusa', 'admin-sdk', 'dashboard', 'draft-order']) {
    assert.equal(core.peerDependencies[`@medusajs/${pkg}`], '2.23.1', pkg);
    assert.equal(json(resolve(packageRoot(pkg), 'package.json')).version, '2.23.1', pkg);
  }
  assert.equal(json(resolve(packageRoot('core-flows'), 'package.json')).version, '2.23.1');
});

// Native pricing continues to receive its native Customer. Company-specific
// pricing/shipping is implemented and tested in Core, without rewriting upstream.
for (const [name, path, setup] of [
  ['shipping', 'cart/workflows/list-shipping-options-for-cart.js', 'cart'],
  ['quantity', 'cart/workflows/update-line-item-in-cart.js', 'data.cart'],
]) test(`native ${name} workflow retains its Customer without a compatibility patch`, () => {
  const match = source('core-flows', 'dist/' + path).match(/customer: ([^\n]+),/);
  assert.ok(match, 'Native customer input must remain inspectable');
  const personal = { id: 'personal' }, company = { id: 'personal', company_id: 'company-a' };
  const context = setup === 'cart' ? { cart: { customer: personal }, setPricingContextResult: { customer: company } } : { data: { cart: { customer: personal }, setPricingContextResult: { customer: company } } };
  assert.equal(vm.runInNewContext(match[1], context), personal);
});

test('native order variant query loads physical profile and invalidates changed links', () => {
  const exports = {}; vm.runInNewContext(source('core-flows', 'dist/order/utils/fields.js'), { exports });
  assert.ok(exports.productVariantsFields.includes('product.shipping_profile.id'));
  assert.ok(exports.productVariantsCacheTags.includes('LinkProductShippingProfile:list:*'));
});

test('unmodified native dismiss DELETE retains upstream workflow and identifiers', async () => {
  const exports = {}, calls = [];
  const workflows = new Proxy({}, { get: (_, name) => () => ({ run: async input => { calls.push({ name, ...input }); return { result: 'preview' }; } }) });
  vm.runInNewContext(source('medusa', 'dist/api/admin/returns/[id]/dismiss-items/[action_id]/route.js'), { exports, require: name => name === '@medusajs/core-flows' ? workflows : { ContainerRegistrationKeys: { REMOTE_QUERY: 'query' }, remoteQueryObjectFromString: x => x } });
  let response;
  await exports.DELETE({ params: { id: 'ret_1', action_id: 'act_1' }, scope: { resolve: () => async () => ['return'] }, queryConfig: { fields: [] } }, { json: value => { response = value; } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'removeItemReturnActionWorkflow');
  assert.equal(calls[0].input.return_id, 'ret_1'); assert.equal(calls[0].input.action_id, 'act_1');
  assert.equal(response.order_preview, 'preview');
});

test('published native Draft Order assets exist and match the pinned upstream input', () => {
  const manifest = JSON.parse(source('draft-order', 'package.json'));
  assert.equal(manifest.version, '2.23.1');
  for (const kind of ['import', 'require']) assert.ok(existsSync(resolve(packageRoot('draft-order'), manifest.exports['./admin'][kind])));
  const { upstream } = json(resolve(repo, 'packages/core/upstream/draft-order-2.23.1.json'));
  assert.equal(upstream.name, manifest.name);
  assert.equal(upstream.version, manifest.version);
  const native = readFileSync(resolve(packageRoot('draft-order'), upstream.entry));
  assert.equal(createHash('sha256').update(native).digest('hex'), upstream.sha256);
});
