import "reflect-metadata";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { JobLoader } from "@medusajs/framework/jobs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as coreFlows from "@medusajs/medusa/core-flows";
import {
  createWorkflow,
  WorkflowResponse,
  MedusaWorkflow,
} from "@medusajs/framework/workflows-sdk";
import { WorkflowManager, WorkflowScheduler } from "@medusajs/framework/orchestration";
import { nativeGuard } from "../src/lib/guard";
import { guardWorkflowProvenance } from "../src/lib/provenance";
import {
  genericRunnerNativeWorkflows,
  guardCoreWorkflowMutation,
  nativeCommerceWorkflows,
  nativeWorkflowIds,
  suitePolicyWorkflows,
} from "../src/lib/workflow-http";
import middlewares from "../src/api/middlewares";

function paymentRequest(collection: any, orderContext?: any) {
  const lookedUpOrders: string[] = [];
  const req = {
    originalUrl: "/store/payment-collections/pc_order/payment-sessions",
    method: "POST",
    body: { provider_id: "pp_system_default" },
    query: {},
    scope: {
      resolve: (key: string) =>
        key === "query"
          ? { graph: async () => ({ data: [collection] }) }
          : {
              listCartContexts: async () => [],
              listOrderContexts: async ({ order_id }: any) => {
                lookedUpOrders.push(order_id);
                return orderContext ? [orderContext] : [];
              },
            },
    },
  } as any;
  return { req, lookedUpOrders };
}
const response = { setHeader: () => undefined } as any;

test("native payment sessions deny an OrderContext collection without a Cart", async () => {
  for (const suffix of ["", "/payses_known"]) {
    const { req } = paymentRequest(
      {
        id: "pc_order",
        cart: null,
        order: { id: "order_company", metadata: {} },
      },
      { company_id: "company_A", order_id: "order_company" },
    );
    req.originalUrl += suffix;
    let continued = false;
    await assert.rejects(
      nativeGuard(req, response, () => {
        continued = true;
      }),
      /company-scoped payment API/,
    );
    assert.equal(continued, false);
  }
});

test("a B2B order marker also denies payment sessions when its context is incomplete", async () => {
  const { req } = paymentRequest({
    id: "pc_order",
    order: {
      id: "order_company",
      metadata: { b2b_context: { company_id: "company_A" } },
    },
  });
  await assert.rejects(
    nativeGuard(req, response, () => undefined),
    /company-scoped payment API/,
  );
});

test("native personal order payment sessions continue to their native handler", async () => {
  const { req } = paymentRequest({
    id: "pc_order",
    order: { id: "order_personal", metadata: {} },
  });
  let continued = false;
  await nativeGuard(req, response, () => {
    continued = true;
  });
  assert.equal(continued, true);
});

function matchingGenericGuards(url: string) {
  assert.ok(middlewares.routes);
  // Express matches routes on the pathname; the guard still sees originalUrl.
  const path = url.split("?")[0];
  return middlewares.routes.filter(
    (route) => route.matcher instanceof RegExp && route.matcher.test(path),
  );
}
test("generic HTTP run and continuation deny trusted Core workflows", async () => {
  for (const workflow of [
    "b2b-create-company-order",
    "b2b-export-scoped-orders",
    "b2b-create-company-draft-order",
    "b2b-complete-company-cart",
    "b2b-attach-cart-customer",
    "b2b-register-company-workflow",
  ]) {
    for (const suffix of ["run", "steps/success", "steps/failure"]) {
      const url = `/admin/workflows-executions/${workflow}/${suffix}`;
      const routes = matchingGenericGuards(url);
      assert.ok(routes.length, `Missing HTTP boundary for ${url}`);
      const guards = routes.flatMap((route) => route.middlewares ?? []);
      assert.ok(guards.length, `Missing middleware for ${url}`);
      let denied = false;
      for (const guard of guards) {
        try {
          await (guard as any)(
            { method: "POST", originalUrl: url },
            response,
            () => undefined,
          );
        } catch (error) {
          if (/dedicated|scoped/i.test(String(error))) denied = true;
        }
      }
      assert.equal(denied, true, `Generic mutation must refuse ${url}`);
    }
  }
});

