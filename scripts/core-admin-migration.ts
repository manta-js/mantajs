import assert from "node:assert/strict";
import pg from "pg";
import { randomBytes } from "node:crypto";
import { Migration20261027224428 as Initial } from "../packages/core/src/modules/b2b-core/migrations/Migration20261027224428";
import { Migration20261030122036 as Current } from "../packages/core/src/modules/b2b-core/migrations/Migration20261030122036";
async function main() {
  process.loadEnvFile("apps/demo-backend/.env");
  const u = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(u.hostname) &&
      u.pathname === "/medusa_b2b_demo",
  );
  const db = new pg.Client({ connectionString: u.toString() });
  await db.connect();
  const schema = "core_billing_proof_" + randomBytes(8).toString("hex");
  const apply = async (C: any) => {
    const m = new C();
    await m.up();
    for (const sql of m.getQueries()) await db.query(sql);
  };
  try {
    await db.query("begin");
    await db.query(`create schema "${schema}"`);
    await db.query(`set local search_path to "${schema}"`);
    await apply(Initial);
    const insert = async (id: string, kind = "billing") =>
      db.query(
        "insert into b2b_company_address(id,company_id,kind,label,address_1,city,postal_code,country_code) values($1,'company-proof',$2,'Proof','12 Test Street','Paris','75011','fr')",
        [id, kind],
      );
    await insert("billing-1");
    await insert("billing-2");
    await db.query("savepoint before_migrate");
    await assert.rejects(apply(Current), /multiple billing addresses/);
    await db.query("rollback to savepoint before_migrate");
    assert.equal(
      (
        await db.query(
          "select count(*)::integer as count from b2b_company_address",
        )
      ).rows[0].count,
      2,
    );
    await db.query(
      "update b2b_company_address set deleted_at=now() where id='billing-2'",
    );
    await apply(Current);
    assert.equal(
      (
        await db.query(
          "select count(*)::integer as count from b2b_company_address",
        )
      ).rows[0].count,
      2,
    );
    await db.query("savepoint before_duplicate");
    await assert.rejects(insert("billing-3"), /IDX_b2b_company_single_billing/);
    await db.query("rollback to savepoint before_duplicate");
    await insert("shipping-1", "shipping");
    await insert("shipping-2", "shipping");
    assert.equal(
      (
        await db.query(
          "select count(*)::integer as count from b2b_company_address where kind='shipping'",
        )
      ).rows[0].count,
      2,
    );
    console.log(
      "PASS native PostgreSQL migration: historical duplicates refuse without deletion; explicit reconciliation permits migration; direct duplicate billing write refused; multiple shipping addresses allowed. Isolated schema rolled back.",
    );
  } finally {
    await db.query("rollback");
    await db.end();
  }
}
main().catch((e) => {
  console.error(
    String(e.message).replace(/postgres(?:ql)?:\/\/\S+/g, "[DB URL REDACTED]"),
  );
  process.exitCode = 1;
});
