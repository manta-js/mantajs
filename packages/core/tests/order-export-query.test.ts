import assert from "node:assert/strict";
import test from "node:test";
import { orderExportQuery } from "../src/admin/lib/order-export-query";

test("CSV selection follows current native filters and drops paging, never a remembered company or search", () => {
  const query = orderExportQuery(new URLSearchParams("q=current&company_id=B&offset=20&limit=20&created_at=%7B%22%24gte%22%3A%222026-01-01%22%7D"));
  assert.equal(query.get("q"), "current");
  assert.equal(query.get("company_id"), "B");
  assert.equal(query.has("offset"), false); assert.equal(query.has("limit"), false);
  assert.equal(query.get("created_at"), '{"$gte":"2026-01-01"}');
  assert.deepEqual([...orderExportQuery(new URLSearchParams())], [["format", "csv"]]);
});

test("export ignores hidden portfolio preferences just as the current native list does", () => {
  const params = new URLSearchParams("portfolio=all&sales_representative_id=foreign&unassigned=true&status=pending");
  const query = orderExportQuery(params);
  assert.equal(query.has("sales_representative_id"), false);
  assert.equal(query.has("unassigned"), false); assert.equal(query.has("portfolio"), false);
  assert.equal(query.get("status"), "pending");
  assert.equal(params.get("sales_representative_id"), "foreign");
});

const effectiveSelections: Record<string, string>[] = [{portfolio:"mine"}, {sales_representative_id:"user_selected"}, {unassigned:"true"}, {portfolio:"all"}];
for (const selection of effectiveSelections)
  test(`CSV follows the current effective Sales selection ${JSON.stringify(selection)}`, () => {
    const params = new URLSearchParams("q=current&company_id=company_A&limit=20&offset=40&portfolio=mine&sales_representative_id=stale&unassigned=true");
    const query = orderExportQuery(params, selection);
    for (const key of ["portfolio", "sales_representative_id", "unassigned"])
      assert.equal(query.get(key), selection[key as keyof typeof selection] ?? null);
    assert.equal(query.get("company_id"), "company_A"); assert.equal(query.get("q"), "current");
    assert.equal(query.has("limit"), false); assert.equal(query.has("offset"), false);
    assert.equal(params.get("sales_representative_id"), "stale", "Do not mutate navigation state");
  });
test("an embedded Company Orders export does not inherit a global remembered Sales selection", () => {
  const query = orderExportQuery(new URLSearchParams("company_id=company_A&portfolio=mine"), {});
  assert.equal(query.get("company_id"), "company_A"); assert.equal(query.has("portfolio"), false);
});
