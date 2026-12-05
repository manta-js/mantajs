import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
export async function suiteClient(fixturePath, receiptPath) {
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const base = process.env.SUITE_BASE_URL || 'http://127.0.0.1:9978';
  const url = new URL(base);
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'Synthetic loopback target required');
  const receipt = { status: 'running', checks: [], scenarios: [], started_at: new Date().toISOString() };
  const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
  async function http(method, path, body, token, expected = 200, extra = {}, binary = false) {
    const res = await fetch(base + path, { method, redirect: 'manual', headers: {
      'content-type': 'application/json', 'x-publishable-api-key': fixture.publishable_key,
      ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra,
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const bytes = Buffer.from(await res.arrayBuffer());
    let data; try { data = JSON.parse(bytes.toString()); } catch { data = { text: bytes.toString().slice(0, 300) }; }
    receipt.checks.push({ method, path, status: res.status, expected }); save();
    assert.ok([expected].flat().includes(res.status), `${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
    return binary ? { bytes, headers: res.headers, status: res.status } : data;
  }
  const login = async (actor, kind) => {
    const data = await http('POST', `/auth/${kind}/emailpass`, { email: actor.email, password: actor.password });
    assert.ok(data.token, 'Native authentication token required'); return data.token;
  };
  const merchant = await login(fixture.merchant, 'user');
  const alice = await login(fixture.alice, 'customer');
  const bob = await login(fixture.bob, 'customer');
  const c = fixture.company_ids.A;
  const admin = (path, method = 'GET', body, expected = 200, extra = {}) => http(method, path, body, merchant, expected, extra);
  const store = (path, method = 'GET', body, expected = 200, token = alice) => http(method, path, body, token, expected);
  const carts = `/store/b2b/companies/${c}/carts`;
  async function cart(quantity = 2) {
    let value = (await store(carts, 'POST', { region_id: fixture.region_id, sales_channel_id: fixture.sales_channel_id,
      email: fixture.alice.email, shipping_address: { phone: '+33100000000' } }, 201)).cart;
    value = (await store(`${carts}/${value.id}/line-items`, 'POST', { variant_id: fixture.variant_id, quantity })).cart;
    value = (await store(`${carts}/${value.id}/shipping-methods`, 'POST', { option_id: fixture.shipping_option_id })).cart;
    return value;
  }
  async function draft(price = 80, contact = true) {
    const value = (await admin('/admin/b2b/draft-orders', 'POST', { company_id: c, region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id, ...(contact ? { email: 'synthetic-sales@example.test', shipping_phone: '+33100000000' } : {}),
      items: [{ variant_id: fixture.variant_id, quantity: 1, unit_price: price }],
      shipping_methods: [{ name: 'Synthetic delivery', shipping_option_id: fixture.shipping_option_id, amount: 0 }] }, 201)).draft_order;
    assert.ok(value.id && value.version, 'Real native Draft required'); return value;
  }
  const scoped = id => `/admin/b2b/companies/${c}/propositions/${id}`;
  const publicPath = (id, company = c) => `/store/b2b/companies/${company}/propositions/${id}`;
  const scenario = async (name, fn) => { await fn(); receipt.scenarios.push({ name, status: 'passed' }); save(); };
  return { fixture, receipt, save, http, admin, store, merchant, alice, bob, c, carts, cart, draft, scoped, publicPath, scenario };
}
