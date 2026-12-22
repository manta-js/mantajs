import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { requireGlobalAdminContext } from "@mantajs/core/lib/authorize-admin";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { nativeNegotiationMiddlewares } from "../src/negotiation/lib/native-api";
 test("negotiation native mirrors refuse ancestor scopes before native policies", () => {
   assert.ok(nativeNegotiationMiddlewares.length > 0);
   for (const route of nativeNegotiationMiddlewares) {
     assert.equal(route.middlewares[0], requireGlobalAdminContext, String(route.matcher));
     const scoped = { auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { scope: { type: "company", id: "other" } } };
     const original = MedusaModule.isInstalled;
     MedusaModule.isInstalled = () => true;
     try { assert.throws(() => requireGlobalAdminContext(scoped as any, {} as any, () => { throw new Error("must not advance"); }), /unscoped RBAC context/); }
     finally { MedusaModule.isInstalled = original; }
   }
 });
