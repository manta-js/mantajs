import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  carriesProvenance,
  guardOrderProvenance,
  guardWorkflowProvenance,
  protectProvenance,
} from "../src/lib/provenance";
import { isReservedInput } from "../src/lib/policy";
import middlewares from "../src/api/middlewares";

const context = { company_id: "comp_1", customer_id: "cus_1", origin: "admin" };
const companyMetadata = { b2b_context: context, b2b_placement: "plc_1", note: "a" };

function request(url: string, body: any, stored: any = null) {
  const graphs: any[] = [];
  return {
    graphs,
    req: {
      method: "POST",
      originalUrl: url,
      body,
      validatedBody: body,
      scope: {
        resolve: () => ({
          graph: async (input: any) => {
            graphs.push(input);
            return { data: stored ? [{ id: "order_1", metadata: stored }] : [] };
          },
        }),
      },
    } as any,
  };
}
async function run(middleware: any, req: any) {
  let continued = false;
  await middleware(req, {}, () => {
    continued = true;
  });
  return continued;
}
const provenanceError = /provenance is managed/;

test("a native draft creation cannot forge a Company attribution", async () => {
  for (const body of [
    { additional_data: { b2b: context } },
    { additional_data: { b2b_proposition: { company_id: "comp_1" } } },
    { metadata: { b2b_context: context } },
    { metadata: { b2b_placement: "plc_1" } },
    { metadata: { note: "a", b2b_shipping_pin: {} } },
  ]) {
    const { req, graphs } = request("/admin/draft-orders", {
      region_id: "reg_1",
      customer_id: "cus_1",
      ...body,
    });
    await assert.rejects(run(guardOrderProvenance, req), provenanceError);
    assert.equal(graphs.length, 0, "a creation has no stored record to read");
  }
});

test("native draft creation keeps normal metadata, customer and additional data", async () => {
  const body = {
    region_id: "reg_1",
    customer_id: "cus_1",
    metadata: { note: "gift", orders: [1], company_id: "x" },
    additional_data: { erp_ref: "42" },
  };
  const { req } = request("/admin/draft-orders", body);
  assert.equal(await run(guardOrderProvenance, req), true);
  assert.deepEqual(req.validatedBody.metadata, body.metadata);
  // The Store policy is stricter on purpose: it is not reused here.
  assert.equal(isReservedInput(body), true);
});

test("order updates protect stored provenance and keep normal metadata editing", async () => {
  for (const url of [
    "/admin/orders/order_1",
    "/admin/draft-orders/order_1",
    "/admin/b2b/orders/order_1",
    "/admin/B2B/Orders/order_1/",
  ]) {
    // Ownership change, removal and forged additions are rejected.
    for (const metadata of [
      { b2b_context: { ...context, company_id: "comp_2" } },
      { b2b_context: "" },
      { b2b_placement: null },
      { b2b_proposition: { company_id: "comp_1" } },
    ]) {
      const { req } = request(url, { metadata }, companyMetadata);
      await assert.rejects(run(guardOrderProvenance, req), provenanceError, url);
    }
    // Unchanged managed values may be resent, in any key order.
    const resent = request(
      url,
      {
        metadata: {
          note: "b",
          b2b_context: { origin: "admin", customer_id: "cus_1", company_id: "comp_1" },
        },
      },
      companyMetadata,
    );
    assert.equal(await run(guardOrderProvenance, resent.req), true);
    // Omitted managed keys are carried over; the user note is edited.
    const edited = request(url, { metadata: { note: "c" } }, companyMetadata);
    assert.equal(await run(guardOrderProvenance, edited.req), true);
    assert.deepEqual(edited.req.validatedBody.metadata, { ...companyMetadata, note: "c" });
    assert.equal(edited.graphs[0].filters.id, "order_1");
  }
  // A personal order: no provenance to carry, metadata unchanged, customer kept.
  const personal = request(
    "/admin/draft-orders/order_1",
    { customer_id: "cus_2", metadata: { note: "d" } },
    { note: "a" },
  );
  assert.equal(await run(guardOrderProvenance, personal.req), true);
  assert.deepEqual(personal.req.validatedBody, { customer_id: "cus_2", metadata: { note: "d" } });
});

test("updates without metadata skip the lookup but still refuse forged additional data", async () => {
  const plain = request("/admin/orders/order_1", { email: "a@example.test" });
  assert.equal(await run(guardOrderProvenance, plain.req), true);
  assert.equal(plain.graphs.length, 0);
  const forged = request("/admin/orders/order_1", { additional_data: { b2b: context } });
  await assert.rejects(run(guardOrderProvenance, forged.req), provenanceError);
  // Sub-resources and the export collection are outside this guard.
  const sub = request("/admin/orders/order_1/fulfillments", { metadata: { b2b_x: 1 } });
  assert.equal(await run(guardOrderProvenance, sub.req), true);
});

test("protectProvenance compares against the stored record", () => {
  assert.equal(protectProvenance({ email: "x" }, companyMetadata), undefined);
  assert.deepEqual(protectProvenance({ metadata: null }, companyMetadata), {
    b2b_context: context,
    b2b_placement: "plc_1",
  });
  assert.equal(protectProvenance({ metadata: null }, { note: "a" }), null);
});

test("native workflow runs cannot carry Company provenance", async () => {
  assert.equal(carriesProvenance({ input: { additional_data: { b2b: context } } }), true);
  assert.equal(carriesProvenance({ input: { order: { metadata: { b2b_placement: "p" } } } }), true);
  assert.equal(carriesProvenance({ input: { metadata: { note: "a" }, customer_id: "c" } }), false);
  await assert.rejects(
    run(guardWorkflowProvenance, {
      body: { input: { additional_data: { b2b: context } } },
    }),
    provenanceError,
  );
  assert.equal(
    await run(guardWorkflowProvenance, { body: { input: { metadata: { note: "a" } } } }),
    true,
  );
});

test("the provenance guards are registered on every order write and workflow run", () => {
  const routes = middlewares.routes ?? [];
  for (const matcher of [
    "/admin/draft-orders",
    "/admin/draft-orders/:id",
    "/admin/b2b/draft-orders/:id",
    "/admin/orders/:id",
    "/admin/b2b/orders/:id",
  ])
    assert.ok(
      routes.some(
        (route: any) =>
          route.matcher === matcher &&
          (route.methods ?? []).includes("POST") &&
          route.middlewares?.includes(guardOrderProvenance),
      ),
      matcher,
    );
  assert.ok(
    routes.some(
      (route: any) =>
        route.matcher === "/admin/workflows-executions/:workflow_id/run" &&
        route.middlewares?.includes(guardWorkflowProvenance),
    ),
  );
});
