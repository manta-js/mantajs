import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { listGroupCompanies } from "../../src/api/admin/b2b/company-groups/handlers";
export default async function ({ container }: any) {
  const target = new URL(process.env.DATABASE_URL!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/medusa_core_volume");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
    svc = container.resolve("b2b_core");
  await db.raw(
    `insert into b2b_company_group(id,name) values ('vol_group','Volume group')`,
  );
  await db.raw(
    `insert into b2b_company(id,name,slug,deleted_at) select 'vg_company_'||lpad(i::text,5,'0'),'Company '||lpad(i::text,5,'0'),'vg-'||i,case when i=1002 then now() else null end from generate_series(1,1003)i`,
  );
  await db.raw(
    `insert into b2b_company_group_membership(id,company_id,company_group_id,deleted_at) select 'vg_member_'||lpad(i::text,5,'0'),'vg_company_'||lpad(i::text,5,'0'),'vol_group',case when i=1003 then now() else null end from generate_series(1,1003)i`,
  );
  const calls: any[] = [];
  const orig = svc.listCompanyGroupMemberships.bind(svc);
  svc.listCompanyGroupMemberships = async (...args: any[]) => {
    const rows = await orig(...args);
    calls.push({ filters: args[0], config: args[1], returned: rows.length });
    return rows;
  };
  const checks: any[] = [];
  for (const [offset, ids] of [
    [0, ["vg_company_00001"]],
    [1000, ["vg_company_01001"]],
    [1001, []],
  ] as any[]) {
    let output: any;
    const start = calls.length;
    await listGroupCompanies(
      {
        scope: container,
        params: { group_id: "vol_group" },
        query: { limit: 1, offset },
      } as any,
      { json: (v: any) => (output = v) } as any,
    );
    assert.equal(output.count, 1001);
    assert.equal(output.limit, 1);
    assert.equal(output.offset, offset);
    assert.deepEqual(
      output.companies.map((c: any) => c.id),
      ids,
    );
    checks.push({
      offset,
      ids: output.companies.map((c: any) => c.id),
      count: output.count,
      calls: calls.slice(start),
    });
  }
  writeFileSync(
    process.env.VOLUME_RECEIPT!,
    JSON.stringify(
      {
        candidate: process.env.SOURCE_SHA ?? "local-candidate",
        kind: "real listGroupCompanies handler with native services and fresh PostgreSQL; no HTTP middleware",
        fixture: { active: 1001, deleted_company: 1, deleted_membership: 1 },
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
        "Group page must not materialize full membership IDs",
      );
}
