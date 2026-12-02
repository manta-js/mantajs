import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertPrivateCart,
  privateCartFilters,
} from "../../../examples/b2b-private-carts/src/access";
import {
  assertOwnOrder,
  ownOrderQuery,
  ownOrderContextFilters,
} from "../../../examples/b2b-own-orders/src/access";
import privateMiddlewares from "../../../examples/b2b-private-carts/src/middlewares";
import ownOrderMiddlewares from "../../../examples/b2b-own-orders/src/middlewares";
import departmentMiddlewares from "../../../examples/b2b-departments/src/middlewares";
import {
  assertDepartmentAccess,
  departmentCartFilters,
} from "../../../examples/b2b-departments/src/access";

test("private cart policy keeps the company owner and requires the cart creator", () => {
  assert.deepEqual(privateCartFilters("alice"), { customer_id: "alice" });
  assert.doesNotThrow(() =>
    assertPrivateCart({ customer_id: "alice" }, "alice"),
  );
  assert.throws(
    () => assertPrivateCart({ customer_id: "bob" }, "alice"),
    /private cart/i,
  );
  assert.throws(
    () => assertPrivateCart({ customer_id: "alice" }, undefined),
    /sign in/i,
  );
});

test("own-order policy selects the original initiator and ignores client author filters", () => {
  assert.deepEqual(ownOrderQuery({ customer_id: "bob", limit: 1 }), {
    limit: 1,
  });
  assert.deepEqual(ownOrderContextFilters("A", "alice"), {
    company_id: "A",
    customer_id: "alice",
  });
  assert.doesNotThrow(() => assertOwnOrder({ customer_id: "alice" }, "alice"));
  const placedByAlice = { customer_id: "bob", placed_by_actor_id: "alice" };
  assert.throws(() => assertOwnOrder(placedByAlice, "alice"), /own orders/i);
});

test("department access composes company ownership, Buyer membership and department membership", () => {
  const department = { id: "sales", company_id: "A" };
  const buyer = {
    id: "buyer_alice",
    company_id: "A",
    customer_id: "alice",
    active: true,
  };
  const memberships = [{ department_id: "sales", buyer_id: "buyer_alice" }];
  assert.doesNotThrow(() =>
    assertDepartmentAccess("A", "alice", department, [buyer], memberships),
  );
  assert.throws(
    () =>
      assertDepartmentAccess("B", "alice", department, [buyer], memberships),
    /department/i,
  );
  assert.throws(
    () => assertDepartmentAccess("A", "bob", department, [buyer], memberships),
    /department/i,
  );
  assert.throws(
    () => assertDepartmentAccess("A", "alice", department, [buyer], []),
    /department/i,
  );
  assert.throws(
    () =>
      assertDepartmentAccess(
        "A",
        "alice",
        department,
        [{ ...buyer, active: false }],
        memberships,
      ),
    /department/i,
  );
  assert.deepEqual(
    departmentCartFilters([{ cart_id: "one" }, { cart_id: "two" }]),
    { id: ["one", "two"] },
  );
  assert.deepEqual(departmentCartFilters([]), { id: [] });
});

test("configured middleware refuses shared entry points and guards every cart descendant", async () => {
  for (const config of [privateMiddlewares, departmentMiddlewares]) {
    assert.ok(config.routes);
    const list = config.routes.find(
      (route) => route.matcher === "/store/b2b/companies/:company_id/carts",
    )!;
    assert.throws(
      () => (list.middlewares![0] as any)({}, {}, () => undefined),
      /private-cart|department-scoped/,
    );
    assert.ok(list.methods?.includes("GET"));
    const detail = config.routes.find(
      (route) => route.matcher instanceof RegExp,
    )!;
    assert.ok(detail.methods?.includes("POST"));
    for (const suffix of [
      "",
      "/complete",
      "/payment-sessions",
      "/line-items/line_1",
      "/promotions",
      "/shipping-methods",
    ])
      assert.equal(
        (detail.matcher as RegExp).test(
          `/STORE/B2B/companies/A/carts/cart_1${suffix}`,
        ),
        true,
      );
  }
  for (const path of [
    "/store/b2b/companies/:company_id/orders",
    "/store/b2b/companies/:company_id/orders/export",
  ]) {
    assert.ok(ownOrderMiddlewares.routes);
    const route = ownOrderMiddlewares.routes.find(
      (route) => route.matcher === path,
    )!;
    assert.throws(
      () => (route.middlewares![0] as any)({}, {}, () => undefined),
      /own-order history/,
    );
  }
  assert.ok(privateMiddlewares.routes);
  const detail = privateMiddlewares.routes.find(
    (route) => route.matcher instanceof RegExp,
  )!;
  const context = { cart_id: "cart_1", company_id: "A", customer_id: "bob" };
  const scope: any = {
    resolve: (name: string) =>
      ({
        customer: { retrieveCustomer: async () => ({ id: "alice" }) },
        b2b_core: {
          retrieveCompany: async () => ({
            id: "A",
            status: "active",
            currency_code: "eur",
          }),
          listBuyers: async () => [
            { company_id: "A", customer_id: "alice", active: true },
          ],
          listCartContexts: async () => [context],
        },
        query: {
          graph: async () => ({
            data: [
              {
                id: "cart_1",
                customer_id: "bob",
                currency_code: "eur",
                metadata: { b2b_context: { company_id: "A" } },
              },
            ],
          }),
        },
      })[name],
  };
  let reached = false;
  await assert.rejects(
    () =>
      (detail.middlewares![0] as any)(
        {
          scope,
          params: { 0: "A", 1: "cart_1" },
          auth_context: { actor_id: "alice" },
        },
        {},
        () => {
          reached = true;
        },
      ),
    /private cart/,
  );
  assert.equal(
    reached,
    false,
    "An active Company member cannot reach a different creator's mutation",
  );
});
