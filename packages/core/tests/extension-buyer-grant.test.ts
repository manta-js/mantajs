import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, MedusaError, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { grantCompanyBuyerWorkflow } from "../src/workflows/index.ts";
import { buyers } from "../src/lib/admin.ts";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http.ts";
import {
  B2BExtensionRegistry,
  type B2BBuyerGrantInput,
} from "../src/extensions/index.ts";

const sequence: string[] = [];
const hookCalls: { keys: string[]; frozen: boolean; mutation: string | null }[] = [];
let hookMode: "accept" | "refuse" = "accept";
// Native hooks accept one handler; each node --test file is its own process.
(grantCompanyBuyerWorkflow.hooks as any).validateCompanyBuyerGrant(
  async (data: any) => {
    sequence.push("native-hook");
    let mutation: string | null = null;
    const originalCompany = data.grant.company.id;
    const originalCustomer = data.grant.customer.id;
    try {
      // A hook must not be able to redirect the membership to another Company/Customer.
      data.grant.company.id = "B";
      data.grant.customer.id = "mallory";
      mutation = data.grant.company.id === originalCompany &&
        data.grant.customer.id === originalCustomer ? "rejected" : "applied";
    } catch (e: any) {
      mutation = e instanceof TypeError ? "rejected" : String(e);
    }
    hookCalls.push({
      keys: Object.keys(data),
      frozen: Object.isFrozen(data.grant) && Object.isFrozen(data.grant.company),
      mutation,
    });
    if (hookMode === "refuse")
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "hook refused");
  },
);

function reset() {
  sequence.length = 0;
  hookCalls.length = 0;
  hookMode = "accept";
}

