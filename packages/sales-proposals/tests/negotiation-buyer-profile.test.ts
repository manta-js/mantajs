import assert from "node:assert/strict";
import { test } from "node:test";
import { buyerActorQuery, buyerProfilesQuery, unresolvedBuyerIds } from "../src/admin/shared/lib/negotiation-buyer-query";
import { negotiationIdentity } from "../src/admin/shared/lib/negotiation-identity";

test("Buyer identity follows actual customer ID even when delivery name and checkout email differ", () => {
  const row = { draft_order: { customer_id: "cus_buyer", email: "delivery@example.test", shipping_address: { first_name: "Service", last_name: "Achats" }, customer: { id: "cus_buyer", first_name: "Alex", last_name: "Morgan", email: "buyer@example.test" } } };
  const identity = negotiationIdentity(row);
  assert.equal(identity.contact, "Alex Morgan");
  assert.equal(identity.email, "buyer@example.test");
});
test("Buyer identity never matches a different customer through the same email", () => {
  const row = { draft_order: { customer_id: "cus_expected", email: "same@example.test", customer: { id: "cus_other", first_name: "Wrong", email: "same@example.test" }, shipping_address: { first_name: "Delivery" } } };
  assert.equal(negotiationIdentity(row).contact, "—");
  assert.equal(negotiationIdentity(row).email, undefined);
});
test("Missing actual customer ID never exposes transaction contact or shipping identity as Buyer", () => {
  const row = { contact: "transaction@example.test", draft_order: { email: "transaction@example.test", shipping_address: { first_name: "Service Achats" } } };
  assert.equal(negotiationIdentity(row).contact, "—");
});

test("one scoped Buyer batch uses unique visible customer IDs, with a coherent inline-name preference", async () => {
  const rows = [{ draft_order: { customer_id: "cus_b" } }, { customer_id: "cus_a" }, { customer_id: "cus_b" }, { customer_id: "cus_inline", customer: { id: "cus_inline", first_name: "Inline", email: "inline@example.test" } }, { customer_id: "cus_mismatch", customer: { id: "wrong", first_name: "Wrong" } }];
  assert.deepEqual(unresolvedBuyerIds(rows), ["cus_a", "cus_b", "cus_mismatch"]);
  const calls: string[] = [];
  const options = buyerProfilesQuery(rows, true, "admin_one", async path => { calls.push(path); return { customers: [{ id: "cus_b", first_name: "Actual" }, { id: "not_requested", first_name: "Unexpected" }] }; });
  assert.equal(options.enabled, true);
  const profiles = await options.queryFn();
  assert.deepEqual(profiles.map(profile => profile.id), ["cus_b"]);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0], "https://native.invalid");
  assert.equal(url.pathname, "/admin/b2b/buyers");
  assert.deepEqual(url.searchParams.getAll("id[]"), ["cus_a", "cus_b", "cus_mismatch"]);
  assert.equal(url.searchParams.get("limit"), "3");
  assert.equal(url.searchParams.get("fields"), "id,first_name,last_name,email");
  assert.equal(options.retry, false);
  assert.equal(options.gcTime, 0);
  assert.notDeepEqual(options.queryKey, buyerProfilesQuery(rows, true, "other_admin", async () => ({})).queryKey);
});
test("missing customer:read or native actor never reads the Buyer directory, even if explicitly refreshed", async () => {
  let calls = 0;
  const load = async () => { calls++; return { customers: [] }; };
  for (const options of [buyerProfilesQuery([{ customer_id: "cus_a" }], false, "admin", load), buyerProfilesQuery([{ customer_id: "cus_a" }], true, undefined, load)]) {
    assert.equal(options.enabled, false);
    assert.deepEqual(await options.queryFn(), []);
  }
  assert.equal(calls, 0);
});
test("403 and other Buyer read errors propagate without retries or another facade", async () => {
  for (const status of [403, 404, 500]) {
    const calls: string[] = [];
    const denied = Object.assign(new Error("Buyer unavailable"), { status });
    const options = buyerProfilesQuery([{ customer_id: "cus_a" }], true, "admin", async path => { calls.push(path); throw denied; });
    await assert.rejects(options.queryFn(), error => error === denied);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0], "https://native.invalid").pathname, "/admin/b2b/buyers");
    assert.equal(options.retry, false);
  }
});
test("fetched Buyer identity must match customer_id and cannot replace a coherent inline full name", () => {
  const row = { draft_order: { customer_id: "cus_a", shipping_address: { first_name: "Delivery" } } };
  assert.equal(negotiationIdentity(row, { id: "cus_other", first_name: "Wrong" }).contact, "—");
  assert.equal(negotiationIdentity(row, { id: "cus_a", first_name: "Actual", email: "buyer@example.test" }).contact, "Actual");
  const inline = { ...row, customer: { id: "cus_a", first_name: "Inline", last_name: "Buyer", email: "inline@example.test" } };
  assert.equal(negotiationIdentity(inline, { id: "cus_a", first_name: "Fetched" }).contact, "Inline Buyer");
});

test("current actor uses only the public authenticated API and never reads without customer permission", async () => {
  const calls: string[] = [];
  const load = async (path: string) => { calls.push(path); return { user: { id: "admin_current" } }; };
  const disabled = buyerActorQuery(false, load);
  assert.equal(disabled.enabled, false);
  assert.equal(await disabled.queryFn(), null);
  assert.deepEqual(calls, []);
  const active = buyerActorQuery(true, load);
  assert.deepEqual(await active.queryFn(), { user: { id: "admin_current" } });
  assert.deepEqual(calls, ["/admin/users/me?fields=id"]);
  assert.equal(active.gcTime, 0);
  assert.equal(active.retry, false);
  const denied = Object.assign(new Error("Forbidden"), { status: 403 });
  await assert.rejects(buyerActorQuery(true, async () => { throw denied; }).queryFn(), error => error === denied);
});

test("list cells never substitute an email for a missing buyer name", () => {
  const row = { customer_id: "c" };
  const contact = { id: "c", email: "private@example.test" };
  assert.equal(negotiationIdentity(row, contact).buyerName, "—");
  assert.equal(negotiationIdentity(row, { ...contact, first_name: "Alex", last_name: "Morgan" }).buyerName, "Alex Morgan");
});
