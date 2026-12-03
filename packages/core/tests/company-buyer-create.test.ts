import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { createCustomersWorkflow } from "@medusajs/core-flows";
import * as admin from "../src/lib/admin";
import { B2BExtensionRegistry } from "../src/extensions";

let refuseNativeCustomerHook = false;
createCustomersWorkflow.hooks.customersCreated(async () => {
  if (refuseNativeCustomerHook) throw new Error("native customer hook refused");
});

function fixture(existing = false, refuse = false) {
  const customers: any[] = existing
    ? [{ id: "old", email: "buyer@example.test" }]
    : [];
  const grants: any[] = [];
  const locks: string[] = [];
  const container = createMedusaContainer();
  container.register({
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
    [Modules.LOCKING]: asValue({
      acquire: async () => locks.push("acquire"),
      release: async () => locks.push("release"),
    }),
    [Modules.EVENT_BUS]: asValue({
      emit: async () => {},
      clearGroupedEvents: async () => {},
      releaseGroupedEvents: async () => {},
    }),
    [Modules.CUSTOMER]: asValue({
      listCustomers: async () => [...customers],
      createCustomers: async (data: any[]) => {
        const rows = data.map((d) => ({ id: "new", ...d }));
        customers.push(...rows);
        return rows;
      },
      deleteCustomers: async (ids: string[]) => {
        for (const id of ids) {
          const i = customers.findIndex((c) => c.id === id);
          if (i >= 0) customers.splice(i, 1);
        }
      },
      retrieveCustomer: async (id: string) =>
        customers.find((c) => c.id === id),
    }),
    b2b_core: asValue({
      retrieveCompany: async () => ({
        id: "company",
        name: "Company",
        status: "active",
      }),
      listBuyers: async () => [],
      extensions: new B2BExtensionRegistry().register({
        id: "test",
        validateBuyerGrant: () => {
          if (refuse) throw new Error("grant refused");
        },
      }),
      grantBuyer: async (
        company_id: string,
        customer_id: string,
        audit: any,
      ) => {
        const row = { id: "buyer", company_id, customer_id, audit };
        grants.push(row);
        return row;
      },
    }),
  });
  let response: any;
  const req: any = {
    scope: container,
    method: "POST",
    params: { company_id: "company" },
    body: {
      email: " Buyer@Example.test ",
      first_name: "Alice",
      last_name: "Buyer",
    },
    auth_context: { actor_id: "merchant" },
  };
  const res: any = {
    status(code: number) {
      assert.equal(code, 201);
      return this;
    },
    json(value: any) {
      response = value;
      return this;
    },
  };
  return { req, res, customers, grants, locks, response: () => response };
}
const create = (req: any, res: any) => (admin as any).createBuyer(req, res);
test("create buyer creates native customer and validated membership with session attribution", async () => {
  const f = fixture();
  await create(f.req, f.res);
  assert.equal(f.customers.length, 1);
  assert.equal(f.customers[0].email, "buyer@example.test");
  assert.equal(f.customers[0].created_by, "merchant");
  assert.equal(f.response().buyer.customer_id, "new");
  assert.equal(f.grants[0].audit.actor.id, "merchant");
  assert.deepEqual(f.locks, ["acquire", "release"]);
});
test("existing email refuses implicit attachment and never duplicates customer", async () => {
  const f = fixture(true);
  await assert.rejects(create(f.req, f.res), { message: /existing customer/i });
  assert.equal(f.customers.length, 1);
  assert.equal(f.grants.length, 0);
});
test("refused membership compensates native customer creation", async () => {
  const f = fixture(false, true);
  await assert.rejects(create(f.req, f.res), { message: /grant refused/ });
  assert.equal(f.customers.length, 0);
  assert.equal(f.grants.length, 0);
  assert.deepEqual(f.locks, ["acquire", "release"]);
});
test("create buyer rejects forged actor, customer identity and invalid email before writes", async () => {
  for (const extra of [
    { actor_id: "intruder" },
    { customer_id: "other" },
    { email: "bad" },
  ]) {
    const f = fixture();
    Object.assign(f.req.body, extra);
    await assert.rejects(create(f.req, f.res));
    assert.equal(f.customers.length, 0);
    assert.equal(f.grants.length, 0);
  }
});
test("replaying creation cannot create another customer or membership", async () => {
  const f = fixture();
  await create(f.req, f.res);
  await assert.rejects(create(f.req, f.res), { message: /existing customer/i });
  assert.equal(f.customers.length, 1);
  assert.equal(f.grants.length, 1);
});
test("missing company refuses before creating an identity", async () => {
  const f = fixture();
  f.req.scope.resolve("b2b_core").retrieveCompany = async () => {
    throw new Error("Company not found");
  };
  await assert.rejects(create(f.req, f.res), { message: /Company not found/ });
  assert.equal(f.customers.length, 0);
  assert.equal(f.grants.length, 0);
});
test("generic workflow runner cannot forge create-buyer actor or bypass customer permissions", async () => {
  const { guardCoreWorkflowMutation } =
    await import("../src/lib/workflow-http.ts");
  for (const suffix of ["run", "steps/success", "steps/failure"]) {
    assert.throws(
      () =>
        guardCoreWorkflowMutation(
          {
            originalUrl: `/admin/workflows-executions/b2b-create-company-buyer/${suffix}`,
          } as any,
          {} as any,
          () => {
            throw new Error("bypass allowed");
          },
        ),
      /dedicated B2B/,
    );
  }
});

test("native Customer hook refusal also compensates the new identity", async () => {
  const f = fixture();
  refuseNativeCustomerHook = true;
  try {
    await assert.rejects(create(f.req, f.res), {
      message: /native customer hook refused/,
    });
  } finally {
    refuseNativeCustomerHook = false;
  }
  assert.equal(f.customers.length, 0);
  assert.equal(f.grants.length, 0);
});
