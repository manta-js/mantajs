import assert from "node:assert/strict";
import test from "node:test";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import {
  nativeNegotiationHandlers,
  nativeNegotiationOperation,
} from "../../src/negotiation/lib/native-api";

const operations = Object.entries(nativeNegotiationHandlers).flatMap(
  ([operation, handlers]) =>
    Object.keys(handlers).map((method) => ({ operation, method })),
);
const refusedContexts = [
  {
    name: "scoped RBAC merchant",
    auth_context: { actor_type: "user", actor_id: "merchant" },
    rbac_context: {
      scope: { type: "company", id: "other_company" },
      role_ids: ["scoped_role"],
      permissions: ["*:*"],
    },
    type: "forbidden",
  },
  {
    name: "secret API key",
    auth_context: { actor_type: "api-key", actor_id: "secret_key" },
    type: "unauthorized",
  },
  {
    name: "customer",
    auth_context: { actor_type: "customer", actor_id: "buyer" },
    type: "unauthorized",
  },
  { name: "anonymous", auth_context: undefined, type: "unauthorized" },
] as const;

for (const context of refusedContexts) {
  test(`every native negotiation operation refuses ${context.name} before accessing resources`, async (t) => {
    t.mock.method(MedusaModule, "isInstalled", () => true);
    for (const { operation, method } of [
      ...operations,
      { operation: "unknown-operation", method: "POST" },
    ]) {
      await t.test(`${method} ${operation}`, async () => {
        let resolutions = 0;
        const scope = {
          resolve() {
            resolutions++;
            throw new Error("Native resource access before authorization");
          },
        };
        const req = {
          ...context,
          method,
          params: { negotiation_id: "proposal", id: "native_draft" },
          scope,
        } as any;
        await assert.rejects(
          nativeNegotiationOperation(operation)(req, {} as any),
          (error: any) => error.type === context.type,
        );
        assert.equal(resolutions, 0);
      });
    }
  });
}

test("an unscoped merchant advances to resource checks for every native negotiation operation", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  for (const { operation, method } of operations) {
    await t.test(`${method} ${operation}`, async () => {
      const resourceCheck = new Error("Resource check reached");
      let resolutions = 0;
      const req = {
        auth_context: { actor_type: "user", actor_id: "merchant" },
        rbac_context: { role_ids: ["merchant_role"], permissions: ["*:*"] },
        method,
        params: { negotiation_id: "proposal", id: "native_draft" },
        scope: {
          resolve() {
            resolutions++;
            throw resourceCheck;
          },
        },
      } as any;
      await assert.rejects(
        nativeNegotiationOperation(operation)(req, {} as any),
        (error) => error === resourceCheck,
      );
      assert.equal(resolutions, 1);
    });
  }
});
