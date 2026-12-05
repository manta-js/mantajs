import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";

// Characterization of the actual pinned provider, without an API call or real key.
// This proves local event semantics, not a Stripe settlement/mandate integration.
const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve("@medusajs/payment-stripe"));
const StripeProvider = require(
  path.join(root, "services/stripe-provider"),
).default;
const Stripe = require("stripe");
const secret = "whsec_local_contract_only";
const stripe = new Stripe("sk_test_local_contract_only");
const provider = new StripeProvider(
  {},
  {
    apiKey: "sk_test_local_contract_only",
    webhookSecret: secret,
    capture: true,
    asyncPaymentMethodTypes: ["sepa_debit"],
  },
);

function webhook(type: string, overrides: Record<string, unknown> = {}) {
  const payload = JSON.stringify({
    id: "evt_local_contract",
    object: "event",
    type,
    data: {
      object: {
        id: "pi_local_contract",
        object: "payment_intent",
        currency: "eur",
        amount: 12345,
        payment_method: { id: "pm_local_contract", type: "sepa_debit" },
        metadata: { session_id: "payses_local_contract" },
        ...overrides,
      },
    },
  });
  return {
    data: JSON.parse(payload),
    rawData: Buffer.from(payload),
    headers: {
      "stripe-signature": stripe.webhooks.generateTestHeaderString({
        payload,
        secret,
      }),
    },
  };
}

test("native Stripe SEPA processing is pending authorization, never captured", async () => {
  const event = await provider.getWebhookActionAndData(
    webhook("payment_intent.processing"),
  );
  assert.equal(event.action, "pending_authorization");
  assert.equal(event.data.session_id, "payses_local_contract");
  assert.equal(Number(event.data.amount), 123.45);
});

test("native Stripe async success and failure remain separate financial events", async () => {
  assert.equal(
    (
      await provider.getWebhookActionAndData(
        webhook("payment_intent.succeeded"),
      )
    ).action,
    "captured",
  );
  assert.equal(
    (
      await provider.getWebhookActionAndData(
        webhook("payment_intent.payment_failed"),
      )
    ).action,
    "failed",
  );
});

test("native Stripe ignores foreign intents and rejects unsigned payloads", async () => {
  assert.equal(
    (
      await provider.getWebhookActionAndData(
        webhook("payment_intent.succeeded", { metadata: {} }),
      )
    ).action,
    "not_supported",
  );
  const invalid = webhook("payment_intent.succeeded");
  invalid.headers["stripe-signature"] = "invalid";
  await assert.rejects(
    provider.getWebhookActionAndData(invalid),
    /constructWebhookEvent/,
  );
});
