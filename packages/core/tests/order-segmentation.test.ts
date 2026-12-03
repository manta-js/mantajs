import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  orderAttributionFilter,
  restrictNativeOrderList,
  scopedOrderFilters,
} from "../src/lib/order-segmentation";

test("native B2C restriction preserves filters without fetching attribution IDs", async () => {
  const filters = { status: ["pending"], id: ["order_personal", "order_2"] };
  const req: any = {
    method: "GET",
    filterableFields: filters,
    scope: {
      resolve: () => {
        throw new Error("Segmentation must not collect context IDs");
      },
    },
  };
  let called = false;
  await restrictNativeOrderList(
    req,
    { setHeader() {} } as any,
    (() => {
      called = true;
    }) as any,
  );
  assert.equal(called, true);
  assert.deepEqual(req.filterableFields.$and[0], filters);
  const key = Object.keys(req.filterableFields.$and[1])[0];
  const fragment = RawQueryFragment.getKnownFragment(key, false);
  assert.match(fragment?.sql ?? "", /^not \(exists \(\s*select 1 from b2b_order_context/);
  assert.ok(fragment?.sql.includes("deleted_at is null"));
});

test("native search (q) stays top-level: the ORM never reads it as an Order column", async () => {
  const req: any = {
    method: "GET",
    filterableFields: { q: "zz_nonmatching", status: ["pending"] },
  };
  await restrictNativeOrderList(req, { setHeader() {} } as any, (() => {}) as any);
  assert.equal(req.filterableFields.q, "zz_nonmatching");
  assert.deepEqual(req.filterableFields.$and[0], { status: ["pending"] });
  assert.ok(
    req.filterableFields.$and.every((part: object) => !("q" in part)),
    "q inside $and reaches the ORM as Order.q",
  );
  assert.ok(RawQueryFragment.getKnownFragment(Object.keys(req.filterableFields.$and[1])[0], false));
});

test("scoped order filters hoist one search term from any part", () => {
  const scope = { is_draft_order: false };
  assert.deepEqual(scopedOrderFilters({ status: ["pending"] }, scope), {
    $and: [{ status: ["pending"] }, scope],
  });
  assert.deepEqual(scopedOrderFilters({ q: "alice" }, { q: "alice" }, scope), {
    q: "alice",
    $and: [{}, {}, scope],
  });
  assert.throws(
    () => scopedOrderFilters({ q: "alice" }, { q: "bob" }),
    (error: any) => error.type === "invalid_data",
  );
});

test("asynchronous export input never contains ephemeral SQL fragments", async () => {
  const filters = { q: "Alice" };
  const req: any = { method: "POST", filterableFields: filters };
  await restrictNativeOrderList(
    req,
    { setHeader() {} } as any,
    (() => {}) as any,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(req.filterableFields)), filters);
});

const sqlOf = (filter: Record<string, unknown>) =>
  String(RawQueryFragment.getKnownFragment(Object.keys(filter)[0], false)!.sql);

test("personal orders exclude Company orders pending their attribution", () => {
  const personal = sqlOf(orderAttributionFilter({ type: "personal" }));
  assert.match(personal, /^not \(exists \(\s*select 1 from b2b_order_context ctx/);
  // Only a live Core placement named by the order and bound to its customer
  // counts; order metadata alone never classifies an order.
  assert.match(personal, /from b2b_order_placement placement/);
  assert.match(personal, /placement\.deleted_at is null/);
  assert.match(personal, /placement\.id = [^\s]+\.metadata->>'b2b_placement'/);
  assert.match(personal, /placement\.customer_id is not distinct from [^\s]+\.customer_id/);
  assert.doesNotMatch(personal, /b2b_context/);
});

test("a bound placement keeps a Company order out of the personal segment without its attribution", () => {
  const personal = sqlOf(orderAttributionFilter({ type: "personal" }));
  // Durable origin: the attribution binds the placement to the order and the
  // placement outlives the attribution until the native order is deleted.
  assert.match(personal, /placement\.order_id = [^\s]+\.id/);
  // The metadata name only qualifies an unbound placement.
  assert.match(personal, /placement\.order_id is null\s+and placement\.id = [^\s]+\.metadata->>'b2b_placement'/);
});

test("B2B order lists still require a Company attribution", () => {
  for (const filter of [
    orderAttributionFilter({ type: "company" }),
    orderAttributionFilter({ type: "company", company_id: "company_A" }),
  ]) {
    const sql = sqlOf(filter);
    assert.match(sql, /^exists \(\s*select 1 from b2b_order_context ctx/);
    assert.doesNotMatch(sql, /b2b_order_placement/);
  }
});