/** Every guard on the generic run/continuation boundary lets `url` through. */
async function passesGenericGuards(url: string) {
  const routes = matchingGenericGuards(url);
  assert.ok(routes.length, url);
  for (const route of routes)
    for (const guard of route.middlewares ?? []) {
      let continued = false;
      await (guard as any)(
        { method: "POST", originalUrl: url },
        response,
        () => {
          continued = true;
        },
      );
      if (!continued) return false;
    }
  return true;
}

/** Internal 2.23.1 `createWorkflow` IDs missing from the public exports. */
const reviewedPrivateNativeWorkflowIds = [
  "get-variant-items-with-prices-workflow",
  "refresh-draft-order-adjustments",
  "refresh-claim-shipping",
  "refresh-exchange-shipping",
  "create-order-refund-credit-lines",
  "refund-captured-payments-workflow",
  "refresh-return-shipping",
  "cancel-payment-collection",
];

const exportedWorkflowIds = Object.entries(coreFlows)
  .filter(([name, id]) => /Id$/.test(name) && typeof id === "string")
  .map(([, id]) => id as string);

async function deniedByGenericGuards(url: string, message: RegExp) {
  const guards = matchingGenericGuards(url).flatMap((r) => r.middlewares ?? []);
  assert.ok(guards.length, url);
  let denied = false;
  for (const guard of guards)
    try {
      await (guard as any)(
        { method: "POST", originalUrl: url },
        response,
        () => undefined,
      );
    } catch (error: any) {
      assert.equal(error.type, "forbidden", url);
      assert.match(error.message, message, url);
      denied = true;
    }
  return denied;
}

test("the native registry is the exhaustive 2.23.1 createWorkflow inventory", () => {
  assert.equal(nativeWorkflowIds.size, 349);
  for (const id of nativeWorkflowIds) assert.equal(id, id.toLowerCase());
  // Every public workflow export resolves to a registry entry: exported step
  // IDs share the `*Id` shape, so only workflow-suffixed keys are required.
  for (const [name, id] of Object.entries(coreFlows))
    if (name.endsWith("WorkflowId") && typeof id === "string")
      assert.ok(nativeWorkflowIds.has(id), `${name} = ${id} missing`);
  for (const id of reviewedPrivateNativeWorkflowIds)
    assert.ok(nativeWorkflowIds.has(id), id);
  assert.ok(exportedWorkflowIds.length > 0);
  for (const id of genericRunnerNativeWorkflows)
    assert.ok(nativeWorkflowIds.has(id), id);
  assert.equal(
    nativeCommerceWorkflows.size,
    nativeWorkflowIds.size - genericRunnerNativeWorkflows.size,
  );
});

// FINAL_INDEPENDENT_REVIEW P1: native primitives the token deny-list missed.
const reviewMissedNativeIds = [
  "validate-auth-callback",
  "update-announcement-preferences",
  "delete-line-items",
  "update-tax-lines",
  "upsert-tax-lines",
  "maybe-refresh-shipping-methods",
  "create-shipment-workflow",
  "create-reservations-workflow",
  "update-reservations-workflow",
  "delete-reservations",
  "delete-reservations-by-line-items",
  "remove-item-order edit-action",
  "create-link",
  "dismiss-link",
  "update-link",
  "batch-links",
];

test("generic HTTP run and continuation deny every registered native workflow", async () => {
  // AUDIT_BOUNDARIES_RED_2: update-draft-order wrote a Company Draft's metadata.
  for (const id of [
    "update-draft-order",
    ...reviewMissedNativeIds,
    ...reviewedPrivateNativeWorkflowIds,
  ])
    assert.ok(nativeCommerceWorkflows.has(id), `${id} must be protected`);
  for (const id of nativeCommerceWorkflows)
    for (const suffix of ["run", "steps/success", "steps/failure", "run/"])
      assert.equal(
        await deniedByGenericGuards(
          `/admin/workflows-executions/${encodeURIComponent(id)}/${suffix}`,
          /dedicated scoped Admin API/,
        ),
        true,
        `${id}/${suffix}`,
      );
  for (const url of [
    "/admin/workflows-executions/UPDATE-DRAFT-ORDER/run",
    "/admin/workflows-executions/update%2Ddraft%2Dorder/steps/failure",
    "/admin/workflows-executions/Delete-Line-Items/run",
    "/admin/workflows-executions/remove-item-order%20edit-action/run",
    "/admin/workflows-executions/remove-item-order%20EDIT-action/steps/success/",
    "/admin/workflows-executions/%64ismiss-link/run",
    "/admin/workflows-executions/create-link/run?x=1",
  ])
    assert.equal(
      await deniedByGenericGuards(url, /dedicated scoped Admin API/),
      true,
      url,
    );
});

