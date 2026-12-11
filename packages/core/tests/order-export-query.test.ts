import assert from "node:assert/strict";
import test from "node:test";
import { orderExportQuery } from "../src/admin/lib/order-export-query";

test("CSV selection follows current native filters and drops paging, never a remembered company or search", () => {
  const query = orderExportQuery(new URLSearchParams("q=current&company_id=B&offset=20&limit=20&created_at=%7B%22%24gte%22%3A%222026-01-01%22%7D"), {});
  assert.equal(query.get("q"), "current");
  assert.equal(query.get("company_id"), "B");
  assert.equal(query.has("offset"), false); assert.equal(query.has("limit"), false);
  assert.equal(query.get("created_at"), '{"$gte":"2026-01-01"}');
  assert.deepEqual([...orderExportQuery(new URLSearchParams(), {})], [["format", "csv"]]);
});

test("export applies trusted portfolio selection after URL inputs without changing those inputs", () => {
  const params = new URLSearchParams("portfolio=all&sales_representative_id=foreign&unassigned=true&status=pending");
  const query = orderExportQuery(params, { sales_representative_id: "assigned" });
  assert.equal(query.get("sales_representative_id"), "assigned");
  assert.equal(query.has("unassigned"), false); assert.equal(query.has("portfolio"), false);
  assert.equal(query.get("status"), "pending");
  assert.equal(params.get("sales_representative_id"), "foreign");
});
