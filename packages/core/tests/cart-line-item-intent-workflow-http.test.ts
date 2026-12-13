import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import backendMiddlewareConfig from "../../create-manta-app/application/apps/backend/src/api/middlewares";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";
import { guardCartLineItemIntentRunner } from "../../create-manta-app/application/apps/backend/src/api/middlewares/cart-line-item-intents";

for (const [label, guard] of [["Core", guardCoreWorkflowMutation], ["backend without Core", guardCartLineItemIntentRunner]] as const)
  for (const id of ["manta-company-cart-line-item-intent-v1", "manta-native-cart-line-item-intent-v1"])
    for (const action of ["run", "steps/success", "steps/failure"])
      test(`${label} refuses generic ${action} for ${id}`, () => {
        let continued = false;
        assert.throws(() => guard({ method: "POST", originalUrl: `/admin/workflows-executions/${id}/${action}` } as any, {} as any, () => { continued = true; }), (error: any) => ["forbidden", "not_allowed"].includes(error.type));
        assert.equal(continued, false);
      });
for (const [label, guard] of [["Core", guardCoreWorkflowMutation], ["backend without Core", guardCartLineItemIntentRunner]] as const)
  test(`${label} keeps unrelated custom merchant workflows available`, () => {
    let continued = 0;
    for (const id of ["manta-native-cart-line-item-intent-v1-merchant", "merchant-example"])
      guard({ method: "POST", originalUrl: `/admin/workflows-executions/${id}/run` } as any, {} as any, () => { continued++; });
    assert.equal(continued, 2);
  });

for (const id of ["manta-company-cart-line-item-intent-v1", "manta-native-cart-line-item-intent-v1"])
  for (const action of ["run", "steps/success", "steps/failure"])
    test(`backend SDK route configuration matches ${id}/${action}`, () => {
      const path = `/admin/workflows-executions/${id}/${action}`;
      const routes = (backendMiddlewareConfig.routes ?? []).filter((route: any) => route.methods?.includes("POST") && route.middlewares.includes(guardCartLineItemIntentRunner));
      assert(routes.some((route: any) => route.matcher instanceof RegExp ? route.matcher.test(path) : route.matcher === path));
    });

test("backend SDK normalized matchers refuse before the native HTTP handler", async () => {
  const app = express(); let reached = 0;
  for (const route of (backendMiddlewareConfig.routes ?? []) as any[])
    if (route.middlewares.includes(guardCartLineItemIntentRunner))
      for (const method of route.methods) app[method.toLowerCase() as "post"](route.matcher, ...route.middlewares);
  app.post(/workflows-executions/i, (_req, res) => { reached++; res.status(200).json({ reached: true }); });
  app.use((error: any, _req: any, res: any, _next: any) => res.status(error.type === "forbidden" ? 403 : 500).json({ type: error.type }));
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address(); assert(address && typeof address === "object");
    for (const id of ["manta-company-cart-line-item-intent-v1", "manta-native-cart-line-item-intent-v1"])
      for (const action of ["run", "steps/success", "steps/failure"])
        for (const prefix of ["/admin/workflows-executions/", "/ADMIN/WORKFLOWS-EXECUTIONS/"]) {
          const response: { status: number } = await fetch(`http://127.0.0.1:${address.port}${prefix}${id}/${action}`, { method: "POST" });
          assert.equal(response.status, 403);
        }
    assert.equal(reached, 0);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});

for (const workflow of ["manta-saved-list-cart-intent-v1", "lists-add-personal-to-cart"])
  for (const action of ["run", "steps/success", "steps/failure"])
  test(`Core reserves the Saved List workflow ${workflow} ${action} for its authenticated adapter`, () => {
    let continued = false;
    assert.throws(() => guardCoreWorkflowMutation({ method: "POST", originalUrl: `/admin/workflows-executions/${workflow}/${action}` } as any, {} as any, () => { continued = true; }), (error: any) => error.type === "forbidden");
    assert.equal(continued, false);
  });
