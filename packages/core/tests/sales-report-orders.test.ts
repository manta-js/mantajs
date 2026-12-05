import assert from "node:assert/strict";
import { test } from "node:test";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import { MedusaError } from "@medusajs/framework/utils";
import { readNativeSalesReportOrders } from "../src/sales-report-orders";

function fixture(count = 1, missingId?: string) {
  const calls: any[] = [];
  const manager = {
    execute: async (sql: string, bindings: unknown[]) => {
      calls.push({ sql, bindings });
      assert.doesNotMatch(sql, /\b(insert|update|delete)\b/i);
      return Array.from({ length: count }, (_, i) => ({
        id: `order-${i}`,
        company_id: "company",
        created_at: "2026-01-01T00:00:00Z",
        currency_code: "eur",
      }));
    },
  };
  const graphCalls: any[] = [];
  const scope = createContainer().register({
    query: asValue({
      graph: async (input: any) => {
        graphCalls.push(input);
        assert.ok(input.fields.includes("raw_total"));
        assert.ok(input.filters.id.length <= 100);
        return {
          data: input.filters.id
            .filter((id: string) => id !== missingId)
            .map((id: string) => ({
              id,
              raw_total: {
                value: "90071992547409931234567890.12345678901234567891",
              },
              total: 0,
            })),
        };
      },
    }),
  });
  return { calls, manager, scope, graphCalls };
}
const filters = {
  company_filter: { sql: "report_company.id=?", bindings: ["company"] },
  excluded_orders: {
    sql: "not exists(select 1 from fixture_facts f where f.order_id=report_order.id)",
    bindings: [],
  },
  from: "2026-01-01T00:00:00Z",
  to: "2027-01-01T00:00:00Z",
  currency_code: "eur",
  limit: 10001,
};
test("native report reader scopes validated B2B Orders and dates/currency before its SQL bound", async () => {
  const f = fixture();
  const result = await readNativeSalesReportOrders(f.scope as any, filters, {
    manager: f.manager,
  } as never);
  const { sql, bindings } = f.calls[0];
  const where = sql.slice(0, sql.lastIndexOf("limit"));
  for (const fragment of [
    "is_draft_order=false",
    "report_order.deleted_at is null",
    "report_context.deleted_at is null",
    "report_company.deleted_at is null",
    "report_company.id=?",
    "not exists",
    "report_order.created_at >= ?",
    "report_order.created_at < ?",
    "report_order.currency_code=?",
  ])
    assert.ok(where.includes(fragment), fragment);
  assert.deepEqual(bindings, [
    "company",
    filters.from,
    filters.to,
    "eur",
    10001,
  ]);
  assert.equal(
    result[0].amount,
    "90071992547409931234567890.12345678901234567891",
  );
  assert.equal(result[0].company_id, "company");
});
for (const count of [1, 10001]) {
  test(`a disappeared SQL-selected Order fails closed instead of shrinking the ${count}-row report bound`, async () => {
    // At 10001 rows, the vanished last selected ID is the overflow sentinel.
    // Silently skipping it would hide a further eligible Order outside the bound.
    const f = fixture(count, `order-${count - 1}`);
    await assert.rejects(
      () =>
        readNativeSalesReportOrders(f.scope as any, filters, {
          manager: f.manager,
        } as never),
      (error: any) => {
        assert.equal(error.type, MedusaError.Types.INVALID_DATA);
        assert.match(error.message, /data changed.*retry/i);
        assert.doesNotMatch(error.message, /order-|company/);
        return true;
      },
    );
    assert.equal(
      f.calls.length,
      1,
      "No recursive SQL reconstruction or automatic retry",
    );
    assert.equal(f.graphCalls.length, Math.ceil(count / 100));
  });
}
test("native totals are loaded in bounded Graph batches with exact raw values", async () => {
  const f = fixture(205);
  const result = await readNativeSalesReportOrders(f.scope as any, filters, {
    transactionManager: f.manager,
  } as never);
  assert.equal(result.length, 205);
  assert.deepEqual(
    f.graphCalls.map((call) => call.filters.id.length),
    [100, 100, 5],
  );
});
test("native report reader rejects invalid bounds before any SQL", async () => {
  const f = fixture();
  for (const limit of [0, -1, 10002, NaN, 1.5])
    await assert.rejects(
      () =>
        readNativeSalesReportOrders(f.scope as any, { ...filters, limit }, {
          manager: f.manager,
        } as never),
      /Invalid report bound/,
    );
  assert.equal(f.calls.length, 0);
});
