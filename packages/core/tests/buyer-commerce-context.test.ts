import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { GET } from "../src/api/admin/b2b/commerce-context/route";

test("Buyer context exposes only the commerce mode with native Customer read policy", async () => {
  MedusaModule.isInstalled = () => true;
  const { default: middlewares } = await import("../src/api/middlewares.js");
  const route = (middlewares as any).routes.find((route: any) => route.matcher === "/admin/b2b/commerce-context");
  assert.deepEqual(route.methods, ["GET"]);
  assert.deepEqual(route.middlewares.flatMap((middleware: any) => middleware.policies ?? []), [{ resource: "customer", operation: "read" }]);
  for (const mode of ["mixed", "b2b_only"]) {
    let response: unknown;
    await GET({ scope: { resolve: () => ({ commerce: { mode }, listCommerceSettings: async () => [{ mode: "invalid", secret: "not-exposed" }] }) } } as any, { json: (body: unknown) => { response = body; } } as any);
    assert.deepEqual(response, { commerce: { mode } });
  }
});
