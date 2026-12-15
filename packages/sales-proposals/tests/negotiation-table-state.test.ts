import assert from "node:assert/strict";
import { test } from "node:test";
import { readTableState, patchTableState } from "../src/admin/shared/lib/table-state";

test("adding a native filter keeps its pending editor until a value is selected", () => {
  const pending = patchTableState(new URLSearchParams(), "quote_requests", { filtering: { status: null }, pageIndex: 0 });
  assert.deepEqual(readTableState(pending, "quote_requests").filtering, { status: null });
  const selected = patchTableState(pending, "quote_requests", { filtering: { status: "published" } });
  assert.deepEqual(readTableState(selected, "quote_requests").filtering, { status: "published" });
});

test("negotiation table restores filters, search, columns, sorting and page independently", () => {
  let params = new URLSearchParams("tab=details&other=keep");
  params = patchTableState(params, "sales_proposals", { pageIndex: 2, search: "Rivage", sorting: { id: "created_at", desc: true }, filtering: { status: ["published"] }, columns: { revision: false } });
  params = patchTableState(params, "quote_requests", { search: "Customer", pageIndex: 1 });
  const state = readTableState(params, "sales_proposals");
  assert.equal(state.pageIndex, 2);
  assert.equal(state.search, "Rivage");
  assert.deepEqual(state.sorting, { id: "created_at", desc: true });
  assert.deepEqual(state.filtering, { status: ["published"] });
  assert.deepEqual(state.columns, { revision: false });
  assert.equal(readTableState(params, "quote_requests").search, "Customer");
  assert.equal(params.get("tab"), "details");
  assert.equal(params.get("other"), "keep");
  params = patchTableState(params, "sales_proposals", { search: "", pageIndex: 0 });
  assert.equal(readTableState(params, "sales_proposals").pageIndex, 0);
  assert.deepEqual(readTableState(params, "sales_proposals").filtering, { status: ["published"] });
});
test("malformed table URLs cannot turn pagination negative or inject non-control state", () => {
  for (const raw of ["bad JSON", "[]", "null", '{"pageIndex":-7,"search":{},"sorting":{"id":4},"filtering":[],"columns":[]}']) {
    const params = new URLSearchParams({ "table:sales_proposals": raw });
    assert.deepEqual(readTableState(params, "sales_proposals"), { pageIndex: 0, search: "", sorting: null, filtering: {}, columns: {} });
  }
  const params = new URLSearchParams({ "table:sales_proposals": JSON.stringify({ pageIndex: 1.5, columns: { company: "false", revision: false }, filtering: { status: ["published"], invalid: {} } }) });
  assert.equal(readTableState(params, "sales_proposals").pageIndex, 0);
  assert.deepEqual(readTableState(params, "sales_proposals").columns, { revision: false });
  assert.deepEqual(readTableState(params, "sales_proposals").filtering, { status: ["published"] });
});
