import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getBankSettings,
  saveBankSettings,
  uploadBankProof,
  prepareBankSubmission,
  completeBankSubmission,
  getBankTransferState,
  getBankTransferProjections,
  reviewBankTransfer,
  prepareCartBankIntent,
  bindCartBankIntent,
  compensateCartBankBinding,
  bankSettingsSchema,
} from "../src/lib/bank-transfer.ts";
import { bankFulfillmentGate } from "../src/lib/fulfillment-gate.ts";
function fixture() {
  const tables: Record<string, any[]> = {
    settings: [],
    proofs: [],
    submissions: [],
    intents: [],
    receipts: [],
  };
  let next = 0;
  const order: any = {
    id: "order",
    customer_id: "alice",
    status: "pending",
    is_draft_order: false,
    currency_code: "eur",
    total: 100,
    items: [{ id: "ol", quantity: 1, unit_price: 100 }],
    payment_collections: [],
  };
  const cart: any = {
    id: "cart",
    customer_id: "alice",
    currency_code: "eur",
    total: 100,
    items: [{ id: "cl", quantity: 1, unit_price: 100 }],
    payment_collection: {
      payment_sessions: [
        {
          provider_id: "pp_bank-transfer_bank",
          amount: 100,
          currency_code: "eur",
        },
      ],
    },
  };
  const service: any = {};
  for (const [name, table] of [
    ["BankTransferSettings", "settings"],
    ["BankTransferProofs", "proofs"],
    ["BankTransferSubmissions", "submissions"],
    ["BankTransferIntents", "intents"],
    ["BankTransferReceipts", "receipts"],
  ]) {
    service["list" + name] = async (f: any = {}, c: any = {}) => {
      let rows = tables[table].filter((row) =>
        Object.entries(f).every(([k, v]) =>
          Array.isArray(v) ? v.includes(row[k]) : row[k] === v,
        ),
      );
      if (c.order?.created_at === "DESC") rows = rows.slice().reverse();
      return c.take ? rows.slice(0, c.take) : rows;
    };
    service["create" + name] = async (v: any) => {
      const row = { id: "r" + ++next, ...structuredClone(v) };
      tables[table].push(row);
      return row;
    };
    service["update" + name] = async (v: any) =>
      Object.assign(
        tables[table].find((r) => r.id === v.id),
        structuredClone(v),
      );
    service["delete" + name] = async (id: string) => {
      tables[table] = tables[table].filter((r) => r.id !== id);
    };
  }
  const scope: any = {
    resolve: (name: string) =>
      (
        ({
          bank_transfer: service,
          locking: { execute: async (_k: string, fn: any) => fn() },
          query: {
            graph: async (q: any) => ({
              data:
                q.entity === "order"
                  ? [order]
                  : q.entity === "cart"
                    ? [cart]
                    : [],
            }),
          },
        }) as any
      )[name],
  };
  return { scope, service, tables, order, cart };
}
const pdf = Buffer.from("%PDF-1.4\nProof only").toString("base64");
test("generic settings have no company policy and required evidence remains private", async () => {
  const f = fixture();
  assert.deepEqual(await getBankSettings(f.scope), {
    enabled: true,
    instructions: "",
    proof_required: false,
  });
  assert.equal(
    bankSettingsSchema.safeParse({ acceptance: "merchant" }).success,
    false,
  );
  await saveBankSettings(
    f.scope,
    { enabled: true, instructions: "Account", proof_required: true },
    "merchant",
  );
  await assert.rejects(
    prepareBankSubmission(f.scope, {
      order_id: "order",
      customer_id: "alice",
      providers: ["pp_bank-transfer_bank"],
    }),
    /proof is required/,
  );
  const proof = await uploadBankProof(f.scope, {
    resource_type: "order",
    resource_id: "order",
    customer_id: "alice",
    filename: "proof.pdf",
    content_base64: pdf,
  });
  assert.ok(proof?.id);
  assert.equal("content_base64" in proof!, false);
  assert.equal("company_id" in f.tables.proofs[0], false);
  await prepareBankSubmission(f.scope, {
    order_id: "order",
    customer_id: "alice",
    providers: ["pp_bank-transfer_bank"],
    policy: { acceptance: "merchant", release: "accepted" },
  });
  await completeBankSubmission(f.scope, "order");
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
  const state = await reviewBankTransfer(f.scope, {
    order_id: "order",
    actor_id: "merchant",
    action: "approve",
  });
  assert.equal(state?.accepted, true);
  assert.equal(state?.preparation_allowed, true);
  assert.equal(state?.totals.paid, 0);
});
test("native captures and refunds determine funds; explicit paid release remains strict", async () => {
  const f = fixture();
  await prepareBankSubmission(f.scope, {
    order_id: "order",
    customer_id: "alice",
    providers: ["pp_bank-transfer_bank"],
    policy: {
      acceptance: "customer",
      release: "accepted",
      term_release: "paid",
    },
  });
  await completeBankSubmission(f.scope, "order");
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.preparation_allowed,
    false,
  );
  f.order.payment_collections = [
    { payments: [{ captures: [{ id: "cap", amount: 40 }], refunds: [] }] },
  ];
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.totals.remaining,
    60,
  );
  f.order.payment_collections[0].payments[0].captures.push({
    id: "cap2",
    amount: 60,
  });
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.preparation_allowed,
    true,
  );
  f.order.payment_collections[0].payments[0].refunds = [
    { id: "ref", amount: 10 },
  ];
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.totals.remaining,
    10,
  );
});
test("cart proof binds to native order and compensation restores the original cart evidence", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    { enabled: true, instructions: "Old", proof_required: true },
    "merchant",
  );
  const proof = await uploadBankProof(f.scope, {
    resource_type: "cart",
    resource_id: "cart",
    customer_id: "alice",
    filename: "proof.pdf",
    content_base64: pdf,
  });
  const intent = await prepareCartBankIntent(f.scope, f.cart);
  assert.ok(intent?.id);
  await saveBankSettings(
    f.scope,
    { enabled: false, instructions: "New", proof_required: false },
    "merchant",
  );
  await bindCartBankIntent(f.scope, "order", "cart");
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.proof?.id, proof?.id);
  assert.equal(state?.settings.instructions, "Old");
  assert.equal(state?.settings.proof_required, true);
  assert.equal(f.tables.proofs[0].resource_type, "order");
  await compensateCartBankBinding(f.scope, "order", "cart");
  assert.equal(f.tables.submissions.length, 0);
  assert.equal(f.tables.proofs[0].resource_type, "cart");
  assert.equal(f.tables.intents[0].order_id, null);
});
test("proof validation accepts the 5 MB boundary and refuses spoofed file types and changed carts", async () => {
  const f = fixture();
  const large = Buffer.alloc(5 * 1024 * 1024, 65);
  large.write("%PDF-1.4");
  const p = await uploadBankProof(f.scope, {
    resource_type: "cart",
    resource_id: "cart",
    customer_id: "alice",
    filename: "large.pdf",
    content_base64: large.toString("base64"),
  });
  assert.equal(p?.size, large.length);
  await assert.rejects(
    uploadBankProof(f.scope, {
      resource_type: "cart",
      resource_id: "cart",
      customer_id: "alice",
      filename: "bad.pdf",
      content_base64: Buffer.from("HTML").toString("base64"),
    }),
    /must be a PDF/,
  );
  f.cart.total = 101;
  await assert.rejects(
    prepareCartBankIntent(f.scope, f.cart),
    /amount changed|no longer matches/,
  );
});

