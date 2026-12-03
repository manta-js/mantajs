import test from "node:test";
import assert from "node:assert/strict";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { authorizeAdmin } from "../src/lib/authorize-admin";

test("Admin authorization requires a merchant identity even without RBAC", async () => {
  const guard = authorizeAdmin({ resource: "order", operation: "read" });
  for (const auth_context of [
    undefined,
    { actor_type: "customer", actor_id: "customer-a" },
    { actor_type: "user", actor_id: "" },
  ]) {
    await assert.rejects(
      () =>
        guard(
          { auth_context } as unknown as MedusaRequest,
          {} as MedusaResponse,
          () => undefined,
        ),
      /Merchant authentication/,
    );
  }
});

test("Admin adapter preserves native RBAC refusal, grants and policy metadata", async () => {
  const original = MedusaModule.isInstalled;
  MedusaModule.isInstalled = () => true;
  try {
    const guard = authorizeAdmin({ resource: "order", operation: "create" });
    for (const permissions of [[], ["order:read"], ["order:create"], ["*:*"]]) {
      const req = {
        auth_context: { actor_type: "user", actor_id: "merchant" },
        rbac_context: { role_ids: ["role"], permissions },
      } as unknown as MedusaRequest;
      let continued = false;
      const invoke = () =>
        guard(req, {} as MedusaResponse, () => {
          continued = true;
        });
      if (permissions.includes("order:create") || permissions.includes("*:*")) {
        await invoke();
        assert.equal(continued, true);
      } else {
        await assert.rejects(invoke, /Insufficient permissions/);
        assert.equal(continued, false);
      }
    }
    assert.deepEqual((guard as typeof guard & { policies: unknown }).policies, [
      { resource: "order", operation: "create" },
    ]);
  } finally {
    MedusaModule.isInstalled = original;
  }
});


test("a scoped native role cannot authorize global B2B Admin APIs", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  for (const resource of ["order", "b2b_company"] as const) {
    const req = { auth_context: { actor_type: "user", actor_id: "scoped_merchant" }, rbac_context: { scope: { type: "company", id: "company_a" }, role_ids: ["scoped_role"], permissions: ["*:*"] } };
    let advanced = false;
    await assert.rejects(() => authorizeAdmin({ resource, operation: "read" })(req as unknown as MedusaRequest, {} as MedusaResponse, () => { advanced = true; }), (error: unknown) => (error as { type?: string }).type === "forbidden");
    assert.equal(advanced, false);
    assert.deepEqual(req.rbac_context.scope, { type: "company", id: "company_a" });
  }
});
