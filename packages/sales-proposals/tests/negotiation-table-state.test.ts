import assert from "node:assert/strict";
import { test } from "node:test";
import { salesIntent, readTableState, patchTableState } from "../src/admin/shared/lib/table-state";

test("adding a native filter keeps its pending editor until a value is selected", () => {
  const pending = patchTableState(new URLSearchParams(), "sales_proposals", { filtering: { status: null }, pageIndex: 0 });
  assert.deepEqual(readTableState(pending, "sales_proposals").filtering, { status: null });
  const selected = patchTableState(pending, "sales_proposals", { filtering: { status: "published" } });
  assert.deepEqual(readTableState(selected, "sales_proposals").filtering, { status: "published" });
});

test("negotiation table restores filters, search, columns, sorting and page independently", () => {
  let params = new URLSearchParams("tab=details&other=keep");
  params = patchTableState(params, "sales_proposals", { pageIndex: 2, search: "Rivage", sorting: { id: "created_at", desc: true }, filtering: { status: ["published"] }, columns: { revision: false } });
  params = patchTableState(params, "buyers", { search: "Customer", pageIndex: 1 });
  const state = readTableState(params, "sales_proposals");
  assert.equal(state.pageIndex, 2);
  assert.equal(state.search, "Rivage");
  assert.deepEqual(state.sorting, { id: "created_at", desc: true });
  assert.deepEqual(state.filtering, { status: ["published"] });
  assert.deepEqual(state.columns, { revision: false });
  assert.equal(readTableState(params, "buyers").search, "Customer");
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

test("Sales views remain scoped when changing or clearing table filters", () => {
  for (const intent of ["prepared_order", "quote", "assistance"]) {
    const params = new URLSearchParams({ intent, "table:sales_proposals": JSON.stringify({ filtering: { intent: "quote" } }) });
    assert.deepEqual(readTableState(params, "sales_proposals").filtering, {});
    const next = patchTableState(params, "sales_proposals", { filtering: { status: "published" } });
    assert.equal(salesIntent(next), intent);
    assert.deepEqual(readTableState(next, "sales_proposals").filtering, { status: "published" });
    assert.equal(salesIntent(patchTableState(next, "sales_proposals", { filtering: {} })), intent);
  }
  assert.equal(salesIntent(new URLSearchParams("intent=invalid")), "prepared_order");
});