function scope(
  registry: B2BExtensionRegistry,
  opts: {
    company?: Record<string, any> | null;
    customer?: Record<string, any> | null;
    activeBuyer?: boolean;
  } = {},
) {
  const grants: any[][] = [];
  const container = createMedusaContainer();
  const company =
    opts.company === null
      ? null
      : { id: "A", name: "Atelier", status: "active", currency_code: "eur", ...opts.company };
  const customer =
    opts.customer === null
      ? null
      : { id: "bob", email: "bob@example.test", has_account: true, ...opts.customer };
  container.register({
    [Modules.LOCKING]: asValue({acquire:async()=>{},release:async()=>{}}),
    b2b_core: asValue({
      extensions: registry,
      retrieveCompany: async (id: string) => {
        sequence.push("retrieve-company");
        if (!company || company.id !== id)
          throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
        return company;
      },
      listBuyers: async () => (opts.activeBuyer ? [{ id: "buyer_0", active: true }] : []),
      grantBuyer: async (...args: any[]) => {
        sequence.push("grant");
        grants.push(args);
        return { id: "buyer_1", company_id: args[0], customer_id: args[1], active: true };
      },
    }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async (id: string) => {
        sequence.push("retrieve-customer");
        if (!customer || customer.id !== id)
          throw new MedusaError(MedusaError.Types.NOT_FOUND, "Customer not found");
        return customer;
      },
    }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, grants };
}

const input = {
  company_id: "A",
  customer_id: "bob",
  actor_id: "user_1",
  actor_type: "user" as const,
  origin: "admin" as const,
};

test("the Buyer grant workflow keeps its native hook in WorkflowResponse.hooks", () => {
  assert.equal(
    typeof (grantCompanyBuyerWorkflow.hooks as any).validateCompanyBuyerGrant,
    "function",
  );
});

test("an extension refusal never calls grantBuyer nor the native hook", async () => {
  reset();
  const seen: B2BBuyerGrantInput[] = [];
  const registry = new B2BExtensionRegistry().register({
    id: "buyer-quota",
    validateBuyerGrant: (grant) => {
      sequence.push("extension");
      seen.push(grant);
      throw new Error("quota reached");
    },
  });
  const { container, grants } = scope(registry);
  const { errors } = await grantCompanyBuyerWorkflow(container).run({
    input,
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /buyer-quota.*quota reached/);
  assert.deepEqual(grants, []);
  assert.ok(!sequence.includes("grant"));
  assert.ok(!sequence.includes("native-hook"));
  assert.deepEqual(seen[0], {
    schema_version: 1,
    operation: "buyer.grant",
    actor: { type: "user", id: "user_1" },
    origin: "admin",
    already_active: false,
    company: { id: "A", name: "Atelier", status: "active", currency_code: "eur" },
    customer: { id: "bob", email: "bob@example.test", has_account: true },
  });
  assert.ok(Object.isFrozen(seen[0]));
});

test("a native hook refusal never calls grantBuyer", async () => {
  reset();
  hookMode = "refuse";
  const { container, grants } = scope(new B2BExtensionRegistry());
  const { errors } = await grantCompanyBuyerWorkflow(container).run({
    input,
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /hook refused/);
  assert.deepEqual(grants, []);
});

for (const missing of ["company", "customer"] as const)
  test(`a missing ${missing} is refused before any extension callback or hook`, async () => {
    reset();
    const registry = new B2BExtensionRegistry().register({
      id: "observer",
      validateBuyerGrant: () => void sequence.push("extension"),
    });
    const { container, grants } = scope(registry, { [missing]: null });
    const { errors } = await grantCompanyBuyerWorkflow(container).run({
      input,
      throwOnError: false,
    });
    assert.match(errors[0].error.message, new RegExp(`${missing} not found`, "i"));
    assert.ok(!sequence.includes("extension"));
    assert.ok(!sequence.includes("native-hook"));
    assert.deepEqual(grants, []);
  });

test("two extensions run in deterministic id order, then the hook, then the grant", async () => {
  reset();
  const registry = new B2BExtensionRegistry()
    .register({ id: "seats", validateBuyerGrant: () => void sequence.push("ext-1") })
    .register({ id: "domain", validateBuyerGrant: () => void sequence.push("ext-2") });
  const { container, grants } = scope(registry, {
    company: { status: "suspended" },
    activeBuyer: true,
  });
  const { result, errors } = await grantCompanyBuyerWorkflow(container).run({
    input,
    throwOnError: false,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(sequence, [
    "retrieve-company",
    "retrieve-customer",
    "ext-2",
    "ext-1",
    "native-hook",
    "grant",
  ]);
  assert.equal(result.id, "buyer_1");
  assert.deepEqual(grants[0].slice(0,2), ["A","bob"]);
  assertNativeGrantContext(grants[0][2], { actor: { type: "user", id: "user_1" }, origin: "admin" });
});

test("the native hook receives only a frozen {grant} snapshot and cannot redirect the membership", async () => {
  reset();
  const { container, grants } = scope(new B2BExtensionRegistry());
  await grantCompanyBuyerWorkflow(container).run({ input });
  assert.deepEqual(hookCalls, [{ keys: ["grant"], frozen: true, mutation: "rejected" }]);
  assert.equal(grants[0][0], "A");
  assert.equal(grants[0][1], "bob");
});

test("an extension cannot redirect the membership either", async () => {
  reset();
  const registry = new B2BExtensionRegistry().register({
    id: "sneaky",
    validateBuyerGrant: (grant: any) => {
      try {
        grant.company.id = "B";
      } catch {}
    },
  });
  const { container, grants } = scope(registry);
  await grantCompanyBuyerWorkflow(container).run({ input });
  assert.equal(grants[0][0], "A");
});

test("without a session actor the grant is attributed to an explicit unknown actor", async () => {
  reset();
  const { container, grants } = scope(new B2BExtensionRegistry());
  await grantCompanyBuyerWorkflow(container).run({
    input: { company_id: "A", customer_id: "bob", origin: "admin" },
  });
  assertNativeGrantContext(grants[0][2], {
    actor: { type: "system", id: null, unknown: true },
    origin: "admin",
  });
});

function response() {
  return {
    statusCode: 200,
    data: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.data = data;
      return this;
    },
    send() {
      return this;
    },
  };
}

test("Admin POST buyers runs the validated workflow with the session actor", async () => {
  reset();
  const registry = new B2BExtensionRegistry().register({
    id: "observer",
    validateBuyerGrant: () => void sequence.push("extension"),
  });
  const { container, grants } = scope(registry);
  const res = response();
  await buyers(
    {
      method: "POST",
      params: { company_id: "A" },
      body: { customer_id: "bob" },
      auth_context: { actor_type: "user", actor_id: "user_42" },
      scope: container,
    } as any,
    res as any,
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.data.buyer.id, "buyer_1");
  assert.ok(sequence.includes("extension"), "the route must go through the workflow");
  assert.ok(sequence.includes("native-hook"));
  assert.deepEqual(grants[0].slice(0,2), ["A","bob"]);
  assertNativeGrantContext(grants[0][2], { actor: { type: "user", id: "user_42" }, origin: "admin" });
});

test("Admin POST buyers refuses a JSON actor and a refusing extension blocks the route", async () => {
  reset();
  const { container, grants } = scope(new B2BExtensionRegistry());
  await assert.rejects(
    buyers(
      {
        method: "POST",
        params: { company_id: "A" },
        body: { customer_id: "bob", actor_id: "forged" },
        auth_context: { actor_type: "user", actor_id: "user_42" },
        scope: container,
      } as any,
      response() as any,
    ),
    /actor_id|Unrecognized/,
  );
  assert.deepEqual(grants, []);

  reset();
  const refusing = scope(
    new B2BExtensionRegistry().register({
      id: "buyer-quota",
      validateBuyerGrant: () => {
        throw new Error("quota reached");
      },
    }),
  );
  await assert.rejects(
    buyers(
      {
        method: "POST",
        params: { company_id: "A" },
        body: { customer_id: "bob" },
        auth_context: { actor_type: "user", actor_id: "user_42" },
        scope: refusing.container,
      } as any,
      response() as any,
    ),
    (error: any) => { assert.match(error.message, /quota reached/); return true; },
  );
  assert.deepEqual(refusing.grants, []);
});

test("the generic workflow HTTP runner cannot start the Buyer grant workflow", () => {
  let nextCalled = false;
  assert.throws(
    () =>
      guardCoreWorkflowMutation(
        { originalUrl: "/admin/workflows/b2b-grant-company-buyer/run" } as any,
        {} as any,
        () => {
          nextCalled = true;
        },
      ),
    /dedicated B2B/,
  );
  assert.equal(nextCalled, false);
});

/** Native workflow context is part of the call contract, not just provenance. */
function assertNativeGrantContext(actual:any, expected:any){
 assert.deepEqual({actor:actual.actor,origin:actual.origin},expected);
 assert.equal(actual.__type,"MedusaContext");
 assert.equal(typeof actual.eventGroupId,"string");
 assert.ok(actual.eventGroupId.length>0);
}
