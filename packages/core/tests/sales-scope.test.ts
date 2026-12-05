import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createContainer, asValue } from "@medusajs/framework/awilix";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  SALES_SCOPE_KEY,
  salesResourceFilter,
  withSalesFilter,
} from "../src/sales-scope";

function scope(userIds?: string[]) {
  return createContainer().register({
    [SALES_SCOPE_KEY]: asValue({
      actor_id: "alice",
      restricted: true,
      user_ids: userIds,
    }),
    sales_representative: asValue({
      portfolioQuery: {
        portfolioPredicate: (column: string, users: string[]) => ({
          sql: `exists (select 1 from fixture_assignment a where a.company_id = ${column} and a.user_id = ?)`,
          bindings: [users[0]],
        }),
      },
    }),
  }) as any;
}
test("an unrestricted selection leaves native filters intact", () => {
  const filters = { q: "acme", status: "pending" };
  assert.equal(withSalesFilter(scope(), filters, "order"), filters);
});
test("an empty restricted portfolio never broadens the query", () => {
  const filters = salesResourceFilter(scope([]), "company");
  const fragment = RawQueryFragment.getKnownFragment(
    Object.keys(filters)[0],
    false,
  )!;
  assert.equal(fragment.sql, "false");
});
test("orders join their company before pagination and keep search at top level", () => {
  const filters = withSalesFilter(
    scope(["alice"]),
    { q: "123", status: "pending" },
    "order",
  ) as any;
  assert.equal(filters.q, "123");
  const fragment = RawQueryFragment.getKnownFragment(
    Object.keys(filters.$and[1])[0],
    false,
  )!;
  assert.match(fragment.sql, /b2b_order_context/);
  assert.match(fragment.sql, /sales_company.company_id/);
  assert.deepEqual(fragment.params, ["alice"]);
});

test("restricted buyers cannot expand B2C customer-group members", async () => {
  const { customerRelationFields, withScopedCustomerRelations } =
    await import("../src/lib/native-segmentation.js");
  await assert.rejects(
    () =>
      withScopedCustomerRelations(
        scope(["alice"]),
        [{ id: "customer_accessible" }],
        customerRelationFields(["id", "groups.customers.email"]),
        { type: "company" },
      ),
    /Customer group member expansions/,
  );
});
