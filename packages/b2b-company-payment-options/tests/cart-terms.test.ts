import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertCartPaymentPolicy,
  requirePaymentProvider,
  requirePaymentOption,
} from "../src/lib/policy.ts";
import { cartPaymentPolicy } from "../src/lib/cart-policy.ts";
import CompanyPaymentOptionsService from "../src/modules/b2b-company-payment-options/service.ts";
const legacy = {
  code: "bank",
  label: "Full bank payment",
  provider_id: "pp_bank",
  kind: "deferred",
};
const terms = (extra: any = {}) => ({
  confirmation: "commitment",
  release: "paid",
  installments: [
    { code: "full", share: 1, due: { event: "confirmation", days: 0 } },
  ],
  ...extra,
});
const structured = [
  {
    ...legacy,
    code: "two",
    terms: terms({
      installments: [
        { code: "first", share: 1, due: { event: "confirmation", days: 0 } },
        { code: "second", share: 1, due: { event: "confirmation", days: 30 } },
      ],
    }),
  },
  {
    ...legacy,
    code: "net30",
    terms: terms({
      installments: [
        { code: "net", share: 1, due: { event: "confirmation", days: 30 } },
      ],
    }),
  },
  { ...legacy, code: "maximum", terms: terms({ max_total: 100 }) },
  { ...legacy, code: "currency", terms: terms({ currency_codes: ["eur"] }) },
  { ...legacy, code: "full_structured", terms: terms() },
];
function fixture(initial: any[]) {
  let methods = initial;
  const cart = {
    id: "cart",
    total: 500,
    currency_code: "usd",
    metadata: { b2b_context: { company_id: "A" } },
    payment_collection: {
      payment_sessions: [
        { provider_id: "pp_bank", status: "pending_authorization" },
      ],
    },
  };
  const service: any = {
    listPaymentShopCatalogs: async () => [],
    listPaymentPolicyOverrides: async () => [],
    listCompanyPaymentPolicies: async () => [{ methods, version: 1 }],
  };
  const scope: any = {
    resolve: (name: string) =>
      (
        ({
          b2b_company_payment_options: service,
          payment: {
            listPaymentProviders: async () => [
              { id: "pp_bank", is_enabled: true },
            ],
          },
          customer: { retrieveCustomer: async () => ({ id: "alice" }) },
          b2b_core: {
            retrieveCompany: async () => ({
              id: "A",
              status: "active",
              currency_code: "usd",
            }),
            listBuyers: async () => [
              { company_id: "A", customer_id: "alice", active: true },
            ],
            listCartContexts: async () => [
              { cart_id: "cart", company_id: "A" },
            ],
          },
          query: { graph: async () => ({ data: [cart] }) },
        }) as any
      )[name],
  };
  const middleware = async (action: string) => {
    let next = false;
    await cartPaymentPolicy(
      {
        scope,
        method: "POST",
        originalUrl: `/store/b2b/companies/A/carts/cart/${action}`,
        body: action === "payment-sessions" ? { provider_id: "pp_bank" } : {},
        auth_context: { actor_id: "alice" },
      } as any,
      {} as any,
      () => {
        next = true;
      },
    );
    return next;
  };
  const coreHook = () =>
    CompanyPaymentOptionsService.prototype.assertCartAllowed.call(
      service,
      cart,
    );
  return {
    scope,
    cart,
    coreHook,
    middleware,
    setMethods: (value: any[]) => {
      methods = value;
    },
  };
}
for (const option of structured)
  test(`provider-only checkout rejects ${option.code} at session creation, completion and Core hook`, async () => {
    const f = fixture([option]);
    assert.equal(
      (await requirePaymentOption(f.scope, "A", option.code)).code,
      option.code,
      "Option-code checkout still resolves the granted schedule",
    );
    await assert.rejects(
      requirePaymentProvider(f.scope, "A", "pp_bank"),
      /option-code.*schedule checkout/,
    );
    await assert.rejects(
      f.middleware("payment-sessions"),
      /option-code.*schedule checkout/,
    );
    await assert.rejects(
      assertCartPaymentPolicy(f.scope, f.cart),
      /option-code.*schedule checkout/,
    );
    await assert.rejects(
      f.middleware("complete"),
      /option-code.*schedule checkout/,
    );
    await assert.rejects(f.coreHook(), /option-code.*schedule checkout/);
  });
test("same-provider unstructured full payment permits legacy cart and removal revokes already-created pending authorization", async () => {
  const f = fixture([...structured, legacy]);
  assert.equal(
    (await requirePaymentProvider(f.scope, "A", "pp_bank")).code,
    "bank",
  );
  assert.equal(await f.middleware("payment-sessions"), true);
  assert.equal(await f.middleware("complete"), true);
  await f.coreHook();
  f.setMethods(structured);
  await assert.rejects(
    f.middleware("payment-sessions"),
    /option-code.*schedule checkout/,
  );
  await assert.rejects(
    f.middleware("complete"),
    /option-code.*schedule checkout/,
  );
  await assert.rejects(f.coreHook(), /option-code.*schedule checkout/);
});
