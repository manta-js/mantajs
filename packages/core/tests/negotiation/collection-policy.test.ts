import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentCapability } from "../../src/negotiation/lib/payment-capability";
import { storeCollection } from "../../src/negotiation/lib/api.ts";

test("quote collection resolves each draft exception without leaking it to another quote", async () => {
  const entries = [0, 1].map((i) => ({
    id: `proposal_${i}`,
    origin: "merchant",
    draft_order_id: `draft_${i}`,
    company_id: "A",
    status: "published",
    revision: 1,
    published_snapshot: { total: 100 + i, currency_code: "eur", items: [] },
  }));
  const methods = ["card", "bank"].map((code) => ({
    code,
    label: code,
    kind: "immediate",
    provider_id: `pp_${code}`,
    default_enabled: true,
  }));
  const calls = {
    legacy: 0,
    catalog: 0,
    company: 0,
    resource: 0,
    providers: 0,
    bankSettings: 0,
    bankSubmissions: 0,
    bankProofs: 0,
  };
  const modules: any = {
    b2b_core: {
      retrieveCompany: async () => ({ id: "A", status: "active" }),
      listBuyers: async () => [
        { company_id: "A", customer_id: "alice", active: true },
      ],
    },
    customer: { retrieveCustomer: async () => ({ id: "alice" }) },
    query: {
      graph: async ({ filters }: any) => ({
        data: [
          {
            id: filters.id,
            metadata: { b2b_context: { company_id: "A" } },
            is_draft_order: true,
          },
        ],
      }),
    },
    b2b_proposition_management: {
      negotiationFeatures: new Set(["quotation", "sales-proposals"]),
      listPropositions: async () => entries,
      listQuoteMessages: async () => [],
    },
    b2b_company_payment_options: {
      listBankTransferSubmissions: async () => {
        calls.bankSubmissions++;
        return [];
      },
      listBankTransferProofs: async () => {
        calls.bankProofs++;
        return [];
      },
      listBankTransferSettings: async () => {
        calls.bankSettings++;
        return [];
      },
      listCompanyPaymentPolicies: async () => {
        calls.legacy++;
        return [];
      },
      listPaymentShopCatalogs: async () => {
        calls.catalog++;
        return [{ scope: "shop", version: 1, methods }];
      },
      listPaymentPolicyOverrides: async ({ scope }: any) => {
        calls[scope.startsWith("order:") ? "resource" : "company"]++;
        return scope.startsWith("order:")
          ? [
              {
                scope,
                company_id: "A",
                version: 1,
                overrides: [
                  {
                    code: scope.endsWith("0") ? "card" : "bank",
                    enabled: false,
                  },
                ],
              },
            ]
          : [];
      },
    },
    payment: {
      listPaymentProviders: async () => {
        calls.providers++;
        return methods.map((m) => ({ id: m.provider_id, is_enabled: true }));
      },
    },
  };
  const result: any = await storeCollection(
    {
      params: { company_id: "A" },
      auth_context: { actor_id: "alice" },
      scope: {
        hasRegistration: (key: string) => key === "b2b_company_payment_options",
        resolve: (key: string) => modules[key],
      },
    } as any,
    { json: (value: any) => value } as any,
  );
  assert.deepEqual(
    result.propositions.map((p: any) =>
      p.payment_options.map((m: any) => m.code),
    ),
    [["bank"], ["card"]],
  );
  assert.equal(
    result.propositions[1].payment_options[0].schedule_preview.total,
    101,
  );
  assert.deepEqual(calls, {
    legacy: 1,
    catalog: 1,
    company: 1,
    resource: 2,
    providers: 1,
    bankSettings: 1,
    bankSubmissions: 0,
    bankProofs: 0,
  });
  const actionScope = {
    hasRegistration: (key: string) => key === "b2b_company_payment_options",
    resolve: (key: string) => modules[key],
  } as any;
  const payments = paymentCapability(actionScope);
  assert.ok(payments, "The configured optional payment capability is required for this fixture");
  await payments.getPaymentPolicy(
    actionScope,
    "A",
    "draft_0",
  );
  assert.equal(
    calls.providers,
    2,
    "A later action rereads enabled providers instead of sharing a global cache",
  );
});
