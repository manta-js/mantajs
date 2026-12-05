import assert from "node:assert/strict";
import { test } from "node:test";
import { nativePaymentGuard } from "../src/lib/native-payment-guard.ts";
import middlewareConfig from "../src/api/middlewares.ts";
import { nativeGuard as coreNativeGuard } from "@mantajs/core/lib/guard";

type Fixture = {
  binding?: boolean;
  schedule?: boolean;
  metadata?: any;
  orderIds?: string[];
};
function request(path: string, fixture: Fixture = {}, actor?: string) {
  const calls: string[] = [];
  const orders = fixture.orderIds ?? ["order_CompanyA"];
  const req: any = {
    method: "POST",
    body: { provider_id: "pp_card" },
    query: {},
    originalUrl: path,
    auth_context: actor ? { actor_id: actor } : undefined,
    scope: {
      resolve(name: string) {
        calls.push(name);
        if (name === "query")
          return {
            graph: async ({ entity, filters }: any) => {
              if (entity === "payment_collection")
                return { data: [{ id: "paycol_CompanyA", cart: null }] };
              if (entity === "order_payment_collection") {
                assert.equal(filters.payment_collection_id, "paycol_CompanyA");
                return { data: orders.map((order_id) => ({ order_id })) };
              }
              assert.equal(entity, "order");
              assert.deepEqual(filters.id, orders);
              return {
                data: orders.map((id) => ({
                  id,
                  metadata: fixture.metadata ?? {},
                })),
              };
            },
          };
        if (name === "b2b_core")
          return {
            listOrderContexts: async ({ order_id }: any) => {
              assert.deepEqual(order_id, orders);
              return fixture.binding ? [{ company_id: "company_A" }] : [];
            },
          };
        if (name === "b2b_company_payment_options")
          return {
            listOrderPaymentSchedules: async ({ order_id }: any) => {
              assert.deepEqual(order_id, orders);
              return fixture.schedule ? [{ company_id: "company_A" }] : [];
            },
          };
        throw new Error(
          `Unexpected dependency ${name}: Proposition Management is not installed`,
        );
      },
    },
  };
  let next = false;
  const headers: Record<string, string> = {};
  return {
    req,
    run: () =>
      nativePaymentGuard(
        req,
        { setHeader: (k: string, v: string) => (headers[k] = v) } as any,
        () => {
          next = true;
        },
      ),
    passed: () => next,
    headers,
    calls,
  };
}

const nativeCollection =
  "/store/payment-collections/paycol_CompanyA/payment-sessions";
test("Core + Payment Options denies guest and revoked buyer native sessions for company order collections", async () => {
  for (const actor of [undefined, "revoked_Alice"])
    for (const suffix of ["", "/payses_known"]) {
      const probe = request(
        nativeCollection + suffix,
        { binding: true },
        actor,
      );
      await assert.rejects(probe.run(), {
        type: "forbidden",
        message: "Use the company-scoped payment schedule API",
      });
      assert.equal(probe.passed(), false);
      assert.equal(probe.headers["Cache-Control"], "private, no-store");
    }
});

test("native payment collection protection recognizes metadata-only and schedule-only company attribution", async () => {
  for (const fixture of [
    { metadata: { b2b_context: { company_id: "A" } } },
    { schedule: true },
  ]) {
    const probe = request(nativeCollection, fixture);
    await assert.rejects(probe.run(), /company-scoped payment schedule API/);
    assert.equal(probe.passed(), false);
  }
});

test("native payment guard normalizes encoded identifiers, static segments, case and trailing slash", async () => {
  for (const path of [
    "/STORE/Payment-Collections/paycol_CompanyA/Payment-Sessions/",
    "/store/payment-collections/%70aycol_CompanyA/payment-sessions?fields=*",
    "/%73tore/%70ayment-collections/paycol_CompanyA/payment-sessions/payses_known/",
  ]) {
    const probe = request(path, { binding: true });
    await assert.rejects(probe.run(), /company-scoped payment schedule API/);
    assert.equal(probe.passed(), false);
  }
});

test("personal order and cart payment collections retain their native routes", async () => {
  for (const orderIds of [["order_Personal"], []]) {
    const probe = request(nativeCollection, { orderIds });
    await probe.run();
    assert.equal(probe.passed(), true);
  }
  const scoped = request(
    "/store/b2b/companies/A/orders/order_A/payment-schedule",
  );
  await scoped.run();
  assert.equal(scoped.passed(), true);
  assert.deepEqual(scoped.calls, []);
});

test("malformed encoding fails closed before native payment middleware", async () => {
  const probe = request("/store/payment-collections/%ZZ/payment-sessions");
  await assert.rejects(probe.run(), /Invalid URL encoding/);
  assert.equal(probe.passed(), false);
});

test("standalone payment plugin closes the native order-collection gap left by Core", async () => {
  const probe = request(nativeCollection, { binding: true });
  let coreContinued = false;
  await coreNativeGuard(probe.req, { setHeader: () => {} } as any, () => {
    coreContinued = true;
  });
  assert.equal(
    coreContinued,
    true,
    "Core only guards collections linked to carts",
  );
  assert.ok(
    middlewareConfig.routes.some(
      (route) =>
        route.matcher === "/store/*" &&
        route.middlewares.includes(nativePaymentGuard),
    ),
    "Payment plugin registers its guard without Proposition Management",
  );
  await assert.rejects(probe.run(), /company-scoped payment schedule API/);
  assert.equal(probe.passed(), false);
});
