import assert from "node:assert/strict";
import { test } from "node:test";
import middlewareConfig from "../src/api/middlewares.ts";

// The B2B dashboard fulfills Company orders through /admin/b2b/orders; the
// payment-terms gate must hold there exactly as on the native prefix.
const engaged = new Error("payment policy engaged");
async function run(path: string) {
  const req: any = {
    method: "POST",
    originalUrl: path,
    scope: {
      resolve() {
        throw engaged;
      },
    },
  };
  const routes = (middlewareConfig as any).routes.filter(
    (route: any) =>
      typeof route.matcher === "string" &&
      new RegExp(
        `^${route.matcher.replace(/\*/g, ".*").replace(/:[^/]+/g, "[^/]+")}$`,
      ).test(path),
  );
  let reached = false;
  for (const route of routes)
    for (const middleware of route.middlewares)
      await middleware(req, {}, () => (reached = true));
  return { routes: routes.length, reached };
}

for (const prefix of ["/admin/orders", "/admin/b2b/orders"])
  for (const suffix of ["/fulfillments", "/fulfillments/ful_1/shipments"])
    test(`fulfillment payment policy covers ${prefix}/:id${suffix}`, async () => {
      await assert.rejects(run(`${prefix}/order_A${suffix}`), engaged);
    });

test("other B2B order actions are not gated by the fulfillment policy", async () => {
  const result = await run("/admin/b2b/orders/order_A/cancel");
  assert.ok(result.reached || result.routes === 0);
});
