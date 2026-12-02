import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import companyOrderPlaced from "../src/subscribers/company-order-placed";

function fixture(context: any, order: any = { id: "order_A", metadata: {} }) {
  const messages: any[] = [];
  let failEmit = false;
  return {
    messages,
    failNextEmit: () => {
      failEmit = true;
    },
    args: {
      event: { name: "order.placed", data: { id: "order_A" } },
      container: {
        resolve: (key: string) =>
          ({
            b2b_core: {
              listOrderContexts: async () => (context ? [context] : []),
            },
            query: { graph: async () => ({ data: order ? [order] : [] }) },
            event_bus: {
              emit: async (message: any) => {
                if (failEmit) {
                  failEmit = false;
                  throw new Error("event provider unavailable");
                }
                messages.push(message);
              },
            },
          })[key],
      },
    } as any,
  };
}
const context = {
  order_id: "order_A",
  company_id: "company_A",
  customer_id: "creator",
  origin: "store",
  placed_by_actor_type: "customer",
  placed_by_actor_id: "finisher",
};

test("native Company placement forwards immutable attribution and a stable business event ID", async () => {
  const f = fixture(context);
  await companyOrderPlaced(f.args);
  assert.equal(f.messages.length, 1);
  assert.equal(f.messages[0].name, "b2b.order.placed");
  assert.deepEqual(f.messages[0].data, {
    id: "order_A",
    order_id: "order_A",
    company_id: "company_A",
    customer_id: "creator",
    origin: "store",
    placed_by_actor_type: "customer",
    placed_by_actor_id: "finisher",
    event_id: "b2b.order.placed:order_A",
  });
  await companyOrderPlaced(f.args);
  assert.equal(f.messages[1].data.event_id, f.messages[0].data.event_id);
});

test("native personal placement is ignored", async () => {
  const f = fixture(null);
  await companyOrderPlaced(f.args);
  assert.equal(f.messages.length, 0);
});

test("incomplete B2B attribution fails so the native provider can retry", async () => {
  const f = fixture(null, {
    id: "order_A",
    metadata: { b2b_context: { company_id: "company_A" } },
  });
  await assert.rejects(companyOrderPlaced(f.args), /attribution.*missing/i);
  assert.equal(f.messages.length, 0);
});

test("event-provider failure propagates and its next delivery retains the same business ID", async () => {
  const f = fixture({
    ...context,
    origin: "admin",
    placed_by_actor_type: "user",
  });
  f.failNextEmit();
  await assert.rejects(companyOrderPlaced(f.args), /provider unavailable/);
  assert.equal(f.messages.length, 0);
  await companyOrderPlaced(f.args);
  assert.equal(f.messages[0].data.event_id, "b2b.order.placed:order_A");
  assert.equal(f.messages[0].data.placed_by_actor_type, "user");
});

test("Store placement without its finishing actor is retried instead of publishing partial attribution", async () => {
  const f = fixture({
    ...context,
    placed_by_actor_type: null,
    placed_by_actor_id: null,
  });
  await assert.rejects(companyOrderPlaced(f.args), /actor.*missing/i);
  assert.equal(f.messages.length, 0);
});
