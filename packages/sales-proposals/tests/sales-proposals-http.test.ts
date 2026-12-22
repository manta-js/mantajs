import test from "node:test";
import {
  publicSnapshot,
  commercialSignature,
} from "../src/negotiation/lib/policy";
import assert from "node:assert/strict";
import { proposalEndpoint } from "../src/negotiation/lib/http";
import { salesOptions } from "../src/negotiation/lib/options";
import { assertNegotiationInstallation } from "../src/negotiation/lib/installation";
import {
  deliveryDeferred,
  merchandiseSignature,
  assertDeferredMerchandise,
  checkoutDeliveryKey,
  assertCheckoutDelivery,
} from "../src/negotiation/lib/deferred-delivery";
import {
  draftSnapshotHash,
  negotiatedDraftSnapshot,
} from "../src/negotiation/lib/draft-snapshot";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

function request(params: Record<string, string>, options = {}) {
  return {
    params,
    query: {},
    body: {},
    method: "POST",
    scope: {
      resolve(key: string) {
        if (key === ContainerRegistrationKeys.CONFIG_MODULE)
          return {
            plugins: [{ resolve: "@mantajs/sales-proposals", options }],
          };
        if (key === "b2b_proposition_management")
          return {
            listQuoteSettings: async () => [],
            listPropositions: async ({ id }: { id: string }) =>
              id === "offer" ? [{ id, company_id: "acme" }] : [],
          };
        throw Error("Unexpected dependency " + key);
      },
    },
  } as any;
}
const response = () => ({ json: (value: unknown) => value }) as any;

test("standalone plugin defaults to outbound only and refuses an ambiguous installation", () => {
  assert.deepEqual(salesOptions(request({}).scope), {
    merchant: true,
    merchant_cart: false,
    changes: false,
    quote: false,
    assistance: false,
  });
  assert.equal(
    salesOptions(request({}, { assistance: true }).scope).assistance,
    true,
  );
  assert.throws(() => salesOptions(request({}, { quote: "false" }).scope));
  assert.throws(() =>
    assertNegotiationInstallation([{ resolve: "@mantajs/quotation" }]),
  );
});

test("flat admin routes resolve company on the stored offer, keeping original request untouched", async () => {
  const req = request({ proposition_id: "offer" });
  req.body = { company_id: "other" };
  const route = proposalEndpoint(
    (scoped, res) => res.json({ proposition: scoped.params }),
    "commercialDetail",
  );
  assert.deepEqual(await route(req, response()), {
    sales_proposal: {
      id: "offer",
      proposition_id: "offer",
      company_id: "acme",
    },
  });
  assert.deepEqual(req.params, { proposition_id: "offer" });
  await assert.rejects(
    route(request({ proposition_id: "absent" }), response()),
    /not found/,
  );
});

test("Store retains company boundary, options forbid writes while preserving history", async () => {
  const route = proposalEndpoint(
    (scoped, res) =>
      res.json({ propositions: [scoped.params.company_id], count: 1 }),
    "quoteMessage",
  );
  const req = request({ proposition_id: "offer", company_id: "other" });
  await assert.rejects(route(req, response()), /disabled/);
  await assert.rejects(route(request(req.params, { messages: true }), response()), /disabled/);
  req.method = "GET";
  assert.deepEqual(await route(req, response()), {
    sales_proposals: ["other"],
    count: 1,
  });
});
test("sharing forwards only the native draft parameters and supports a private observation", async () => {
  const req = request({});
  req.body = { draft_order_id: "draft", draft_version: 2 };
  const route = proposalEndpoint(
    (scoped, res) =>
      res.json({
        draft_id: scoped.params.id,
        body: scoped.body,
        proposition: null,
      }),
    "shareCompanyDraft",
  );
  assert.deepEqual(await route(req, response()), {
    draft_id: "draft",
    body: { draft_version: 2 },
    sales_proposal: null,
  });
  await assert.rejects(route(request({}), response()), /reference/);
});

