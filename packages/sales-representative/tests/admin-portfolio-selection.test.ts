import assert from "node:assert/strict";
import { test } from "node:test";
import {
  portfolioQuery,
  resolvePortfolioSelection,
} from "../../core/src/admin/lib/sales-selection";
const open = { restricted: false, profile: { active: true } };
const restricted = { restricted: true, profile: { active: true } };
test("an open representative starts in My companies and can explicitly switch to All", () => {
  assert.equal(resolvePortfolioSelection(open, new URLSearchParams()), "mine");
  assert.equal(
    resolvePortfolioSelection(open, new URLSearchParams("portfolio=all")),
    "all",
  );
  assert.deepEqual(portfolioQuery(open, "all"), { portfolio: "all" });
});
test("a restricted portfolio cannot be switched by URL or a remembered open preference", () => {
  assert.equal(
    resolvePortfolioSelection(
      restricted,
      new URLSearchParams("portfolio=all&sales_representative_id=other"),
      "all",
    ),
    "mine",
  );
  assert.deepEqual(portfolioQuery(restricted, "user:other"), {
    portfolio: "mine",
  });
});
test("explicit links override session preference and no plugin leaves queries unchanged", () => {
  assert.equal(
    resolvePortfolioSelection(
      open,
      new URLSearchParams("sales_representative_id=bob"),
      "mine",
    ),
    "user:bob",
  );
  assert.equal(
    resolvePortfolioSelection(open, new URLSearchParams(), "all"),
    "all",
  );
  assert.deepEqual(portfolioQuery(null, "mine"), {});
});
test("an Admin without a portfolio retains All and unassigned is a distinct selection", () => {
  assert.equal(
    resolvePortfolioSelection(
      { restricted: false, profile: null },
      new URLSearchParams(),
    ),
    "all",
  );
  assert.deepEqual(portfolioQuery(open, "unassigned"), { unassigned: "true" });
});
