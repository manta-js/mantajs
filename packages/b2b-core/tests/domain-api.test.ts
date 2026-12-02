import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGroup,
  updateGroup,
  listGroups,
  addGroupCompanies,
} from "../src/api/admin/b2b/company-groups/handlers.ts";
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
  };
}
function request(svc: any, body = {}, query = {}) {
  return {
    body,
    query,
    params: { group_id: "resellers" },
    scope: { resolve: () => svc },
  } as any;
}
test("group creation trims the name and refuses unsupported fields", async () => {
  let saved: any;
  const svc = {
    createCompanyGroups: async (data: any) => {
      saved = data;
      return { id: "group", ...data };
    },
  };
  const res = response();
  await createGroup(request(svc, { name: "  Resellers  " }), res as any);
  assert.equal(saved.name, "Resellers");
  assert.equal(res.statusCode, 201);
  for (const input of [{ name: " " }, { name: "Resellers", company_id: "A" }]) {
    saved = null;
    await assert.rejects(createGroup(request(svc, input), response() as any));
    assert.equal(saved, null);
  }
});
test("partial group edits preserve omitted description and metadata", async () => {
  let saved: any;
  const svc = {
    retrieveCompanyGroup: async () => ({ id: "resellers" }),
    updateCompanyGroups: async (data: any) => {
      saved = data;
      return data;
    },
  };
  await updateGroup(request(svc, { name: "New name" }), response() as any);
  assert.deepEqual(saved, { id: "resellers", name: "New name" });
});
test("group search and pagination are applied before the count", async () => {
  let filters: any, config: any;
  const svc = {
    listAndCountCompanyGroups: async (f: any, c: any) => {
      filters = f;
      config = c;
      return [[{ id: "group" }], 73];
    },
  };
  const res = response();
  await listGroups(
    request(svc, {}, { q: "seller", limit: "10", offset: "20", order: "name" }),
    res as any,
  );
  assert.deepEqual(filters, { name: { $ilike: "%seller%" } });
  assert.equal(config.take, 10);
  assert.equal(config.skip, 20);
  assert.deepEqual(config.order, { name: "ASC", id: "ASC" });
  assert.equal(res.data.count, 73);
  await assert.rejects(
    listGroups(request(svc, {}, { limit: 101 }), response() as any),
  );
});
test("group membership accepts only Company IDs and delegates the atomic domain operation", async () => {
  let seen: any;
  const svc = {
    addCompaniesToGroup: async (...args: any[]) => {
      seen = args;
      return { id: "resellers" };
    },
  };
  await addGroupCompanies(
    request(svc, { company_ids: ["A", "B"] }),
    response() as any,
  );
  // Unauthenticated test request: attributed to Admin with an explicit unknown actor.
  assert.deepEqual(seen, ["resellers", ["A", "B"], { origin: "admin" }]);
  await assert.rejects(
    addGroupCompanies(
      request(svc, { company_ids: ["A"], customer_ids: ["alice"] }),
      response() as any,
    ),
  );
});
