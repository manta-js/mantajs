import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import commitOrderAttribution from "../src/subscribers/order-placed";

function fixture(
  fact: any,
  native: any = { id: "order_A", is_draft_order: false },
  company = "company_A",
) {
  const commits: any[] = [];
  let queries = 0;
  const container: any = {
    resolve(key: string) {
      if (key === "sales_representative")
        return {
          getFactByKey: async () => fact,
          effectiveRepresentatives: async () =>
            assert.fail(
              "Attribution must never be recalculated at event delivery",
            ),
          commitFact: async (...args: any[]) => commits.push(args),
        };
      if (key === "query")
        return {
          graph: async () => {
            queries++;
            return { data: native ? [native] : [] };
          },
        };
      if (key === "b2b_core")
        return { listOrderContexts: async () => [{ company_id: company }] };
      throw new Error(key);
    },
  };
  return { container, commits, queries: () => queries };
}
const pending = {
  state: "prepared",
  dedupe_key: "order.placed:order_A",
  company_id: "company_A",
  representatives: [{ user_id: "bob", name: "Bob Vidal" }],
};
test("successful native delivery commits the prepared attribution without reading the current portfolio", async () => {
  const f = fixture(pending);
  await commitOrderAttribution({
    event: { data: { id: "order_A" } },
    container: f.container,
  } as any);
  assert.deepEqual(f.commits, [["order.placed:order_A", "order_A"]]);
});
test("old orders without a prepared attribution remain historically unknown", async () => {
  const f = fixture(null);
  await commitOrderAttribution({
    event: { data: { id: "order_A" } },
    container: f.container,
  } as any);
  assert.equal(f.queries(), 0);
  assert.deepEqual(f.commits, []);
});
test("a repeated event does not write an already committed attribution", async () => {
  const f = fixture({ ...pending, state: "committed" });
  await commitOrderAttribution({
    event: { data: { id: "order_A" } },
    container: f.container,
  } as any);
  assert.deepEqual(f.commits, []);
});
test("a draft or a mismatched company cannot become a recorded sale", async () => {
  for (const f of [
    fixture(pending, { id: "order_A", is_draft_order: true }),
    fixture(pending, undefined, "company_C"),
  ]) {
    await assert.rejects(() =>
      commitOrderAttribution({
        event: { data: { id: "order_A" } },
        container: f.container,
      } as any),
    );
    assert.deepEqual(f.commits, []);
  }
});