test("business cart handling requires an explicit trusted policy; completed intent remains immutable on replay", async () => {
  const f = fixture();
  f.cart.metadata = { b2b_context: { company_id: "A" } };
  await assert.rejects(
    prepareCartBankIntent(f.scope, f.cart),
    /company-scoped/,
  );
  await prepareCartBankIntent(f.scope, f.cart, {
    acceptance: "merchant",
    release: "accepted",
    term_release: "paid",
  });
  f.order.metadata = { b2b_context: { company_id: "A" } };
  assert.equal(await bindCartBankIntent(f.scope, "order", "cart"), null);
  await bindCartBankIntent(f.scope, "order", "cart", true);
  const saved = structuredClone(f.tables.intents[0]);
  f.cart.completed_at = new Date();
  assert.equal(
    await prepareCartBankIntent(f.scope, f.cart, {
      acceptance: "customer",
      release: "accepted",
    }),
    null,
  );
  assert.deepEqual(f.tables.intents[0], saved);
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
});

test("batched projections preserve native funds and pinned proof isolation", async () => {
  const f = fixture();
  const settings = {
    enabled: true,
    proof_required: false,
    instructions: "Merchant",
    acceptance: "customer",
    release: "funds",
  };
  f.tables.submissions.push(
    {
      id: "s1",
      order_id: "order",
      committed: true,
      status: "approved",
      customer_id: "alice",
      settings,
      proof_id: "proof-other",
    },
    {
      id: "s2",
      order_id: "other",
      committed: true,
      status: "pending",
      customer_id: "bob",
      settings,
      proof_id: "proof-other",
    },
  );
  f.tables.proofs.push({
    id: "proof-other",
    resource_type: "order",
    resource_id: "other",
    filename: "private.pdf",
    content_base64: "PRIVATE",
  });
  const orders = [
    {
      ...f.order,
      payment_collections: [
        {
          payments: [
            {
              captures: [{ id: "cap", amount: 50 }],
              refunds: [{ id: "refund", amount: 10 }],
            },
          ],
        },
      ],
    },
    { ...f.order, id: "other", customer_id: "bob" },
  ];
  let orderReads = 0;
  const scope = {
    resolve: (name: string) =>
      name === "query"
        ? {
            graph: async () => {
              orderReads++;
              return { data: orders };
            },
          }
        : f.scope.resolve(name),
  } as any;
  const projections = await getBankTransferProjections(scope, [
    "order",
    "other",
  ]);
  assert.equal(orderReads, 1, "An Admin page uses one native order batch");
  assert.equal(projections.get("order")?.state?.totals.paid, 40);
  assert.equal(projections.get("order")?.state?.totals.remaining, 60);
  assert.equal(
    projections.get("order")?.state?.proof,
    null,
    "A pinned foreign proof is not exposed",
  );
  assert.equal(projections.get("other")?.state?.proof?.filename, "private.pdf");
  assert.ok(!JSON.stringify([...projections.values()]).includes("PRIVATE"));
});