for (const intent of ["quote", "assistance", "prepared_order"]) {
  test(
    intent +
      " preserves the proposal but binds the checkout to the recalculated amount and actor",
    () => {
      const draft: any = {
        id: "draft",
        total: 900,
        items: [{ id: "tee", quantity: 40, unit_price: 20 }],
        shipping_address: { city: "Lyon" },
        shipping_methods: [{ id: "carrier", amount: 30 }],
      };
      const p = {
        id: "offer",
        revision: 1,
        company_id: "acme",
        intent,
        origin: intent === "prepared_order" ? "merchant" : "customer",
        published_snapshot: {
          ...draft,
          delivery_deferred: {
            version: 1,
            merchandise_hash: merchandiseSignature(draft),
          },
        },
      };
      const changed = {
        ...draft,
        total: 918,
        shipping_address: { city: "Paris" },
        shipping_methods: [{ id: "carrier2", amount: 45 }],
      };
      assert.equal(deliveryDeferred(p), true);
      assertDeferredMerchandise(p, changed);
      assert.throws(() =>
        assertDeferredMerchandise(p, {
          ...changed,
          items: [{ id: "tee", quantity: 40, unit_price: 19 }],
        }),
      );
      changed.metadata = {
        [checkoutDeliveryKey]: {
          company_id: "acme",
          proposition_id: "offer",
          revision: 1,
          customer_id: "alice",
          ready: true,
          snapshot_hash: draftSnapshotHash(
            negotiatedDraftSnapshot(changed, "acme", "offer", 1),
          ),
        },
      };
      assertCheckoutDelivery(p, changed, "alice");
      assert.throws(() => assertCheckoutDelivery(p, changed, "bob"));
      assert.throws(() =>
        assertCheckoutDelivery(p, { ...changed, total: 900 }, "alice"),
      );
      assert.equal(p.published_snapshot.shipping_address.city, "Lyon");
      assert.equal(p.published_snapshot.total, 900);
    },
  );
}

test("Buyer snapshots keep line thumbnails without disclosing metadata or changing the price signature", () => {
  const native = {
    items: [
      {
        id: "tee",
        thumbnail: "https://cdn.example.test/tee.webp",
        metadata: { internal: "private" },
      },
    ],
  };
  const shown = publicSnapshot(native);
  assert.equal(shown.items[0].thumbnail, native.items[0].thumbnail);
  assert.equal(shown.items[0].metadata, undefined);
  assert.equal(
    commercialSignature(shown),
    commercialSignature({ items: [{ id: "tee" }] }),
  );
});

test("Store requires explicit context and never infers it from an offer", async () => {
  const { storeProposalEndpoint } = await import("../src/negotiation/lib/http");
  const route = storeProposalEndpoint((scoped, res) =>
    res.json({ company: scoped.params.company_id }), "storeDetail");
  const req = request({ proposition_id: "offer" });
  req.headers = {};
  await assert.rejects(route(req, response()));
  req.headers["x-manta-company-id"] = "other";
  assert.deepEqual(await route(req, response()), { company: "other" });
  assert.equal(req.params.company_id, undefined);
});

test("a publication accepts an optional note independently of email", async () => {
  const publish = proposalEndpoint((req, res) => res.json(req.body), "publish");
  const req = request({ proposition_id: "offer", company_id: "acme" });
  req.body = { revision: 2, message: "New price" };
  assert.deepEqual(await publish(req, response()), req.body);
  req.body = { revision: 2 };
  assert.deepEqual(await publish(req, response()), { revision: 2 });
  const enabled = request(req.params, { messages: true });
  enabled.body = { revision: 2, message: "New price" };
  assert.deepEqual(await publish(enabled, response()), enabled.body);
});

test("turning off merchant initiation blocks first publication but keeps existing negotiations usable", async () => {
  const publish = proposalEndpoint((_req, res) => res.json({ ok: true }), "publish");
  const req = request({ proposition_id: "offer" });
  let row = { merchant_initiated: false, customer_initiated: false, assistance: true, messages: true, changes: false };
  let proposal = { id: "offer", company_id: "acme", origin: "merchant", stage: "preparation", status: "draft" };
  req.scope.resolve = () => ({
    listQuoteSettings: async () => [row],
    listPropositions: async () => [proposal],
  });
  const post = () => publish(req, response());
  await assert.rejects(post(), /disabled/);
  row = { ...row, merchant_initiated: true };
  assert.deepEqual(await post(), { ok: true });
  row = { ...row, merchant_initiated: false };
  proposal = { ...proposal, stage: "negotiation" };
  req.body = { message: "Revised price" };
  assert.deepEqual(await post(), { ok: true });
  row = { ...row, messages: false, changes: true };
  assert.deepEqual(await post(), { ok: true });
  req.body = {};
  assert.deepEqual(await post(), { ok: true });
  proposal = { ...proposal, origin: "customer" };
  assert.deepEqual(await post(), { ok: true });
  const change = proposalEndpoint((_req, res) => res.json({ ok: true }), "requestChange");
  assert.deepEqual(await change(req, response()), { ok: true });
  row = { ...row, messages: true, changes: false };
  await assert.rejects(change(req, response()), /disabled/);
});
