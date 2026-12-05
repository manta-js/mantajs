import assert from 'node:assert/strict';
export async function purchaseMinimums(s) {
  const { admin, store, c, carts, scenario } = s;
  const path = '/admin/b2b/purchase-rules';
  const source = await s.cart();
  async function write(scope, scope_id, amount) {
    const current = await admin(`${path}?scope=${scope}&scope_id=${scope_id}&currency_code=eur`);
    const expected_version = current.policy?.version ?? 0;
    const data = await admin(path, 'POST', { scope, scope_id, currency_code: 'eur', amount, expected_version,
      reason: 'Synthetic suite qualification', request_key: `suite:${source.id}:${scope}:${expected_version}` });
    assert.equal(data.policy.version, expected_version + 1);
  }
  s.writeMinimum = write;
  const minimum = async () => (await store(`${carts}/${source.id}/purchase-rules`)).minimum;
  await scenario('Purchase three levels exact major units, zero disables and null inherits', async () => {
    await write('shop', 'default', '999999.001');
    let value = await minimum();
    assert.equal(value.source, 'shop'); assert.equal(value.minimum_amount, '999999.001'); assert.equal(value.allowed, false);
    await store(`${carts}/${source.id}/payment-sessions`, 'POST', { provider_id: 'pp_system_default' });
    const denied = await store(`${carts}/${source.id}/complete`, 'POST', {}, 403);
    assert.match(JSON.stringify(denied), /minimum|purchase_minimum/i, 'Company checkout refuses the minimum itself');
    assert.equal(value.basis, 'merchandise_after_discounts_excluding_tax_shipping');
    assert.equal(Number(value.merchandise_amount), Number(source.item_total) - Number(source.item_tax_total));
    await write('company', c, '888888.001');
    value = await minimum(); assert.equal(value.source, 'company'); assert.equal(value.minimum_amount, '888888.001');
    await write('cart', source.id, '0');
    value = await minimum(); assert.equal(value.source, 'cart'); assert.equal(value.minimum_amount, '0'); assert.equal(value.allowed, true);
    await write('cart', source.id, null);
    value = await minimum(); assert.equal(value.source, 'company'); assert.equal(value.allowed, false);
    await write('company', c, null);
    value = await minimum(); assert.equal(value.source, 'shop');
    await store(`${carts}/${source.id}/purchase-rules`, 'GET', undefined, 403, s.bob);
    // A real anonymous B2C order remains exempt under the same shop policy.
    const address = { first_name:'Synthetic', last_name:'Retail', address_1:'1 Demo Street', city:'Paris', postal_code:'75001', country_code:'fr', phone:'+33100000000' };
    const retail = (await s.http('POST', '/store/carts', {region_id:s.fixture.region_id, sales_channel_id:s.fixture.sales_channel_id, email:'synthetic-retail@example.test', shipping_address:address, billing_address:address}, undefined)).cart;
    await s.http('POST', `/store/carts/${retail.id}/line-items`, {variant_id:s.fixture.variant_id,quantity:1}, undefined);
    await s.http('POST', `/store/carts/${retail.id}/shipping-methods`, {option_id:s.fixture.shipping_option_id}, undefined);
    const payment = await s.http('POST', '/store/payment-collections', {cart_id:retail.id}, undefined);
    await s.http('POST', `/store/payment-collections/${payment.payment_collection.id}/payment-sessions`, {provider_id:'pp_system_default'}, undefined);
    const completed = await s.http('POST', `/store/carts/${retail.id}/complete`, {}, undefined);
    assert.equal(completed.type,'order'); assert.ok(completed.order.id);
    // Draft creation is exempt while the shop minimum remains deliberately impossible.
    assert.ok((await s.draft()).id);
    await write('shop', 'default', '0');
    value = await minimum(); assert.equal(value.allowed, true); assert.equal(value.minimum_amount, '0');
  });
}
