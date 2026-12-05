import assert from "node:assert/strict";
import { test } from "node:test";
import middlewareConfig from "../src/api/middlewares.ts";

// A merchant fulfilling from the B2B dashboard uses /admin/b2b/orders; an
// unpaid bank transfer must block preparation there as well.
const engaged = new Error("bank transfer policy engaged");
async function run(path: string) {
  const req: any = {
    method: "POST",
    originalUrl: path,
    scope: {
      hasRegistration: () => false,
      resolve() {
        throw engaged;
      },
    },
  };
  const routes = (middlewareConfig as any).routes.filter(
    (route: any) =>
      typeof route.matcher === "string" &&
      new RegExp(`^${route.matcher.replace(/\*/g, ".*")}$`).test(path),
  );
  for (const route of routes)
    for (const middleware of route.middlewares)
      await middleware(req, {}, () => undefined);
}

for (const prefix of ["/admin/orders", "/admin/b2b/orders"])
  for (const suffix of ["/fulfillments", "/fulfillments/ful_1/shipments"])
    test(`bank transfer preparation gate covers ${prefix}/:id${suffix}`, async () => {
      await assert.rejects(run(`${prefix}/order_A${suffix}`), engaged);
    });
