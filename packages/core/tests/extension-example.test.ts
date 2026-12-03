import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { B2BExtensionRegistry } from "../src/extensions";
import type { B2BPurchaseInput } from "../src/extensions";
import { b2bExtensions } from "../../../examples/b2b-extensions/src/b2b-extensions";
import { creditLimitExtension } from "../../../examples/b2b-extensions/src/extensions/credit-limit";
import {
  config as crmConfig,
  crmSyncHandler,
  memoryProcessedEvents,
} from "../../../examples/b2b-extensions/src/subscribers/b2b-crm-sync";

const EXAMPLE = join(__dirname, "../../../examples/b2b-extensions/src");
const ctx = { container: {} as any };
const registry = () => {
  const r = new B2BExtensionRegistry();
  for (const e of b2bExtensions) r.register(e);
  return r;
};
const purchase = (over: Partial<B2BPurchaseInput> = {}): B2BPurchaseInput => ({
  schema_version: 1,
  operation: "cart.complete",
  commerce_type: "b2b",
  company_id: "comp_demo",
  customer_id: "cus_1",
  actor: { type: "customer", id: "cus_1" },
  origin: "store",
  cart_id: "cart_1",
  currency_code: "eur",
  region_id: null,
  sales_channel_id: null,
  email: "a@b.c",
  items: [{ variant_id: "v", quantity: 1, unit_price: 6000 }],
  total: 6000,
  ...over,
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sources(p) : [p];
  });
}

test("example imports only public subpaths of Core", () => {
  const files = sources(EXAMPLE);
  assert.ok(files.length >= 4);
  for (const file of files) {
    const specs = [
      ...readFileSync(file, "utf8").matchAll(/from\s+"([^"]+)"/g),
    ].map((m) => m[1]);
    for (const spec of specs)
      assert.match(
        spec,
        /^(\.{1,2}\/|@mantajs\/core\/extensions$|@mantajs\/core\/workflows$|@medusajs\/framework(\/[a-z-]+)?$)/,
        `${file}: ${spec}`,
      );
  }
});

test("example refusal rule refuses an over-limit Company purchase and only refuses", async () => {
  const r = registry();
  await assert.rejects(r.validatePurchase(purchase(), ctx), (e: any) => {
    assert.equal(e.type, "not_allowed");
    assert.match(e.message, /^Refused by extension "acme\.credit-limit": Credit limit of 5000 eur exceeded$/);
    return true;
  });
  await r.validatePurchase(purchase({ total: 4000 }), ctx);
  // Backend creation: amount from line prices.
  await assert.rejects(
    r.validatePurchase(purchase({ operation: "order.create", total: null, items: [{ variant_id: "v", quantity: 3, unit_price: 2000 }] }), ctx),
    /Credit limit/,
  );
  // Personal purchase of the same customer is not Company credit.
  await r.validatePurchase(purchase({ commerce_type: "b2c", company_id: null }), ctx);
  // Company without a limit.
  await r.validatePurchase(purchase({ company_id: "comp_other" }), ctx);
});

test("example commercial attribute is Company-only and identical for price and promotion", async () => {
  const r = registry();
  const base = { schema_version: 1 as const, commerce_type: "b2b" as const, company_id: "comp_demo", company_group_ids: [], customer_id: "cus_1" };
  assert.deepEqual(await r.commercialContext({ ...base, target: "pricing" }, ctx), { acme_tier: "gold" });
  assert.deepEqual(await r.commercialContext({ ...base, target: "promotion" }, ctx), { acme_tier: "gold" });
  assert.deepEqual(
    await r.commercialContext({ ...base, target: "pricing", commerce_type: "b2c", company_id: null }, ctx),
    {},
  );
});

test("two example extensions compose in declared order and refuse registration", async () => {
  const r = registry();
  assert.deepEqual(r.list().map((e) => e.id), ["acme.credit-limit", "acme.customer-tier"]);
  await assert.rejects(
    r.validateRegistration(
      { schema_version: 1, operation: "company.register", customer_id: "cus_1", actor: { type: "customer", id: "cus_1" }, origin: "store", company: { name: "X", currency_code: "XXX", billing_address: {} } },
      ctx,
    ),
    /Refused by extension "acme\.customer-tier"/,
  );
  // A second instance of the same rule collides explicitly.
  assert.throws(() => r.register(creditLimitExtension({ limitFor: () => null })), /already registered/);
});

test("example subscriber is idempotent on event_id and retries after failure", async () => {
  assert.deepEqual(crmConfig.event, ["b2b.company.status_changed", "b2b.buyer.granted", "b2b.buyer.revoked"]);
  const sent: string[] = [];
  let fail = true;
  const handle = crmSyncHandler(memoryProcessedEvents(), async (m) => {
    if (fail) throw new Error("CRM down");
    sent.push(m.event_id);
  });
  const event: any = {
    name: "b2b.buyer.granted",
    data: { event_id: "evt_1", schema_version: 1, occurred_at: "2026-01-01T00:00:00.000Z", company_id: "comp_demo", resource: { type: "buyer", id: "buyer_1" }, actor: { type: "user", id: "user_1" }, origin: "admin", action: "granted", customer_id: "cus_1", from: { active: null }, to: { active: true } },
  };
  await assert.rejects(handle({ event }), /CRM down/);
  fail = false;
  assert.equal(await handle({ event }), "sent");
  assert.equal(await handle({ event }), "duplicate");
  assert.deepEqual(sent, ["evt_1"]);
});


test("subscriber completion follows the external effect, and a persistence failure retries the same external key", async () => {
  let completed = false, legacyClaim = false, unavailable = true, calls = 0;
  const externalEffects = new Set<string>();
  const processed = {
    async has() { return completed; },
    async complete() { if (unavailable) throw new Error("completion store unavailable"); completed = true; },
    async claim() { if (legacyClaim) return false; legacyClaim = true; return true; },
    async release() { legacyClaim = false; },
  };
  const handle = crmSyncHandler(processed, async (message) => {
    calls++; externalEffects.add(message.event_id); // External provider idempotency key.
  });
  const event: any = { name: "b2b.buyer.granted", data: { event_id: "evt_completion", schema_version: 1 } };
  await assert.rejects(handle({ event }), /completion store unavailable/);
  assert.equal(completed, false);
  unavailable = false;
  assert.equal(await handle({ event }), "sent");
  assert.equal(calls, 2);
  assert.equal(externalEffects.size, 1);
  assert.equal(await handle({ event }), "duplicate");
});

test("unknown event schemas are rejected visibly, never classified as duplicates", async () => {
  const handle = crmSyncHandler(memoryProcessedEvents(), async () => { throw Error("must not send"); });
  const event: any = { name: "b2b.buyer.granted", data: { event_id: "evt_future", schema_version: 2 } };
  await assert.rejects(handle({ event }), /schema/i);
});
