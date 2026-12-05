import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getPaymentOptions,
  requirePaymentOption,
  assertCartPaymentPolicy,
  paymentMethodsSchema,
} from "../src/lib/policy.ts";
const card = {
  code: "card",
  label: "Card",
  provider_id: "pp_card",
  kind: "immediate",
};
const bank = {
  code: "bank_transfer",
  label: "Bank",
  provider_id: "pp_bank",
  kind: "deferred",
  instructions: "Synthetic bank only",
};
const fake = (methods: any[] | undefined, enabled = ["pp_card", "pp_bank"]) =>
  ({
    hasRegistration: () => false,
    resolve: (name: string) =>
      ({
        b2b_core: {
          retrieveCompany: async (id: string) => {
            if (id !== "A") throw new Error("Missing company");
            return { id };
          },
        },
        b2b_company_payment_options: {
          listBankTransferSettings: async () => [],
          listPaymentShopCatalogs: async () => [],
          listPaymentPolicyOverrides: async () => [],
          listCompanyPaymentPolicies: async () =>
            methods === undefined ? [] : [{ methods, version: 2 }],
        },
        payment: {
          listPaymentProviders: async () =>
            enabled.map((id) => ({ id, is_enabled: true })),
        },
      })[name],
  }) as any;
test("missing company policy grants no payment options", async () => {
  assert.deepEqual(await getPaymentOptions(fake(undefined), "A"), []);
  await assert.rejects(
    requirePaymentOption(fake(undefined), "A", "card"),
    /not available/,
  );
});
test("confirmation uses current enabled policy and requires exact method code", async () => {
  assert.equal(
    (await requirePaymentOption(fake([card, bank]), "A", "bank_transfer"))
      .provider_id,
    "pp_bank",
  );
  await assert.rejects(
    requirePaymentOption(fake([card]), "A", "bank_transfer"),
    /not available/,
  );
  await assert.rejects(
    requirePaymentOption(fake([card], []), "A", "card"),
    /not available/,
  );
  await assert.rejects(
    requirePaymentOption(fake([card]), "B", "card"),
    /Missing company/,
  );
});
test("policy rejects duplicate codes, unknown fields, invalid kinds and unbounded instructions", () => {
  assert.equal(paymentMethodsSchema.safeParse([card, bank]).success, true);
  assert.equal(paymentMethodsSchema.safeParse([card, card]).success, false);
  assert.equal(
    paymentMethodsSchema.safeParse([card, { ...card, code: "other" }]).success,
    true,
  );
  assert.equal(
    paymentMethodsSchema.safeParse([{ ...card, kind: "anything" }]).success,
    false,
  );
  assert.equal(
    paymentMethodsSchema.safeParse([{ ...card, secret: "private" }]).success,
    false,
  );
  assert.equal(
    paymentMethodsSchema.safeParse([
      { ...bank, instructions: "x".repeat(2001) },
    ]).success,
    false,
  );
});
test("existing business carts recheck all processable session providers after option removal", async () => {
  const cart = {
    metadata: { b2b_context: { company_id: "A" } },
    payment_collection: {
      payment_sessions: [
        { provider_id: "pp_bank", status: "pending_authorization" },
      ],
    },
  };
  await assertCartPaymentPolicy(fake([card, bank]), cart);
  await assert.rejects(
    assertCartPaymentPolicy(fake([card]), cart),
    /not available/,
  );
  await assertCartPaymentPolicy(fake([card]), {
    ...cart,
    payment_collection: {
      payment_sessions: [
        { provider_id: "pp_bank", status: "canceled" },
        { provider_id: "pp_card", status: "pending" },
      ],
    },
  });
  await assertCartPaymentPolicy(fake(undefined), {
    metadata: {},
    payment_collection: cart.payment_collection,
  });
});

test("disabling bank transfer removes both direct and mixed bank schedules from new checkout", async () => {
  const nativeBank = { ...bank, provider_id: "pp_bank-transfer_bank" };
  const mixed = {
    ...card,
    code: "deposit",
    terms: {
      confirmation: "commitment",
      release: "commitment",
      installments: [
        {
          code: "card",
          share: 1,
          provider_id: "pp_card",
          due: { event: "confirmation" },
        },
        {
          code: "bank",
          share: 1,
          provider_id: "pp_bank-transfer_bank",
          due: { event: "invoice" },
        },
      ],
    },
  };
  let enabled = false;
  const base = fake(
    [card, nativeBank, mixed],
    ["pp_card", "pp_bank-transfer_bank"],
  );
  const service = base.resolve("b2b_company_payment_options");
  const resolve = base.resolve;
  base.hasRegistration = (name: string) => name === "bank_transfer";
  base.resolve = (name: string) =>
    ["b2b_company_payment_options", "bank_transfer"].includes(name)
      ? service
      : resolve(name);
  service.listBankTransferSettings = async () => [{ settings: { enabled } }];
  assert.deepEqual(
    (await getPaymentOptions(base, "A")).map((m) => m.code),
    ["card"],
  );
  enabled = true;
  assert.deepEqual(
    (await getPaymentOptions(base, "A")).map((m) => m.code),
    ["card", "bank_transfer", "deposit"],
  );
});
