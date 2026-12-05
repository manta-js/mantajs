import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import SalesRepresentativeService from "../src/modules/sales-representative/service";

type View = "current" | "historical";
type Attribution = "associated" | "responsible";
function reportFixture(
  view: View,
  attribution: Attribution,
  visibleUser?: string,
) {
  const calls: { sql: string; bindings: unknown[] }[] = [];
  const manager = {
    execute: async (sql: string, bindings: unknown[] = []) => {
      calls.push({ sql, bindings });
      if (/select\s+f\.\*\s+from\s+sales_fact\s+f/i.test(sql)) {
        const beforeLimit = sql.slice(
          0,
          sql.toLowerCase().lastIndexOf("limit"),
        );
        assert.match(sql, /limit 10001/i, "Keep the bounded report query");
        if (view === "current") {
          assert.match(
            beforeLimit,
            /f\.company_id/,
            "Current portfolio must constrain the database query before its safety bound",
          );
          assert.match(
            beforeLimit,
            /sales_assignment/,
            "Use the effective direct/group portfolio, not a copied list",
          );
          assert.ok(bindings.includes("bob"));
        } else if (attribution === "responsible") {
          assert.match(
            beforeLimit,
            /f\.responsible_user_id\s*=\s*\?/,
            "Responsible attribution must constrain the database query before its safety bound",
          );
          assert.ok(bindings.includes("bob"));
        } else {
          assert.match(
            beforeLimit,
            /f\.representatives\s*@>\s*\?::jsonb/,
            "Associated attribution must constrain the database query before its safety bound",
          );
          assert.ok(bindings.includes(JSON.stringify([{ user_id: "bob" }])));
        }
        if (visibleUser) {
          assert.match(beforeLimit, /f\.company_id/);
          assert.ok(
            bindings.includes(visibleUser),
            "The visibility boundary remains independent from the selected historical commercial",
          );
        }
        assert.ok(
          !sql.includes("'bob'"),
          "User identifiers remain bound parameters",
        );
        return [
          {
            id: "fact_bob",
            state: "committed",
            name: "order.placed",
            company_id: "company_A",
            subject_type: "order",
            subject_id: "order_bob",
            dedupe_key: "order.placed:order_bob",
            occurred_at: "2026-12-01T10:00:00.000Z",
            currency_code: "eur",
            amount: "47",
            representatives: [{ user_id: "bob", name: "Bob Martin" }],
            responsible_user_id: "bob",
            payload: {},
          },
        ];
      }
      if (sql.includes("select x.company_id"))
        return [
          {
            company_id: "company_A",
            user_id: "bob",
            first_name: "Bob",
            last_name: "Martin",
            origin: "direct",
          },
        ];
      if (sql.includes("to_regclass")) return [{ present: false }];
      throw new Error(`Unexpected report query: ${sql}`);
    },
  };
  const service = new SalesRepresentativeService({
    baseRepository: { getFreshManager: () => manager },
  } as never);
  return { service, manager, calls };
}
for (const [view, attribution] of [
  ["current", "associated"],
  ["historical", "associated"],
  ["historical", "responsible"],
] as const) {
  test(`${view}/${attribution}: selected representative is filtered in SQL before the report bound`, async () => {
    const f = reportFixture(view, attribution);
    const result = await f.service.report(
      { view, attribution, user_id: "bob" },
      { manager: f.manager } as never,
    );
    assert.equal(
      result.rows.find((row) => row.user_id === "bob")?.orders_count,
      1,
    );
    assert.equal(result.totals[0].orders_total, "47");
    assert.equal(
      f.calls.filter((call) =>
        /select\s+f\.\*\s+from\s+sales_fact\s+f/i.test(call.sql),
      ).length,
      1,
    );
  });
}
test("historical selection remains intersected with the current visibility portfolio", async () => {
  const f = reportFixture("historical", "associated", "alice");
  const result = await f.service.report(
    { view: "historical", user_id: "bob", visible_user_id: "alice" },
    { manager: f.manager } as never,
  );
  assert.equal(result.rows[0].user_id, "bob");
});

test("the recorded-fact report bound returns invalid data with period guidance, not an idempotency conflict", async () => {
  const f = reportFixture("historical", "associated");
  f.manager.execute = async (sql: string) => {
    assert.match(sql, /select f\.\* from sales_fact f/);
    return Array(10001).fill({});
  };
  await assert.rejects(
    () =>
      f.service.report({ view: "historical" }, { manager: f.manager } as never),
    (error: any) => {
      assert.equal(error.type, MedusaError.Types.INVALID_DATA);
      assert.match(error.message, /Narrow the report period/);
      return true;
    },
  );
});