test("generic HTTP run and continuation deny every suite policy workflow", async () => {
  for (const id of [
    "b2b-prepare-company-cart-draft",
    "b2b-confirm-return-receive",
    "company-bank-cart",
    "bank-complete-cart",
    "b2b-confirm-proposition",
    "consignment-logistics",
    "consignment-create-count",
    "consignment-validate-count",
    "consignment-explain-count",
    "consignment-return-logistics",
    "consignment-create-request",
    "consignment-request-action",
    "consignment-create-sales",
    "consignment-validate-sales",
    "consignment-create-return",
    "consignment-attach-store",
  ])
    assert.ok(suitePolicyWorkflows.has(id), id);
  for (const id of suitePolicyWorkflows) {
    assert.ok(!nativeWorkflowIds.has(id), id);
    for (const suffix of ["run", "steps/success", "steps/failure", "run/"])
      assert.equal(
        await deniedByGenericGuards(
          `/admin/workflows-executions/${id.toUpperCase()}/${suffix}`,
          /dedicated B2B or company-scoped API/,
        ),
        true,
        `${id}/${suffix}`,
      );
  }
});

test("custom workflows and the reviewed product import keep the generic HTTP runner", async () => {
  for (const id of [
    ...genericRunnerNativeWorkflows,
    "custom-order",
    "acme-order-sync",
    "update-draft-order-custom",
    "delete-line-items-custom",
    "consignment-custom-report",
    "bank-complete-cart-v2",
    "another-plugin",
  ])
    for (const suffix of ["run", "steps/success", "steps/failure"])
      assert.equal(
        await passesGenericGuards(
          `/admin/workflows-executions/${id}/${suffix}`,
        ),
        true,
        `${id}/${suffix}`,
      );
});

