import assert from "node:assert/strict";
import test from "node:test";
import { createPropositionPanel } from "../src/propositions.ts";

async function panel(overrides: Record<string, any> = {}) {
  const proposition: any = { id: "quote_1", status: "published", revision: 3,
    payment_options: [], payment_policy_version: null, expired: false,
    draft_order: { id: "order_1", total: 42, currency_code: "eur", items: [{ title: "Published item", quantity: 1, unit_price: 42 }] }, ...overrides };
  const calls: any[] = [], pending: Promise<void>[] = [];
  let confirmed = 0;
  const controller = createPropositionPanel({ companyId: () => "company_1", companyLabel: () => "Company one",
    disabled: () => false, render: () => {}, onConfirmed: async () => { confirmed++; },
    onTransferred: () => {}, onTransferPending: () => {},
    handle: (fn) => { const task = fn(); pending.push(task); return task; },
    request: async (path, method, body) => {
      calls.push({ path, method, body });
      if (path.endsWith("/quote-settings")) return { quote_settings: {} };
      if (path.endsWith("/confirm")) return { proposition: { ...proposition, status: "confirmed", order_id: "order_1" }, order: { id: "order_1", display_id: 12 } };
      return { quotes: [proposition] };
    },
  });
  await controller.load(); calls.length = 0;
  return { controller, calls, get confirmed() { return confirmed; }, submit: async () => {
    const form = new EventTarget();
    const original = globalThis.document;
    globalThis.document = { getElementById: (id: string) => id === "proposition-confirm" ? form : null,
      querySelectorAll: () => [] } as any;
    try { controller.bind(); form.dispatchEvent(new Event("submit", { cancelable: true })); await Promise.all(pending); }
    finally { globalThis.document = original; }
  } };
}

const confirmForm = (markup: string) => markup.match(/<form id="proposition-confirm">([\s\S]*?)<\/form>/)?.[1] ?? "";

test("Core-only published offer renders enabled commercial confirmation without a payment selector", async () => {
  const p = await panel(); const form = confirmForm(p.controller.markup());
  assert.match(form, /Confirmer la commande/);
  assert.doesNotMatch(form, /<button[^>]*disabled/);
  assert.doesNotMatch(form, /proposition-payment|Aucun mode de règlement|Confirmer et payer/);
  await p.submit();
  assert.deepEqual(p.calls, [{ path: "/store/b2b/companies/company_1/quotes/quote_1/confirm", method: "POST", body: { revision: 3 } }]);
  assert.equal(p.confirmed, 1);
  const result = p.controller.markup();
  assert.match(result, /Commande confirmée/);
  assert.doesNotMatch(result, /Paiement autorisé|Carte de démonstration/);
});

test("payment composition preserves selected method, policy version and card data", async () => {
  const p = await panel({ payment_policy_version: 4, payment_options: [{ code: "card", label: "Card", provider_id: "pp_demo-card", kind: "immediate" }] });
  assert.match(confirmForm(p.controller.markup()), /proposition-payment/);
  await p.submit();
  assert.deepEqual(p.calls[0].body, { revision: 3, payment_code: "card", payment_policy_version: 4, payment_data: { outcome: "approved" } });
});

test("an empty installed policy or incomplete capability never permits confirmation", async () => {
  for (const policy of [{ payment_policy_version: 4 }, { payment_policy_version: undefined },
    { payment_policy_version: undefined, payment_options: [{ code: "card", label: "Card" }] },
    { payment_policy_version: null, payment_options: undefined }]) {
    const p = await panel(policy);
    assert.match(confirmForm(p.controller.markup()), /<button[^>]*disabled/);
    await p.submit(); assert.deepEqual(p.calls, []);
  }
});

test("draft revisions, closed offers and expired publications cannot submit even through a forced event", async () => {
  for (const state of [{ status: "draft" }, { status: "changes_requested" }, { status: "confirmed" }, { expired: true }]) {
    const p = await panel(state);
    assert.equal(confirmForm(p.controller.markup()), "");
    await p.submit(); assert.deepEqual(p.calls, []);
  }
});
