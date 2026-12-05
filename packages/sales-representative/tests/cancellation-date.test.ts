import assert from "node:assert/strict";
import { test } from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import commercialReversal from "../src/subscribers/commercial-reversals";

function fixture(canceledAt: unknown) {
  const row: any = {
    id: "order",
    company_id: "company",
    currency_code: "eur",
    canceled_at: canceledAt,
    updated_at: "2026-12-03T19:00:00Z",
  };
  const queries: string[] = [];
  const captured: any[] = [];
  const representatives = [{ user_id: "former", name: "Former seller" }];
  const container: any = {
    resolve: (key: string) => {
      if (key === "sales_representative")
        return {
          listSalesFacts: async () => [
            {
              state: "committed",
              representatives,
              responsible_user_id: "former",
            },
          ],
          effectiveRepresentatives: async () =>
            assert.fail("A reversal must not read the live portfolio"),
          captureFact: async (input: any) => captured.push(input),
        };
      return {
        raw: async (sql: string) => {
          queries.push(sql);
          return { rows: [row] };
        },
      };
    },
  };
  const run = () =>
    commercialReversal({
      event: { name: "order.canceled", data: { id: "order" } },
      container,
    } as any);
  return { row, captured, queries, representatives, run };
}

test("delayed cancellation keeps its native business date despite later metadata updates and replay", async () => {
  const f = fixture("2026-12-01T23:59:58.123Z");
  await f.run();
  f.row.updated_at = "2026-12-04T19:00:00Z";
  await f.run();
  assert.ok(f.queries.every((sql) => sql.includes("o.canceled_at")));
  assert.ok(f.queries.every((sql) => !sql.includes("o.updated_at")));
  assert.equal(f.captured.length, 2);
  for (const fact of f.captured) {
    assert.equal(fact.occurred_at, "2026-12-01T23:59:58.123Z");
    assert.equal(fact.dedupe_key, "order.cancelled:order");
    assert.deepEqual(fact.representatives, f.representatives);
    assert.equal(fact.responsible_user_id, "former");
  }
});

for (const missing of [null, undefined, "", "invalid date"]) {
  test(`cancellation refuses an unavailable native business timestamp (${String(missing)})`, async () => {
    const f = fixture(missing);
    await assert.rejects(f.run, (error: any) => {
      assert.equal(error.type, MedusaError.Types.INVALID_DATA);
      assert.match(error.message, /cancellation.*timestamp/i);
      return true;
    });
    assert.deepEqual(f.captured, []);
  });
}

test("native PostgreSQL Date timestamps retain their exact cancellation instant", async () => {
  const f = fixture(new Date("2026-12-01T09:10:11.120Z"));
  await f.run();
  assert.equal(f.captured[0].occurred_at, "2026-12-01T09:10:11.120Z");
});
