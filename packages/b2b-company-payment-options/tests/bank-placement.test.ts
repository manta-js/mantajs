import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import CoreModule, { B2B_CORE } from "@mantajs/core/modules/b2b-core";
import companyOrderPlaced from "@mantajs/core/subscribers/company-order-placed";
import { Modules } from "@medusajs/framework/utils";
import { recordBankCartPlacement } from "../src/lib/bank-placement";

function fixture() {
  const context: any = {
    id: "ctx_A",
    order_id: "order_A",
    company_id: "company_A",
    customer_id: "creator",
    origin: "store",
    snapshot_version: 7,
    snapshot: {
      company: { id: "company_A", name: "Historic company" },
      contact_email: "historic@example.test",
    },
    placed_by_actor_type: null,
    placed_by_actor_id: null,
  };
  const contexts = [context];
  const active = new Set(["finisher", "retry"]);
  const messages: any[] = [];
  const repository = {
    getFreshManager: () => ({}),
    serialize: async (value: any) => value,
    transaction: async (work: any) => work({ execute: async () => [] }),
  };
  const filter = (rows: any[], input: any) =>
    rows.filter((row) =>
      Object.entries(input).every(([key, value]) => row[key] === value),
    );
  const companies = ["company_A", "company_B"].map((id) => ({
    id,
    status: "active",
  }));
  const events = {
    emit: async (message: any) => {
      messages.push(message);
    },
  };
  const service = new CoreModule.service({
    baseRepository: repository,
    event_bus: events,
    b2bCompanyService: {
      retrieve: async (id: string) =>
        companies.find((company) => company.id === id),
      list: async (input: any) => filter(companies, input),
    },
    b2bBuyerService: {
      list: async (input: any) =>
        active.has(input.customer_id)
          ? [
              {
                company_id: input.company_id,
                customer_id: input.customer_id,
                active: true,
              },
            ]
          : [],
    },
    b2bOrderContextService: {
      list: async (input: any) => filter(contexts, input),
      update: async (changes: any[]) =>
        changes.map((change) =>
          Object.assign(
            contexts.find((row) => row.id === change.selector.id)!,
            change.data,
          ),
        ),
      create: async () => {
        throw new Error("The adapter must not invent an attribution");
      },
    },
  } as any);
  const scope: any = {
    resolve: (key: string) => {
      if (key === B2B_CORE) return service;
      if (key === Modules.CUSTOMER)
        return { retrieveCustomer: async (id: string) => ({ id }) };
      if (key === Modules.EVENT_BUS) return events;
      throw new Error(`Unexpected dependency: ${key}`);
    },
  };
  const delivery = () =>
    companyOrderPlaced({
      event: { name: "order.placed", data: { id: "order_A" } },
      container: scope,
    } as any);
  return { context, contexts, active, messages, scope, delivery };
}
const input = {
  order_id: "order_A",
  company_id: "company_A",
  customer_id: "finisher",
};

test("bank completion persists the active colleague before the native placement event, preserving the revoked creator and snapshot", async () => {
  const f = fixture();
  const snapshot = structuredClone(f.context.snapshot);
  await recordBankCartPlacement(f.scope, input);
  assert.equal(f.context.placed_by_actor_type, "customer");
  assert.equal(f.context.placed_by_actor_id, "finisher");
  assert.equal(f.context.customer_id, "creator");
  assert.equal(f.context.origin, "store");
  assert.equal(f.context.snapshot_version, 7);
  assert.deepEqual(f.context.snapshot, snapshot);
  assert.equal(
    f.messages.filter((message) => message.name === "b2b.order.placed").length,
    0,
  );
  await f.delivery();
  assert.deepEqual(
    f.messages.find((message) => message.name === "b2b.order.placed")?.data,
    {
      id: "order_A",
      order_id: "order_A",
      company_id: "company_A",
      customer_id: "creator",
      placed_by_actor_type: "customer",
      placed_by_actor_id: "finisher",
      origin: "store",
      event_id: "b2b.order.placed:order_A",
    },
  );
});

test("bank placement retries preserve the first finishing actor through Core's public attachment service", async () => {
  const f = fixture();
  await recordBankCartPlacement(f.scope, input);
  await recordBankCartPlacement(f.scope, { ...input, customer_id: "retry" });
  assert.equal(f.context.placed_by_actor_id, "finisher");
  assert.equal(f.context.customer_id, "creator");
  assert.equal(f.contexts.length, 1);
  await f.delivery();
  await f.delivery();
  const messages = f.messages.filter(
    (message) => message.name === "b2b.order.placed",
  );
  assert.equal(messages.length, 2);
  assert.equal(messages[0].data.placed_by_actor_id, "finisher");
  assert.deepEqual(messages[1].data, messages[0].data);
});

test("revoked and unrelated actors cannot fill bank placement attribution", async () => {
  for (const customer_id of ["creator", "outsider"]) {
    const f = fixture();
    await assert.rejects(
      recordBankCartPlacement(f.scope, { ...input, customer_id }),
      /access|available/i,
    );
    assert.equal(f.context.placed_by_actor_type, null);
  }
});

test("bank placement refuses another company or a missing order context without creating attribution", async () => {
  for (const changes of [
    { company_id: "company_B" },
    { order_id: "order_other" },
  ]) {
    const f = fixture();
    await assert.rejects(
      recordBankCartPlacement(f.scope, { ...input, ...changes }),
      /attribution|context|company/i,
    );
    assert.equal(f.context.placed_by_actor_type, null);
    assert.equal(f.contexts.length, 1);
  }
});
