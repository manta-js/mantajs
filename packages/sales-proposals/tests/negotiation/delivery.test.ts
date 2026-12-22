import test from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  requestOfferDelivery,
  processOfferDelivery,
  processPendingOfferDeliveries,
} from "../../src/negotiation/lib/delivery";

function fixture(configured = true) {
  const records: any[] = [];
  const features = new Set(["sales-proposals"]);
  const receipts: any[] = [];
  const submitted: any[] = [];
  let render: ((input: any) => any) | undefined;
  let sends = 0;
  let mode = "success";
  let buyerActive = true;
  let transactionEmail = "synthetic@example.invalid";
  const p: any = {
    id: "p1",
    origin: "merchant",
    company_id: "c1",
    customer_id: "cus1",
    revision: 2,
    status: "published",
    draft_order_id: "ord1",
    published_snapshot: { email: "synthetic@example.invalid" },
  };
  const delivery: any = {
    emailTemplate: () => (configured ? "synthetic-template" : null),
    emailContent: async (input: any) => render?.(input) ?? null,
    listDeliveryRequests: async (filter: any) =>
      records.filter((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v),
      ),
    createDeliveryRequests: async (data: any) => {
      const r = { id: "d1", ...data };
      records.push(r);
      return r;
    },
    retrieveDeliveryRequest: async () => records[0],
    updateDeliveryRequests: async (data: any) =>
      Object.assign(records[0], data),
  };
  const services: any = {
    b2b_offer_delivery: delivery,
    b2b_proposition_management: {
      retrieveProposition: async () => p,
      negotiationFeatures: features,
    },
    b2b_core: {
      retrieveCompany: async () => ({ id: "c1", status: "active" }),
      listBuyers: async () => [
        { company_id: "c1", customer_id: "cus1", active: buyerActive },
      ],
    },
    customer: { retrieveCustomer: async () => ({ id: "cus1" }) },
    query: {
      graph: async () => ({
        data: [{ id: "ord1", email: transactionEmail, customer_id: "cus1" }],
      }),
    },
    b2b_proposition_financial_connection: {
      transaction: async (fn: any) =>
        fn({ raw: async () => ({ rows: [{ acquired: true }] }) }),
    },
    notification: {
      listNotifications: async () => receipts,
      createNotifications: async (data: any) => {
        sends++;
        submitted.push(data);
        if (mode === "unknown") throw Error("sensitive raw provider failure");
        const receipt = {
          id: "noti1",
          idempotency_key: data.idempotency_key,
          status: mode,
        };
        receipts.push(receipt);
        return receipt;
      },
    },
  };
  return {
    scope: { resolve: (key: string) => services[key] } as any,
    p,
    records,
    features,
    receipts,
    submitted,
    render: (callback: (input: any) => any) => {
      render = callback;
    },
    sends: () => sends,
    mode: (value: string) => {
      mode = value;
    },
    revoke: () => {
      buyerActive = false;
    },
    contactChanged: () => {
      transactionEmail = "changed@example.invalid";
    },
    disable: () => {
      configured = false;
    },
  };
}
const body = { revision: 2, channel: "email" };
const key = "synthetic-request-key-001";

test("disabled capability fails explicitly without queueing", async () => {
  const f = fixture(false);
  await assert.rejects(
    requestOfferDelivery(f.scope, "c1", "p1", body, key),
    /not configured/,
  );
  assert.equal(f.records.length, 0);
});
test("invalid keys, arbitrary recipients, and foreign Company cannot queue", async () => {
  const f = fixture();
  await assert.rejects(
    requestOfferDelivery(f.scope, "c1", "p1", body, "short"),
  );
  await assert.rejects(
    requestOfferDelivery(
      f.scope,
      "c1",
      "p1",
      { ...body, to: "arbitrary@example.invalid" },
      key,
    ),
  );
  await assert.rejects(
    requestOfferDelivery(f.scope, "foreign", "p1", body, key),
  );
  assert.equal(f.records.length, 0);
});
test("same request is queued once and submitted once", async () => {
  const f = fixture();
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  assert.equal(f.records.length, 1);
  await processOfferDelivery(f.scope, "d1");
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "submitted");
  assert.equal(f.sends(), 1);
});
test("revision change supersedes queued request before any send", async () => {
  const f = fixture();
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  f.p.revision++;
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "superseded");
  assert.equal(f.sends(), 0);
});
test("expiry stops pending delivery without changing commercial status", async () => {
  const f = fixture();
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  f.p.expires_at = "2000-01-01T00:00:00Z";
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "superseded");
  assert.equal(f.p.status, "published");
  assert.equal(f.sends(), 0);
});
test("revoked access and a changed transaction contact stop pending sends", async () => {
  for (const mutation of ["revoke", "contactChanged"] as const) {
    const f = fixture();
    await requestOfferDelivery(f.scope, "c1", "p1", body, key);
    f[mutation]();
    await processOfferDelivery(f.scope, "d1");
    assert.equal(f.records[0].state, "superseded");
    assert.equal(f.sends(), 0);
  }
});
test("disabled configuration after queueing records failure without affecting publication", async () => {
  const f = fixture();
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  f.disable();
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "failed");
  assert.equal(f.p.status, "published");
  assert.equal(f.sends(), 0);
});
test("explicit provider failure and unknown outcome never automatically retry", async () => {
  for (const mode of ["failure", "unknown"]) {
    const f = fixture();
    f.mode(mode);
    await requestOfferDelivery(f.scope, "c1", "p1", body, key);
    await processOfferDelivery(f.scope, "d1");
    await processOfferDelivery(f.scope, "d1");
    assert.equal(
      f.records[0].state,
      mode === "failure" ? "failed" : "requires_review",
    );
    assert.equal(f.sends(), 1);
    assert.ok(!JSON.stringify(f.records).includes("sensitive"));
  }
});
test("native success is recovered without sending and pending requires review", async () => {
  for (const status of ["success", "pending", "failure"]) {
    const f = fixture();
    await requestOfferDelivery(f.scope, "c1", "p1", body, key);
    f.receipts.push({ id: "native1", status });
    await processOfferDelivery(f.scope, "d1");
    assert.equal(
      f.records[0].state,
      status === "success"
        ? "submitted"
        : status === "failure"
          ? "failed"
          : "requires_review",
    );
    assert.equal(f.sends(), 0);
  }
});
test("an unknown request can recover an eventual success receipt without resending", async () => {
  const f = fixture();
  f.mode("unknown");
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "requires_review");
  f.receipts.push({ id: "late-receipt", status: "success" });
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "submitted");
  assert.equal(f.sends(), 1);
});

