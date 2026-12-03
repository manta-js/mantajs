import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { listCompanyDrafts } from "../../src/lib/drafts";
export default async function ({ container }: any) {
  const target = new URL(process.env.DATABASE_URL!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/medusa_core_volume");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
    svc = container.resolve("b2b_core");
  await db.raw(
    `insert into b2b_company(id,name,slug) values ('vol_a','A','vol-a'),('vol_b','B','vol-b')`,
  );
  await db.raw(
    `insert into "order"(id,status,currency_code,is_draft_order) select 'vol_order_'||lpad(i::text,5,'0'),'pending','eur',false from generate_series(1,1001)i`,
  );
  await db.raw(
    `insert into b2b_order_context(id,company_id,order_id,snapshot) select 'vol_ctx_'||lpad(i::text,5,'0'),'vol_a','vol_order_'||lpad(i::text,5,'0'),'{}' from generate_series(1,1001)i`,
  );
  await db.raw(
    `insert into "order"(id,status,currency_code,is_draft_order) values ('vol_draft_a1','draft','eur',true),('vol_draft_a2','draft','eur',true),('vol_draft_b','draft','eur',true),('vol_draft_personal','draft','eur',true)`,
  );
  await db.raw(
    `insert into b2b_order_context(id,company_id,order_id,snapshot) values ('vol_ctx_da1','vol_a','vol_draft_a1','{}'),('vol_ctx_da2','vol_a','vol_draft_a2','{}'),('vol_ctx_db','vol_b','vol_draft_b','{}')`,
  );
  const calls: any[] = [];
  const orig = svc.listOrderContexts.bind(svc);
  svc.listOrderContexts = async (...args: any[]) => {
    const rows = await orig(...args);
    calls.push({ filters: args[0], config: args[1], returned: rows.length });
    return rows;
  };
  const checks: any[] = [];
  for (const [filters, skip, expected, count] of [
    [{ company_id: "vol_a" }, 0, ["vol_draft_a1"], 2],
    [{ company_id: "vol_a" }, 1, ["vol_draft_a2"], 2],
    [{ company_id: "vol_a" }, 9, [], 2],
    [{ company_id: "vol_a", id: ["vol_draft_b"] }, 0, [], 0],
    [{}, 0, ["vol_draft_a1"], 3],
  ] as any[]) {
    const start = calls.length;
    let output: any;
    await listCompanyDrafts(
      {
        scope: container,
        filterableFields: filters,
        queryConfig: {
          fields: ["id", "status"],
          pagination: { skip, take: 1, order: { id: "ASC" } },
        },
      } as any,
      { json: (v: any) => (output = v) } as any,
    );
    assert.deepEqual(
      output.draft_orders.map((r: any) => r.id),
      expected,
    );
    assert.equal(output.count, count);
    checks.push({ filters, skip, output, calls: calls.slice(start) });
  }
  writeFileSync(
    process.env.VOLUME_RECEIPT!,
    JSON.stringify(
      {
        candidate: process.env.SOURCE_SHA ?? "local-candidate",
        kind: "real handler with native workflow and fresh PostgreSQL; HTTP middleware not executed",
        checks,
      },
      null,
      2,
    ),
  );
  if (process.env.VOLUME_CHARACTERIZE_ONLY !== "true")
    for (const check of checks)
      assert.ok(
        check.calls.reduce((n: number, c: any) => n + c.returned, 0) <= 50,
        "Draft page must not materialize full attributed order history",
      );
}