test("binding refuses a same-total cart mutation after intent preparation", async () => {
  const f = fixture();
  await prepareCartBankIntent(f.scope, f.cart);
  f.cart.shipping_address = {
    address_1: "Changed after validation",
    country_code: "fr",
  };
  f.order.shipping_address = f.cart.shipping_address;
  await assert.rejects(
    bindCartBankIntent(f.scope, "order", "cart"),
    /cart.*changed|no longer matches/i,
  );
  assert.equal(f.tables.submissions.length, 0);
});
test("accepted receiving instructions match the provider session after a merchant edit", async () => {
  const f = fixture();
  f.cart.payment_collection.payment_sessions[0].data = {
    instructions: "Original merchant destination",
  };
  await saveBankSettings(
    f.scope,
    {
      enabled: true,
      proof_required: false,
      instructions: "New merchant destination",
    },
    "merchant",
  );
  const intent = await prepareCartBankIntent(f.scope, f.cart);
  assert.equal(intent?.settings.instructions, "Original merchant destination");
});

test("forged order metadata never skips the bank preparation gate", async () => {
  const f = fixture();
  await prepareCartBankIntent(f.scope, f.cart);
  await bindCartBankIntent(f.scope, "order", "cart");
  assert.equal((await getBankTransferState(f.scope, "order"))?.preparation_allowed, false);
  // Admin-editable metadata claims a Company order; no Core attribution exists.
  f.order.metadata = { b2b_context: { company_id: "A", customer_id: "alice" } };
  const contexts: Record<string, any[]> = {};
  const installed = new Set<string>();
  const scope = {
    hasRegistration: (name: string) => installed.has(name),
    resolve: (name: string) =>
      name === "b2b_core"
        ? {
            listOrderContexts: async (f: any) => contexts[f.order_id] ?? [],
          }
        : f.scope.resolve(name),
  };
  const gate = async (path: string) => {
    let passed = false;
    await bankFulfillmentGate(
      { method: "POST", originalUrl: path, scope },
      {},
      () => (passed = true),
    );
    return passed;
  };
  const blocked = (path: string) =>
    assert.rejects(gate(path), /preparation|funds|awaiting|confirm/i, path);
  const paths = [
    "/admin/orders/order/fulfillments",
    "/admin/b2b/orders/order/fulfillments/ful_1/shipments",
  ];
  // Without Core, with Core alone, and with both adapters but no attribution.
  for (const names of [[], ["b2b_core"], ["b2b_core", "b2b_company_payment_options"]]) {
    installed.clear();
    names.forEach((name) => installed.add(name));
    for (const path of paths) await blocked(path);
  }
  // A Core attribution without the Company payment adapter keeps the bank gate.
  contexts.order = [{ order_id: "order", company_id: "A" }];
  installed.delete("b2b_company_payment_options");
  for (const path of paths) await blocked(path);
  // Attributed and adapter installed: the Company payment gate decides.
  installed.add("b2b_company_payment_options");
  for (const path of paths) assert.equal(await gate(path), true, path);
});