test("a merchant can email the published transaction contact without inventing a Customer account", async () => {
  const f = fixture();
  f.p.origin = "merchant";
  f.p.customer_id = null;
  const resolve = f.scope.resolve;
  f.scope.resolve = (key: string) =>
    key === "query"
      ? {
          graph: async () => ({
            data: [
              {
                id: "ord1",
                email: "synthetic@example.invalid",
                customer_id: null,
              },
            ],
          }),
        }
      : resolve(key);
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.records[0].state, "submitted");
  assert.equal(f.sends(), 1);
});

test("configured render content goes through native Notification and keeps routing server-derived", async () => {
  const f = fixture();
  f.render((input) => {
    assert.deepEqual(input, {
      company_id: "c1",
      proposition_id: "p1",
      revision: 2,
    });
    return {
      subject: "Published offer",
      html: "<p>Published offer</p>",
      text: "Published offer",
    };
  });
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.submitted[0].content.subject, "Published offer");
  assert.equal(f.submitted[0].to, "synthetic@example.invalid");
  assert.equal(f.submitted[0].template, "synthetic-template");
  assert.equal(f.records[0].state, "submitted");
});

test("template rendering failure has no provider effect and stores no raw error", async () => {
  const f = fixture();
  f.render(() => {
    throw new Error("private-brand-secret");
  });
  await requestOfferDelivery(f.scope, "c1", "p1", body, key);
  await processOfferDelivery(f.scope, "d1");
  assert.equal(f.sends(), 0);
  assert.equal(f.records[0].state, "failed");
  assert.equal(f.records[0].last_error, "offer_delivery_template_failed");
  assert.ok(!JSON.stringify(f.records).includes("private-brand-secret"));
});

test("an unknown origin cannot be delivered",async()=>{
  const f=fixture();
  f.p.origin="invalid";
  await assert.rejects(requestOfferDelivery(f.scope,"c1","p1",body,key),(e:any)=>e.type==="not_found");
  assert.equal(f.records.length,0);
  assert.equal(f.sends(),0);
});
for (const origin of ["merchant","customer"]) test("the single plugin delivers "+origin+" exactly once without an independent facade",async()=>{
  const f=fixture();
  f.features.clear();
  f.p.origin=origin;
  await requestOfferDelivery(f.scope,"c1","p1",body,key);
  await processOfferDelivery(f.scope,"d1");
  await processOfferDelivery(f.scope,"d1");
  assert.equal(f.records[0].state,"submitted");
  assert.equal(f.sends(),1);
});
test("receipt reconciliation continues without a second facade or resending",async()=>{
  const f=fixture();
  await requestOfferDelivery(f.scope,"c1","p1",body,key);
  f.mode("unknown");
  await processOfferDelivery(f.scope,"d1");
  assert.equal(f.records[0].state,"requires_review");
  f.receipts.push({id:"native1",status:"success"});
  f.features.clear();
  await processOfferDelivery(f.scope,"d1");
  assert.equal(f.records[0].state,"submitted");
  assert.equal(f.sends(),1);
});
test("both origins share the bounded scheduler batch",async()=>{
  const f=fixture();
  await requestOfferDelivery(f.scope,"c1","p1",body,key);
  const service=f.scope.resolve("b2b_offer_delivery");
  const calls:string[]=[];
  service.listDeliveryRequests=async(filters:Record<string,string>,options:{take:number})=>{
    calls.push(filters.state);
    assert.equal(options.take,1);
    return filters.state==="pending"? f.records:[];
  };
  await processPendingOfferDeliveries(f.scope,1);
  assert.deepEqual(calls,["pending"]);
  assert.equal(f.sends(),1);
});
