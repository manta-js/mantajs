import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import SalesRepresentativeService from "../src/modules/sales-representative/service";

const known = {
  id: "known",
  name: "order.placed",
  company_id: "company",
  subject_type: "order",
  subject_id: "new",
  dedupe_key: "order.placed:new",
  occurred_at: "2026-12-03T00:00:00Z",
  currency_code: "eur",
  amount: "20",
  representatives: [{ user_id: "bob", name: "Bob" }],
  responsible_user_id: "bob",
  payload: {},
};
const old = {
  id: "old",
  company_id: "company",
  created_at: "2026-12-01T00:00:00Z",
  currency_code: "eur",
  amount: "80",
};

function fixture(facts: any[] = [known], native: any[] = [old]) {
  const queries: { sql: string; bindings: unknown[] }[] = [];
  const reads: any[] = [];
  const manager = {
    execute: async (sql: string, bindings: unknown[] = []) => {
      queries.push({ sql, bindings });
      assert.doesNotMatch(
        sql,
        /\b(insert|update|delete)\b/i,
        "Reporting must never persist inferred history",
      );
      if (/select f\.\* from sales_fact f/.test(sql)) return facts;
      if (sql.includes("select x.company_id"))
        return [
          {
            company_id: "company",
            user_id: "bob",
            first_name: "Bob",
            origin: "direct",
          },
        ];
      if (sql.includes("to_regclass")) return [{ present: false }];
      throw new Error(`Unexpected SQL ${sql}`);
    },
  };
  const service = new SalesRepresentativeService({
    baseRepository: { getFreshManager: () => manager },
  } as never);
  // Inject the future value directly for the red: the existing report ignores it.
  (service as any).nativeOrderReader = async (input: any, context: any) => {
    assert.equal(context.manager, manager);
    reads.push(input);
    return native;
  };
  return { service, manager, queries, reads };
}

test("pre-installation Orders are visible as historical unknown without writing a sales fact", async () => {
  const f = fixture();
  const result = await f.service.report({ view: "historical" }, {
    manager: f.manager,
  } as never);
  assert.equal(result.totals[0].orders_count, 2);
  assert.equal(result.totals[0].orders_total, "100");
  assert.equal(
    result.rows.find((row) => row.user_id === "unattributed")?.orders_total,
    "80",
  );
  assert.equal((result as any).native_orders.count, 1);
  assert.equal(
    (result as any).native_orders.date_basis,
    "native_order.created_at",
  );
  assert.equal(f.reads.length, 1);
  assert.match(f.reads[0].excluded_orders.sql, /not exists/i);
  assert.match(f.reads[0].excluded_orders.sql, /subject_id=report_order\.id/);
  assert.match(f.reads[0].excluded_orders.sql, /name='order.placed'/);
  assert.doesNotMatch(
    f.reads[0].excluded_orders.sql,
    /state\s*=/,
    "Prepared and committed facts both exclude fallback",
  );
});

test("current activity assigns old Orders to the live portfolio while keeping history unknown", async () => {
  const f = fixture();
  const result = await f.service.report(
    {
      view: "current",
      user_id: "bob",
      visible_user_id: "alice",
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-04T00:00:00Z",
      currency_code: "eur",
    },
    { manager: f.manager } as never,
  );
  assert.equal(result.rows[0].user_id, "bob");
  assert.equal(result.rows[0].orders_total, "100");
  const input = f.reads[0];
  assert.match(input.company_filter.sql, /report_company\.id/);
  assert.ok(input.company_filter.bindings.includes("alice"));
  assert.ok(input.company_filter.bindings.includes("bob"));
  assert.equal(input.limit, 10000);
  assert.equal(input.from, "2026-12-01T00:00:00Z");
  assert.equal(input.currency_code, "eur");
});

test("a historical named seller never receives unknown pre-installation Orders", async () => {
  const f = fixture();
  const result = await f.service.report(
    { view: "historical", user_id: "bob" },
    { manager: f.manager } as never,
  );
  assert.equal(result.totals[0].orders_total, "20");
  assert.equal(f.reads.length, 0);
});

test("native contributions deduplicate Order IDs already present as committed facts", async () => {
  const f = fixture([known], [old, old, { ...old, id: "new" }]);
  const result = await f.service.report(
    { view: "historical", attribution: "responsible" },
    { manager: f.manager } as never,
  );
  assert.equal(result.totals[0].orders_count, 2);
  assert.equal(result.totals[0].orders_total, "100");
});

test("the bound is shared by recorded facts and scoped native Orders", async () => {
  const facts = Array.from({ length: 9999 }, (_, i) => ({
    ...known,
    id: `fact-${i}`,
    subject_id: `new-${i}`,
    dedupe_key: `key-${i}`,
  }));
  const f = fixture(facts, [old, { ...old, id: "old-2" }]);
  await assert.rejects(
    () =>
      f.service.report({ view: "historical" }, { manager: f.manager } as never),
    (error: any) => {
      assert.equal(error.type, MedusaError.Types.INVALID_DATA);
      assert.match(error.message, /Narrow the report period/);
      return true;
    },
  );
  assert.equal(f.reads[0].limit, 2);
});
