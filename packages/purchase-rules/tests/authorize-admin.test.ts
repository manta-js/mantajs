import test from "node:test";
import assert from "node:assert/strict";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { authorizePurchaseRulesAdmin } from "../src/lib/authorize-admin";
function request(actor_type = "api-key", actor_id = "apk_secret") {
  const key = {
    id: "apk_secret",
    type: "secret",
    revoked_at: null as Date | null,
    deleted_at: null,
  };
  return {
    key,
    req: {
      auth_context: { actor_type, actor_id },
      scope: {
        resolve: (name: string) => {
          if (name === "api_key")
            return {
              retrieveApiKey: async (
                id: string,
                config: { select: string[] },
              ) => {
                assert.equal(id, "apk_secret");
                assert.ok(!config.select.includes("token"));
                assert.ok(!config.select.includes("salt"));
                return key;
              },
            };
          if (name === "user")
            return { retrieveUser: async (id: string) => ({ id }) };
          throw new Error(name);
        },
      },
    },
  };
}
test("the exported native authorization adapter preserves the API-key actor and policy metadata", async () => {
  const { req } = request();
  const original = req.auth_context;
  const guard = authorizePurchaseRulesAdmin([
    { resource: "store", operation: "read" },
  ]);
  let advanced = false;
  await guard(req as any, {} as any, () => {
    advanced = true;
  });
  assert.ok(advanced);
  assert.strictEqual(req.auth_context, original);
  assert.equal(req.auth_context.actor_type, "api-key");
  assert.deepEqual((guard as any).policies, [
    { resource: "store", operation: "read" },
  ]);
});
test("headers and Customer contexts alone cannot bypass native authentication", async () => {
  const guard = authorizePurchaseRulesAdmin([
    { resource: "store", operation: "update" },
  ]);
  for (const header of ["Basic sk_synthetic", "Bearer sk_synthetic"])
    await assert.rejects(
      () =>
        Promise.resolve(
          guard({ headers: { authorization: header } } as any, {} as any, () =>
            assert.fail("Unexpected authorization"),
          ),
        ),
      /Authentication/,
    );
  const { req } = request("customer", "customer_1");
  await assert.rejects(
    () =>
      Promise.resolve(
        guard(req as any, {} as any, () =>
          assert.fail("Unexpected authorization"),
        ),
      ),
    /Authentication/,
  );
});
test("a key revoked after an earlier authentication is rejected on the next guard call", async () => {
  const { req, key } = request();
  const guard = authorizePurchaseRulesAdmin([
    { resource: "store", operation: "read" },
  ]);
  await guard(req as any, {} as any, () => {});
  key.revoked_at = new Date(0);
  await assert.rejects(
    () =>
      Promise.resolve(
        guard(req as any, {} as any, () =>
          assert.fail("Unexpected authorization"),
        ),
      ),
    /active native secret/,
  );
});
test("native RBAC still denies a verified key missing the requested permission", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const { req } = request();
  const guard = authorizePurchaseRulesAdmin([
    { resource: "store", operation: "update" },
  ]);
  const scoped = {
    ...req,
    rbac_context: { role_ids: ["role_reader"], permissions: ["store:read"] },
  };
  await assert.rejects(
    () =>
      Promise.resolve(
        guard(scoped as any, {} as any, () =>
          assert.fail("Unexpected permission grant"),
        ),
      ),
    /Insufficient permissions/,
  );
});

test("Company-scoped native RBAC grants cannot access the global policy API", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  for (const actor of ["user", "api-key"]) {
    for (const operation of ["read", "update"] as const) {
      const { req } = request(
        actor,
        actor === "user" ? "user_scoped" : "apk_secret",
      );
      const scoped = {
        ...req,
        rbac_context: {
          scope: { type: "company", id: "company_a" },
          role_ids: ["role_scoped"],
          permissions: [`store:${operation}`],
        },
      };
      let continued = false;
      await assert.rejects(
        () =>
          Promise.resolve(
            authorizePurchaseRulesAdmin([{ resource: "store", operation }])(
              scoped as any,
              {} as any,
              () => {
                continued = true;
              },
            ),
          ),
        (error: any) => error.type === "forbidden",
      );
      assert.equal(continued, false);
      assert.deepEqual(scoped.rbac_context.scope, {
        type: "company",
        id: "company_a",
      });
      assert.equal(scoped.auth_context.actor_type, actor);
    }
  }
});

test("unscoped native RBAC grants preserve global User and API-key policy access", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  for (const actor of ["user", "api-key"]) {
    const { req } = request(
      actor,
      actor === "user" ? "user_global" : "apk_secret",
    );
    const global = {
      ...req,
      rbac_context: {
        scope: null,
        role_ids: ["role_global"],
        permissions: ["store:read", "store:update"],
      },
    };
    let continued = false;
    await authorizePurchaseRulesAdmin([
      { resource: "store", operation: "update" },
    ])(global as any, {} as any, () => {
      continued = true;
    });
    assert.equal(continued, true);
  }
});
