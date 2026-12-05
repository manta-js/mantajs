import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bankSettingsSchema,
  getBankSettings,
  saveBankSettings,
  prepareBankSubmission,
  completeBankSubmission,
  getBankTransferState,
  uploadBankProof,
  reviewBankTransfer,
} from "../src/lib/bank-transfer.ts";
function fixture() {
  const tables: Record<string, any[]> = {
    settings: [],
    proofs: [],
    submissions: [],
  };
  let id = 0;
  const order: any = {
    id: "order",
    customer_id: "alice",
    is_draft_order: true,
    status: "draft",
    total: 100,
    currency_code: "eur",
    metadata: { b2b_context: { company_id: "A" } },
  };
  const svc: any = {};
  for (const [plural, table] of [
    ["BankTransferSettings", "settings"],
    ["BankTransferProofs", "proofs"],
    ["BankTransferSubmissions", "submissions"],
  ]) {
    svc["list" + plural] = async (f: any = {}, config: any = {}) => {
      const rows = tables[table].filter((r) =>
        Object.entries(f).every(([k, v]) => r[k] === v),
      );
      return config.order?.created_at === "DESC"
        ? rows.slice().reverse()
        : rows;
    };
    svc["create" + plural] = async (v: any) => {
      const r = { id: "id" + ++id, ...v };
      tables[table].push(r);
      return r;
    };
    svc["update" + plural] = async (v: any) =>
      Object.assign(
        tables[table].find((r) => r.id === v.id),
        v,
      );
    svc["delete" + plural] = async (ids: any) => {
      tables[table] = tables[table].filter(
        (r) => !(Array.isArray(ids) ? ids : [ids]).includes(r.id),
      );
    };
  }
  svc.listOrderPaymentSchedules = async () => [];
  const commercial: any[] = [];
  const company = Object.create(svc);
  company.listBankTransferSettings = async () => commercial;
  company.createBankTransferSettings = async (v: any) => {
    const row = { id: "policy", ...v };
    commercial.push(row);
    return row;
  };
  company.updateBankTransferSettings = async (v: any) =>
    Object.assign(commercial[0], v);
  const scope: any = {
    hasRegistration: (name: string) => name === "bank_transfer",
    resolve: (name: string) =>
      (
        ({
          b2b_company_payment_options: company,
          bank_transfer: svc,
          customer: { retrieveCustomer: async () => ({ id: "alice" }) },
          query: { graph: async () => ({ data: [order] }) },
          b2b_core: {
            retrieveCompany: async () => ({ status: "active" }),
            listBuyers: async () => [{ active: true, customer_id: "alice" }],
            listOrderContexts: async () => [{ company_id: "A" }],
          },
          locking: { execute: async (_key: string, fn: any) => fn() },
        }) as any
      )[name],
  };
  return { scope, svc, tables, order };
}
const input = {
  company_id: "A",
  order_id: "order",
  customer_id: "alice",
  providers: ["pp_bank-transfer_bank"],
};
test("default virement acceptance is customer commitment but funds are required to prepare", async () => {
  const f = fixture();
  assert.deepEqual(await getBankSettings(f.scope), {
    enabled: true,
    instructions: "",
    proof_required: false,
    acceptance: "customer",
    release: "funds",
  });
  await prepareBankSubmission(f.scope, input);
  f.order.is_draft_order = false;
  await completeBankSubmission(f.scope, "order");
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.accepted, true);
  assert.equal(state?.preparation_allowed, false);
});
test("required proof blocks commitment, safe proof stores metadata, merchant review does not receive funds", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    {
      enabled: true,
      proof_required: true,
      acceptance: "merchant",
      release: "accepted",
    },
    "merchant",
  );
  await assert.rejects(
    prepareBankSubmission(f.scope, input),
    /proof|justificatif/i,
  );
  await assert.rejects(
    uploadBankProof(f.scope, {
      ...input,
      filename: "proof.pdf",
      content_base64: Buffer.from("not pdf").toString("base64"),
    }),
    /PDF|file|fichier/i,
  );
  const proof = await uploadBankProof(f.scope, {
    ...input,
    filename: "proof.pdf",
    content_base64: Buffer.from("%PDF-1.4\nproof").toString("base64"),
  });
  assert.equal(proof.filename, "proof.pdf");
  assert.equal((proof as any).content_base64, undefined);
  await prepareBankSubmission(f.scope, input);
  f.order.is_draft_order = false;
  await completeBankSubmission(f.scope, "order");
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
  await reviewBankTransfer(f.scope, {
    company_id: "A",
    order_id: "order",
    actor_id: "merchant",
    action: "approve",
  });
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.accepted, true);
  assert.equal(state?.preparation_allowed, true);
  assert.equal(f.tables.submissions[0].status, "approved");
});
test("disabled bank blocks new commitments and unrelated card provider is ignored", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    {
      enabled: false,
      proof_required: false,
      acceptance: "customer",
      release: "funds",
    },
    "merchant",
  );
  await assert.rejects(
    prepareBankSubmission(f.scope, input),
    /disabled|désactiv/i,
  );
  assert.equal(
    await prepareBankSubmission(f.scope, {
      ...input,
      providers: ["pp_stripe_stripe"],
    }),
    null,
  );
  assert.equal(
    bankSettingsSchema.safeParse({ acceptance: "surprise" }).success,
    false,
  );
});
test("proof is bound to commercial draft values and frozen accepted settings survive later settings changes", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    {
      enabled: true,
      proof_required: true,
      acceptance: "merchant",
      release: "accepted",
    },
    "merchant",
  );
  await uploadBankProof(f.scope, {
    ...input,
    filename: "proof.pdf",
    content_base64: Buffer.from("%PDF-1.4\nproof").toString("base64"),
  });
  f.order.total = 110;
  await assert.rejects(
    prepareBankSubmission(f.scope, input),
    /no longer matches/i,
  );
  await uploadBankProof(f.scope, {
    ...input,
    filename: "proof-new.pdf",
    content_base64: Buffer.from("%PDF-1.4\nproofnew").toString("base64"),
  });
  await prepareBankSubmission(f.scope, input);
  f.order.is_draft_order = false;
  await completeBankSubmission(f.scope, "order");
  await saveBankSettings(
    f.scope,
    {
      enabled: false,
      proof_required: false,
      acceptance: "customer",
      release: "funds",
    },
    "merchant",
  );
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.acceptance, "merchant");
  assert.equal(state?.proof_required, true);
  assert.equal(state?.accepted, false);
  await reviewBankTransfer(f.scope, {
    company_id: "A",
    order_id: "order",
    actor_id: "merchant",
    action: "reject",
    reason: "Illisible",
  });
  await uploadBankProof(f.scope, {
    ...input,
    filename: "proof-replacement.pdf",
    content_base64: Buffer.from("%PDF-1.4\nreplacement").toString("base64"),
  });
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.status,
    "pending",
  );
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
});
test("funds acceptance waits for full recorded settlement even after proof approval", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    {
      enabled: true,
      proof_required: false,
      acceptance: "funds",
      release: "funds",
    },
    "merchant",
  );
  await prepareBankSubmission(f.scope, input);
  f.order.is_draft_order = false;
  await completeBankSubmission(f.scope, "order");
  const schedule = {
    id: "schedule",
    order_id: "order",
    currency_code: "eur",
    status: "active",
    native_total: 100,
    snapshot: { release: "paid" },
  };
  let paid = 30;
  f.order.payment_collections = [
    {
      payments: [
        {
          captures: [
            {
              id: "capture",
              get amount() {
                return paid;
              },
            },
          ],
          refunds: [],
        },
      ],
    },
  ];
  f.svc.listOrderPaymentSchedules = async () => [schedule];
  f.svc.listPaymentInstallments = async () => [
    { code: "full", amount: 100, paid, due_at: null },
  ];
  f.svc.listPaymentRequests = async () => [];
  f.svc.listPaymentAllocations = async () => [];
  await reviewBankTransfer(f.scope, {
    company_id: "A",
    order_id: "order",
    actor_id: "merchant",
    action: "approve",
  });
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
  paid = 100;
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.accepted, true);
  assert.equal(state?.preparation_allowed, true);
});

test("private proof accepts the advertised 5 MB limit without a regex stack overflow", async () => {
  const f = fixture();
  const bytes = Buffer.alloc(5 * 1024 * 1024, 65);
  bytes.write("%PDF-1.4");
  const proof = await uploadBankProof(f.scope, {
    ...input,
    filename: "large.pdf",
    content_base64: bytes.toString("base64"),
  });
  assert.equal(proof?.size, bytes.length);
  await assert.rejects(
    uploadBankProof(f.scope, {
      ...input,
      filename: "too-large.pdf",
      content_base64: Buffer.concat([bytes, Buffer.from("A")]).toString(
        "base64",
      ),
    }),
    /exceeds 5 MB/,
  );
});
