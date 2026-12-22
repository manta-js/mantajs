import assert from "node:assert/strict";
import test from "node:test";
import {
  paymentCapability,
  optionalOrderSchedule,
} from "../../src/negotiation/lib/payment-capability";
import { confirm } from "../../src/negotiation/lib/api";
import { project } from "../../src/negotiation/lib/context";

test("Core-only projection exposes no invented payment terms or banking capability", async () => {
  const scope: any = {
    hasRegistration: (key: string) => key !== "b2b_company_payment_options",
    resolve: (key: string) => {
      assert.equal(key, "b2b_proposition_management");
      return { listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [] };
    },
  };
  assert.equal(paymentCapability(scope), null);
  assert.equal(await optionalOrderSchedule(scope, "order_1"), null);
  const view = await project(
    scope,
    {
      id: "quote_1",
      origin: "merchant",
      company_id: "company_1",
      status: "confirmed",
      order_id: "order_1",
      draft_order_id: "order_1",
      history: [],
      published_snapshot: { total: 100, currency_code: "eur", items: [] },
    },
    true,
  );
  assert.deepEqual(view.payment_options, []);
  assert.equal(view.payment_policy_version, null);
  assert.equal(view.payment_schedule, null);
  assert.equal(view.bank_transfer_state, null);
  assert.deepEqual(view.bank_transfer_proofs, []);
});

test("registered payment service resolution failures propagate", () => {
  const failure = new Error("Broken registered service");
  assert.throws(
    () =>
      paymentCapability({
        hasRegistration: () => true,
        resolve: () => {
          throw failure;
        },
      } as any),
    (error) => error === failure,
  );
});

test("Core-only acceptance replay returns native order without a payment selection", async () => {
  const { fakePg } = await import("./fake-pg.ts");
  const p: any = {
    id: "quote_1",
    origin: "merchant",
    company_id: "company_1",
    status: "confirmed",
    revision: 1,
    confirmed_by: "buyer_1",
    order_id: "order_1",
    draft_order_id: "order_1",
    history: [],
    published_snapshot: { total: 100, currency_code: "eur", items: [] },
  };
  const modules: any = {
    __pg_connection__: fakePg(), b2b_proposition_financial_connection: fakePg(),
    customer: { retrieveCustomer: async () => ({ id: "buyer_1" }) },
    b2b_core: {
      retrieveCompany: async () => ({ id: "company_1", status: "active" }),
      listBuyers: async () => [
        { company_id: "company_1", customer_id: "buyer_1", active: true },
      ],
    },
    b2b_proposition_management: {
      negotiationFeatures: new Set(["quotation", "sales-proposals"]),
      retrieveProposition: async () => p,
      listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [],
    },
    locking: { execute: async (_key: string, job: any) => job() },
    query: {
      graph: async () => ({
        data: [{ id: "order_1", total: 100, currency_code: "eur", items: [] }],
      }),
    },
  };
  const req: any = {
    params: { company_id: "company_1", proposition_id: "quote_1" },
    auth_context: { actor_id: "buyer_1" },
    body: { revision: 1 },
    scope: {
      hasRegistration: () => false,
      resolve: (key: string) => modules[key],
    },
  };
  let result: { order: { id: string }; payment_schedule: unknown } | undefined;
  const res: any = {
    json: (value: { order: { id: string }; payment_schedule: unknown }) => {
      result = value;
      return res;
    },
  };
  await confirm(req, res);
  assert.ok(result, "Confirmation must write the public HTTP response");
  assert.equal(result.order.id, "order_1");
  assert.equal(result.payment_schedule, null);
  req.body.revision = 2;
  await assert.rejects(confirm(req, res), /revision|changed|Reload/i);
  req.body.revision = 1;
  p.confirmed_by = "another_buyer";
  await assert.rejects(confirm(req, res), /another payment or buyer/);
});

test(
  "physically absent optional package is safe even with a stale module registration",
  {
    skip: process.env.PAYMENT_PACKAGE_ABSENT !== "1",
  },
  () => {
    assert.throws(
      () => require.resolve("@b2b/company-payment-options/package.json"),
      { code: "MODULE_NOT_FOUND" },
    );
    assert.equal(
      paymentCapability({
        hasRegistration: () => true,
        resolve: () => ({}),
      } as any),
      null,
    );
  },
);
