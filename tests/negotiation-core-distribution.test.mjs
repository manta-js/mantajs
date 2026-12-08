import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const json = path => JSON.parse(readFileSync(path, 'utf8'));
test('Core ships the negotiation service and migrations without an extra plugin', () => {
  const core = json('packages/core/package.json');
  assert.equal(core.version, '1.0.5');
  assert.ok(core.exports['./negotiation']);
  for (const module of ['b2b-proposition-management','b2b-offer-delivery']) {
    assert.ok(existsSync(`packages/core/src/modules/${module}/index.ts`));
    assert.ok(existsSync(`packages/core/src/modules/${module}/migrations`));
  }
});
test('the business plugins require only Core, not a second negotiation installation', () => {
  for (const plugin of ['quotation','sales-proposals']) {
    const manifest = json(`packages/${plugin}/package.json`);
    assert.equal(manifest.name, `@mantajs/${plugin}`);
    assert.equal(manifest.peerDependencies['@mantajs/core'], '^1.0.4');
    assert.ok(!manifest.dependencies?.['@b2b/proposition-management']);
  }
});
