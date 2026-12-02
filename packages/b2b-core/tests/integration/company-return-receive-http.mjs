import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

// Synthetic independent consumer only. Execute through Factory after core-http
// base: node company-return-receive-http.mjs .demo.json HTTP_BASE.json receipt.json
// Reuses an existing paid Company order; creates no new order. Source contract:
// Medusa2.23.1 api/admin/returns/{validators,middlewares}, request/route,
// receive/route, dismiss-items/route and order-change action enums.
const [fixturePath, baseReceiptPath, receiptPath] = process.argv.slice(2);
assert.ok(fixturePath && baseReceiptPath && receiptPath, 'fixture.json HTTP_BASE.json receipt.json required');
const f = JSON.parse(readFileSync(fixturePath, 'utf8'));
const baseReceipt = JSON.parse(readFileSync(baseReceiptPath, 'utf8'));
assert.equal(baseReceipt.status, 'passed', 'Existing base HTTP proof must have passed');
const placed = baseReceipt.orders?.find(order => order.company_id === f.company_ids.A);
assert.ok(placed?.order_id, 'Existing CompanyA checkout order required');
const base = process.env.SUITE_BASE_URL || 'http://127.0.0.1:9978';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname), 'Synthetic loopback target required');
const receipt = { status: 'running', checks: [], started_at: new Date().toISOString(), order_id: placed.order_id };
const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
async function http(method, route, body, token, expected = 200) {
  const res = await fetch(base + route, { method, redirect: 'manual', headers: {
    'content-type': 'application/json', 'x-publishable-api-key': f.publishable_key,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  let value; try { value = JSON.parse(text); } catch { value = { text: text.slice(0, 300) }; }
  receipt.checks.push({ method, path: route, status: res.status, expected }); save();
  assert.ok([expected].flat().includes(res.status), `${method} ${route}: ${res.status} ${JSON.stringify(value)}`);
  return value;
}
const login = async (actor, type) => (await http('POST', `/auth/${type}/emailpass`, actor)).token;
const detail = item => item.detail ?? item;
const actions = preview => [
  ...(preview?.order_change?.actions ?? []),
  ...(preview?.items ?? []).flatMap(item => item.actions ?? []),
];
let merchant;
try {
  merchant = await login(f.merchant, 'user');
  const customer = await login(f.alice, 'customer');
  assert.ok(merchant && customer, 'Real native authentication required');
  const admin = (route, method = 'GET', body, expected = 200) => http(method, route, body, merchant, expected);
  const orderPath = `/admin/b2b/orders/${placed.order_id}`;
  let order = (await admin(`${orderPath}?fields=%2Bitems.detail.*`)).order;
  assert.equal(order.b2b_context?.company_id, f.company_ids.A, 'Real attributed CompanyA order required');
  const line = order.items.find(item => Number(item.quantity) >= 1);
  assert.ok(line?.id, 'Existing purchased order line required');
  const locations = (await admin('/admin/stock-locations')).stock_locations;
  const location = locations.find(value => value.name === 'Synthetic Warehouse') ?? locations[0];
  assert.ok(location?.id, 'Base synthetic stock location required');
  const before = detail(line);
  const returnable = Number(before.fulfilled_quantity ?? 0) - Number(before.return_requested_quantity ?? 0)
    - Number(before.return_received_quantity ?? 0) - Number(before.return_dismissed_quantity ?? 0);
  if (returnable < 1) {
    // Native RETURN_ITEM validates against fulfilled units. The base checkout
    // creates reservations, so one manual fulfillment makes one unit returnable.
    await admin(`${orderPath}/fulfillments`, 'POST', {
      items: [{ id: line.id, quantity: 1 }], location_id: location.id,
      shipping_option_id: f.shipping_option_id, no_notification: true,
    });
    receipt.fulfillment_created = true;
  } else receipt.fulfillment_created = false;
  const begun = await admin('/admin/b2b/returns', 'POST', {
    order_id: placed.order_id, location_id: location.id, no_notification: true,
  });
  const returned = begun.return;
  assert.ok(returned?.id);
  receipt.return_id = returned.id; receipt.line_id = line.id; save();
  const prefix = `/admin/b2b/returns/${returned.id}`;
  await admin(`${prefix}/request-items`, 'POST', { items: [{ id: line.id, quantity: 1 }] });
  await admin(`${prefix}/request`, 'POST', { no_notification: true });
  await admin(`${prefix}/receive`, 'POST', {});
  const dismissed = await admin(`${prefix}/dismiss-items`, 'POST', { items: [{ id: line.id, quantity: 1 }] });
  let action = actions(dismissed.order_preview).find(value => value.action === 'RECEIVE_DAMAGED_RETURN_ITEM' && value.details?.reference_id === line.id);
  // Native GET changes has default *actions and return_id fields, and provides
  // the persisted ID if the preview response only exposes item counters.
  const persistedBefore = (await admin(`${orderPath}/changes`)).order_changes;
  const receiveChange = persistedBefore.find(change => change.return_id === returned.id && change.change_type === 'return_receive'
    && ['pending', 'requested'].includes(change.status));
  assert.ok(receiveChange?.id, 'Native pending return_receive order change required');
  action ??= receiveChange.actions.find(value => value.action === 'RECEIVE_DAMAGED_RETURN_ITEM' && value.details?.reference_id === line.id);
  assert.ok(action?.id, 'Persisted damaged-return receipt action required');
  assert.ok(receiveChange.actions.some(value => value.id === action.id));
  receipt.action_id = action.id; receipt.action_type = action.action;
  const previewBefore = dismissed.order_preview.items.find(item => item.id === line.id);
  assert.ok(Number(detail(previewBefore).return_dismissed_quantity) >= 1, 'Damaged receipt must affect preview before removal');
  receipt.before = { requested: Number(detail(previewBefore).return_requested_quantity ?? 0),
    dismissed: Number(detail(previewBefore).return_dismissed_quantity ?? 0), written_off: Number(detail(previewBefore).written_off_quantity ?? 0) }; save();

  // This is the repaired endpoint: DELETE dismiss-items (not receive-items).
  const endpoint = `${prefix}/dismiss-items/${action.id}`;
  await admin(`/admin/returns/${returned.id}/dismiss-items/${action.id}`, 'DELETE', undefined, 404);
  await http('DELETE', endpoint, undefined, customer, [401, 403]);
  const removed = await admin(endpoint, 'DELETE');
  assert.ok(removed.order_preview?.id, 'Correct workflow must return the order preview');
  assert.equal(removed.order_preview.id, placed.order_id);
  assert.ok(!actions(removed.order_preview).some(value => value.id === action.id), 'Deleted receipt action must leave the returned preview');
  const previewAfter = removed.order_preview.items.find(item => item.id === line.id);
  const after = detail(previewAfter);
  assert.equal(Number(after.return_dismissed_quantity ?? 0), receipt.before.dismissed - 1);
  assert.equal(Number(after.written_off_quantity ?? 0), receipt.before.written_off - 1);
  assert.equal(Number(after.return_requested_quantity ?? 0), receipt.before.requested + 1);
  const persistedAfter = (await admin(`${orderPath}/changes`)).order_changes;
  assert.ok(!persistedAfter.flatMap(change => change.actions ?? []).some(value => value.id === action.id), 'Removed action must also be absent from native persisted changes');
  const currentReturn = (await admin(prefix)).return;
  assert.equal(currentReturn.id, returned.id);
  assert.ok(currentReturn.items.some(item => item.item_id === line.id), 'Removing receipt must preserve the original requested return item');
  receipt.after = { requested: Number(after.return_requested_quantity ?? 0), dismissed: Number(after.return_dismissed_quantity ?? 0), written_off: Number(after.written_off_quantity ?? 0) };
  receipt.assertions = { damaged_receipt_removed: true, request_preserved: true, persisted_action_absent: true,
    native_company_prefix_denied: true, customer_admin_mutation_denied: true, new_orders: 0 };
  receipt.status = 'passed';
} catch (error) {
  receipt.status = 'failed'; receipt.error = error.stack; throw error;
} finally { receipt.finished_at = new Date().toISOString(); save(); }
