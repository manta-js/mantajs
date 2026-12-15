import test from "node:test";
import assert from "node:assert/strict";
import { companySearchPath, parseCompanyPage, createCompanySearchLoader } from "../src/admin/routes/b2b/company-credits/company-picker-query";

test("Company search uses bounded native query pagination and validates real record names", () => {
  const url = new URL(companySearchPath(" Atelier & Rivage ", 5), "http://localhost");
  assert.equal(url.pathname, "/admin/b2b/companies");
  assert.equal(url.searchParams.get("q"), "Atelier & Rivage");
  assert.equal(url.searchParams.get("limit"), "5");
  assert.equal(url.searchParams.get("offset"), "5");
  assert.deepEqual(parseCompanyPage({ companies: [{ id: "comp_1", name: "Atelier" }], count: 6 }), { companies: [{ id: "comp_1", name: "Atelier" }], count: 6 });
  for (const offset of [-1, 0.5, Number.NaN]) assert.throws(() => companySearchPath("", offset));
  for (const response of [{ companies: [{ id: "comp_1" }], count: 1 }, { companies: [], count: -1 }, { companies: "invalid", count: 1 }]) assert.throws(() => parseCompanyPage(response));
});
test("late Company search completion and cancelled requests cannot replace a newer visible page", async () => {
  const pending: Array<(value: unknown) => void> = [];
  const loader = createCompanySearchLoader(() => new Promise(resolve => pending.push(resolve)));
  const seen: string[] = [];
  const receive = (page: { companies: Array<{ name: string }> }) => seen.push(page.companies[0].name);
  const failure = (error: unknown) => { throw error; };
  const old = loader.load("Old", 0, receive, failure), fresh = loader.load("Fresh", 0, receive, failure);
  pending[1]({ companies: [{ id: "fresh", name: "Fresh" }], count: 1 }); await fresh;
  pending[0]({ companies: [{ id: "old", name: "Old" }], count: 1 }); await old;
  assert.deepEqual(seen, ["Fresh"]);
  const cancelled = loader.load("Cancelled", 0, receive, failure); loader.cancel();
  pending[2]({ companies: [{ id: "cancelled", name: "Cancelled" }], count: 1 }); await cancelled;
  assert.deepEqual(seen, ["Fresh"]);
});
