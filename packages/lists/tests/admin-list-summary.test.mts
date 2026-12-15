import test from "node:test";
import assert from "node:assert/strict";
import { adminListSummaries } from "../src/lib/admin-list-summary";

test("summary projection skips empty pages, rejects unbounded parent pages and binds deduplicated IDs", async () => {
  const calls: { sql: string; bindings: string[] }[] = [];
  const scope: any = { resolve: (key: string) => {
    assert.equal(key, "__pg_connection__");
    return { raw: async (sql: string, bindings: string[]) => { calls.push({ sql, bindings }); return { rows: [{ list_id: "lst_one", reference_count: "2", quantity_total: "6", product_count: "1" }] }; } };
  } };
  assert.equal((await adminListSummaries(scope, [])).size, 0);
  assert.equal(calls.length, 0);
  await assert.rejects(() => adminListSummaries(scope, Array(101).fill("lst_one")));
  await assert.rejects(() => adminListSummaries(scope, ["invalid id"]));
  const result = await adminListSummaries(scope, ["lst_one", "lst_one"]);
  assert.deepEqual(calls[0].bindings, ["lst_one"]);
  assert.equal(calls[0].sql.includes("lst_one"), false);
  assert.deepEqual(result.get("lst_one"), { reference_count: 2, quantity_total: 6, product_count: 1 });
});
