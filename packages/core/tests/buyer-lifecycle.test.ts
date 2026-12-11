import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { buyerLifecycleSql, withBuyerLifecycle } from "../src/lib/buyer-lifecycle";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";

test("Buyer directory lifecycle reaches native SQL before count and paging", async () => {
  const { GET } = await import("../src/api/admin/b2b/buyers/route");
  let response: any;
  const scope = { resolve: (key: string) => key === "remoteQuery" ? async (query: any) => {
    const variables = query.__value.customers.__args;
    assert.equal(variables.skip, 20); assert.equal(variables.take, 20);
    assert.equal(variables.filters.q, "Gabriel");
    assert.equal(variables.filters.lifecycle, undefined);
    const fragments = Object.keys(variables.filters).map(key => RawQueryFragment.getKnownFragment(key, false)).filter(Boolean);
    const status = fragments.find(fragment => fragment!.params.includes("invited"));
    assert.ok(status); assert.match(status.sql, /membership.active = true/);
    assert.match(status.sql, /accepted_customer_id =/); assert.match(status.sql, /has_account/);
    return { rows: [], metadata: { count: 41, skip: 20, take: 20 } };
  } : {} } as any;
  await GET({ scope, filterableFields: { q: "Gabriel", lifecycle: "invited" }, queryConfig: { fields: ["id", "email"], pagination: { skip: 20, take: 20 } } } as any,
    { setHeader() {}, json: (body: any) => { response = body; } } as any);
  assert.equal(response.count, 41); assert.equal(response.offset, 20); assert.deepEqual(response.customers, []);
});
test("Buyer lifecycle projection uses persisted native accounts and actual scoped invitations", async () => {
  let statement = ""; let bindings: unknown[] = [];
  const scope = { resolve: () => ({ raw: async (sql: string, values: unknown[]) => {
    statement = sql; bindings = values;
    return { rows: [{ id: "registered", status: "account_created" }, { id: "uninvited", status: "not_invited" }, { id: "invited", status: "invited" }, { id: "accepted", status: "invitation_accepted" }] };
  } }) } as any;
  const rows = await withBuyerLifecycle(scope, [{ id: "registered", has_account: true }, { id: "uninvited", has_account: false }, { id: "invited", has_account: false }, { id: "accepted", has_account: false }]);
  assert.deepEqual(rows.map(row => row.b2b_lifecycle), ["account_created", "not_invited", "invited", "invitation_accepted"]);
  assert.equal(rows[3].has_account, false);
  assert.match(statement, /case when customer.has_account then 'account_created'/);
  assert.match(statement, /membership.active = true and membership.deleted_at is null/);
  assert.match(statement, /company.deleted_at is null/);
  assert.match(statement, /invitation.accepted_customer_id = customer.id/);
  assert.match(statement, /order by coalesce\(invitation.token_issued_at, invitation.created_at\) desc/);
  assert.doesNotMatch(statement, /token_hash|delivery_error/);
  assert.deepEqual(bindings, [["registered", "uninvited", "invited", "accepted"]]);
  assert.equal(buyerLifecycleSql(scope, "customer").bindings.length, 0);
});
