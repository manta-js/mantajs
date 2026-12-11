import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCompanyCommercialContext,
  orderCommercialContext,
  withoutPersonalGroups,
} from "../src/lib/commercial-context";
test("company targeting is resolved from current memberships and does not mutate Customer", async () => {
  const customer = {
    id: "alice",
    email: "alice@example.test",
    groups: [{ id: "vip" }],
  };
  const scope: any = {
    resolve: (name: string) =>
      name === "query"
        ? {
            graph: async () => ({
              data: [{ id: "personal", is_draft_order: false, customer }],
            }),
          }
        : {
            getCompanyGroupIds: async (id: string) =>
              id === "A" ? ["reseller"] : [],
            listOrderContexts: async ({ order_id }: any) =>
              order_id === "business"
                ? [{ company_id: "A", customer_id: "revoked" }]
                : [],
          },
  };
  assert.deepEqual(await getCompanyCommercialContext(scope, "A"), {
    commerce_type: "b2b",
    company_id: "A",
    company_group_ids: ["reseller"],
    company_audience: ["company:A", "group:reseller"],
  });
  assert.deepEqual(await orderCommercialContext(scope, "business", customer), {
    commerce_type: "b2b",
    company_id: "A",
    company_group_ids: ["reseller"],
    company_audience: ["company:A", "group:reseller"],
    customer: { id: "alice", email: "alice@example.test", groups: [] },
  });
  assert.deepEqual(customer.groups, [{ id: "vip" }]);
  assert.deepEqual(await orderCommercialContext(scope, "personal", customer), {
    commerce_type: "b2c",
  });
  assert.deepEqual(withoutPersonalGroups(null), { groups: [] });
});
