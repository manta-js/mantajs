import { test } from "node:test";
import assert from "node:assert/strict";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { GET as ownersGet } from "../src/api/admin/lists/personal-owners/route";
import { GET as ownerGet } from "../src/api/admin/lists/personal-owners/[customer_id]/route";
import { createRequire } from "node:module";
const { default: middleware } = createRequire(import.meta.url)("../src/api/middlewares") as typeof import("../src/api/middlewares");

// A legitimate global merchant and the public Customer SDK port. Native search
// execution and real HTTP authentication are qualified separately in Medusa.
function fixture(query: Record<string, unknown> = {}) {
  const calls: { filters: unknown; config: unknown }[] = [];
  const reads: { id: string; config: unknown }[] = [];
  const customer = { id: "customer_emma", first_name: "Emma", last_name: "Atelier", email: "emma@example.test", phone: "private-phone", metadata: { private: true } };
  let userReads = 0;
  const req = { query, params: { customer_id: customer.id }, auth_context: { actor_type: "user", actor_id: "merchant_qa" }, scope: {
    resolve(key: string) {
      if (key === Modules.USER) return { retrieveUser: async () => { userReads++; return { id: "merchant_qa" }; } };
      if (key === Modules.CUSTOMER) return {
        listAndCountCustomers: async (filters: unknown, config: unknown) => { calls.push({ filters, config }); return [[customer], 41]; },
        retrieveCustomer: async (id: string, config: unknown) => { reads.push({ id, config }); return customer; },
      };
      throw new Error("Unexpected fixture module");
    },
  } } as unknown as AuthenticatedMedusaRequest;
  const headers: Record<string, unknown> = {}; let body: unknown;
  const res = { setHeader: (name: string, value: unknown) => { headers[name.toLowerCase()] = value; }, json: (value: unknown) => { body = value; } } as unknown as MedusaResponse;
  return { req, res, calls, reads, headers, body: () => body, userReads: () => userReads };
}

test("personal-owner directory uses native q/count/pagination and stable ordering, returning only names", async () => {
  for (const q of ["Emma", "Atelier", "emma@example.test"]) {
    const f = fixture({ q: ` ${q} `, limit: "20", offset: "20" }); await ownersGet(f.req, f.res);
    assert.deepEqual(f.calls, [{ filters: { q }, config: { select: ["id", "first_name", "last_name"], take: 20, skip: 20, order: { first_name: "ASC", last_name: "ASC", id: "ASC" } } }]);
    assert.deepEqual(f.body(), { customers: [{ id: "customer_emma", first_name: "Emma", last_name: "Atelier" }], count: 41, limit: 20, offset: 20 });
    assert.equal(f.headers["cache-control"], "private, no-store"); assert.equal(f.userReads(), 1);
  }
});
test("personal-owner directory defaults to twenty rows without introducing a Buyer or B2C segment", async () => {
  const f = fixture(); await ownersGet(f.req, f.res);
  assert.deepEqual(f.calls[0].filters, {});
  assert.deepEqual(f.calls[0].config, { select: ["id", "first_name", "last_name"], take: 20, skip: 0, order: { first_name: "ASC", last_name: "ASC", id: "ASC" } });
});
test("existing owner hydration uses the same minimal Customer projection", async () => {
  const f = fixture(); await ownerGet(f.req, f.res);
  assert.deepEqual(f.reads, [{ id: "customer_emma", config: { select: ["id", "first_name", "last_name"] } }]);
  assert.deepEqual(f.body(), { customer: { id: "customer_emma", first_name: "Emma", last_name: "Atelier" } });
  assert.equal(f.headers["cache-control"], "private, no-store"); assert.equal(f.userReads(), 1);
});
test("directory declares native customer read in addition to the Lists store-read policy", () => {
  const policies = (matcher: string) => (middleware.routes ?? []).filter(route => route.matcher === matcher).flatMap(route => route.middlewares ?? []).flatMap(handler => typeof handler === "function" && "policies" in handler ? handler.policies as { resource: string; operation: string }[] : []);
  assert.ok(policies("/admin/lists*").some(policy => policy.resource === "store" && policy.operation === "read"));
  assert.deepEqual(policies("/admin/lists/personal-owners*"), [{ resource: "customer", operation: "read" }]);
});