test("framework scheduled jobs cannot be invoked or continued through generic HTTP while ordinary custom workflows remain available", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "core-scheduled-boundary-"));
  const name = `Boundary Job%/Case${Date.now()}`;
  const id = `job-${name}`;
  const ordinaryId = `job-custom-without-schedule-${Date.now()}`;
  const previousStorage = (WorkflowScheduler as any).storage;
  const scheduled = new Map<string, unknown>();
  WorkflowScheduler.setStorage({
    schedule: async (workflowId: string, schedule: unknown) => { scheduled.set(workflowId, schedule); },
    remove: async (workflowId: string) => { scheduled.delete(workflowId); },
    removeAll: async () => { scheduled.clear(); },
  } as any);
  try {
    const file = path.join(dir, "job.js");
    writeFileSync(file, `exports.config = { name: ${JSON.stringify(name)}, schedule: "0 0 1 1 *" }; exports.default = async () => "backend-ok";`);
    const loader = new JobLoader(dir, { resolve: () => ({ debug: () => undefined, error: () => undefined }) } as any);
    await loader.loadFile(file);
    assert.deepEqual(WorkflowManager.getWorkflow(id)?.options.schedule, { cron: "0 0 1 1 *", numberOfExecutions: undefined });
    for (const suffix of ["run", "steps/success", "steps/failure", "run/"])
      assert.equal(await deniedByGenericGuards(`/admin/workflows-executions/${encodeURIComponent(id)}/${suffix}`, /scheduler or an authorized backend/), true);
    assert.equal(scheduled.has(id), true, "HTTP refusal must not remove the native schedule");
    const backendWorkflow = MedusaWorkflow.getWorkflow(id);
    assert.ok(backendWorkflow);
    const { result } = await backendWorkflow().run({ input: {} });
    assert.equal(result, "backend-ok");
    createWorkflow(ordinaryId, (input: { value: string }) => new WorkflowResponse(input));
    assert.equal(await passesGenericGuards(`/admin/workflows-executions/${ordinaryId}/run`), true);
  } finally {
    WorkflowManager.unregister(id);
    WorkflowManager.unregister(ordinaryId);
    WorkflowScheduler.setStorage(previousStorage);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("backend invocations are not filtered by the HTTP guard", async () => {
  // The guard is an HTTP middleware only: guarded native IDs stay registered
  // for backend callers, and a workflow runs from code without any route.
  for (const id of ["delete-line-items", "create-link", "update-draft-order"])
    assert.ok(WorkflowManager.getWorkflow(id), `${id} must stay registered`);
  const id = `final-boundary-backend-${Date.now()}`;
  const workflow = createWorkflow(
    id,
    (input: { value: string }) => new WorkflowResponse(input),
  );
  const { result } = await workflow().run({ input: { value: "ok" } });
  assert.deepEqual(result, { value: "ok" });
  assert.equal(
    await passesGenericGuards(`/admin/workflows-executions/${id}/run`),
    true,
  );
});

test("generic runs of custom workflows keep the provenance error", async () => {
  const url = "/admin/workflows-executions/custom-order/run";
  assert.equal(await passesGenericGuards(url), true);
  await assert.rejects(
    async () =>
      guardWorkflowProvenance(
        {
          originalUrl: url,
          body: {
            input: { id: "order_1", metadata: { b2b_company_id: "comp_1" } },
          },
        } as any,
        response,
        () => undefined,
      ),
    /Company provenance is managed by the B2B API/,
  );
});

test("generic workflow restriction leaves custom workflows and Core reads available", async () => {
  for (const url of [
    "/admin/workflows-executions/custom-order/run",
    "/admin/workflows-executions/another-plugin/run",
    "/admin/workflows-executions/b2b-create-company-order/subscribe",
    "/admin/workflows-executions/update-draft-order/subscribe",
  ]) {
    for (const route of matchingGenericGuards(url)) {
      let continued = false;
      for (const guard of route.middlewares ?? [])
        await (guard as any)({ originalUrl: url }, response, () => {
          continued = true;
        });
      assert.equal(continued, true, url);
    }
  }
});

test("encoded Core workflow IDs cannot bypass the generic mutation boundary", async () => {
  const url =
    "/admin/workflows-executions/%62%32%62-create-company-order/steps/success/";
  const routes = matchingGenericGuards(url);
  assert.ok(routes.length);
  // The merged Core also carries guards for other plugin-owned workflows.
  // The complete chain must refuse this Core ID; every guard need not own it.
  await assert.rejects(async () => {
    for (const route of routes)
      for (const guard of route.middlewares ?? [])
        await (guard as any)({ originalUrl: url }, response, () => undefined);
  }, /dedicated/);
});

function storeOrderRequest(orderId: string, companyRows: unknown[]) {
  const sql: string[] = [];
  const req = {
    originalUrl: `/store/orders/${orderId}`,
    method: "GET",
    query: {},
    scope: {
      resolve: (key: string) =>
        key === "query"
          ? { graph: async () => ({ data: [{ id: orderId, metadata: {} }] }) }
          : {
              raw: async (query: string, bindings: unknown[]) => {
                sql.push(query);
                assert.deepEqual(bindings, [orderId]);
                return { rows: companyRows };
              },
            },
    },
  } as any;
  return { req, sql };
}

test("store order retrieval fails closed on a pending Company placement", async () => {
  const { req, sql } = storeOrderRequest("order_pending", [
    { id: "order_pending" },
  ]);
  let continued = false;
  await assert.rejects(
    nativeGuard(req, response, () => {
      continued = true;
    }),
    /company-scoped order API/,
  );
  assert.equal(continued, false);
  // Same Company origin as Admin: attribution or live placement.
  assert.match(sql.join("\n"), /b2b_order_placement/);
  assert.match(sql.join("\n"), /b2b_order_context/);
});

test("store order retrieval keeps personal orders on the native handler", async () => {
  const { req, sql } = storeOrderRequest("order_personal", []);
  let continued = false;
  await nativeGuard(req, response, () => {
    continued = true;
  });
  assert.equal(continued, true);
  assert.equal(sql.length, 1);
});
