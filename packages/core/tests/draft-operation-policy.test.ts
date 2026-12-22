import test from "node:test";
import assert from "node:assert/strict";
import {
  registerDraftOperationPolicy,
  withDraftOperationPolicies,
} from "../src/lib/draft-operation-policy";
function scope() {
  const values = new Map<string, any>();
  values.set("__pg_connection__", {raw:async()=>({rows:[]})});
  return {
    hasRegistration: (key: string) => values.has(key),
    resolve: (key: string) => values.get(key),
    register: (entries: any) => {
      for (const [key, v] of Object.entries(entries))
        values.set(key, (v as any).resolve());
    },
  } as any;
}
test("Core draft operations need no optional policy", async () => {
  const req = {
    scope: scope(),
    params: { id: "order_a" },
    method: "POST",
    originalUrl: "/admin/b2b/draft-orders/order_a/edit",
  } as any;
  assert.equal(await withDraftOperationPolicies(req, async () => 42), 42);
});
test("a registered draft policy serializes and can refuse native mutation without bypassing handler", async () => {
  const container = scope(),
    calls: string[] = [];
  registerDraftOperationPolicy(container, {
    id: "commercial",
    run: async (input, context, next) => {
      calls.push(input.order_id);
      assert.equal(context.container, container);
      return next();
    },
  });
  const req = {
    scope: container,
    params: { id: "order_a" },
    method: "POST",
    originalUrl: "/admin/b2b/draft-orders/order_a/edit",
  } as any;
  assert.equal(
    await withDraftOperationPolicies(req, async () => {
      calls.push("native");
      return 7;
    }),
    7,
  );
  assert.deepEqual(calls, ["order_a", "native"]);
  assert.throws(
    () =>
      registerDraftOperationPolicy(container, {
        id: "commercial",
        run: async (_i, _c, n) => n(),
      }),
    /already registered/,
  );
});
test("draft policy registration belongs to the application, and denial prevents the handler", async () => {
  const a = scope(),
    b = scope();
  registerDraftOperationPolicy(a, {
    id: "deny",
    run: async () => {
      throw Error("Draft bound to a negotiation");
    },
  });
  const req = {
    scope: a,
    params: { id: "order_a" },
    method: "POST",
    originalUrl: "x",
  } as any;
  let invoked = false;
  await assert.rejects(
    () =>
      withDraftOperationPolicies(req, async () => {
        invoked = true;
      }),
    /bound/,
  );
  assert.equal(invoked, false);
  assert.equal(
    await withDraftOperationPolicies({ ...req, scope: b }, async () => true),
    true,
  );
});
