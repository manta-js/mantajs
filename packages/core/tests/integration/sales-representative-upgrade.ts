import "reflect-metadata";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { realpathSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@medusajs/framework/pg";
import { Migration20261202230000 } from "../../src/modules/b2b-core/migrations/Migration20261202230000";

// Standalone PostgreSQL proof. The Factory coordinator owns an ephemeral cluster
// with no TCP listener and these two disposable DB names. It performs pg_dump /
// pg_restore between seed and upgrade; no existing application DB is accepted.
async function main() {
  const [phase, reportFile] = process.argv.slice(2);
  assert.ok(["seed", "upgrade"].includes(phase) && reportFile);
  const database = process.env.PGDATABASE;
  assert.ok(
    ["medusa_core_102_upgrade", "medusa_core_102_restore"].includes(database!),
  );
  const socket = process.env.CORE_102_MIGRATION_PG_SOCKET!;
  assert.ok(
    path.isAbsolute(socket) &&
      realpathSync(socket).includes("/TACHES/CORE/TMP_PG/"),
  );
  const nativeRequire = createRequire(__filename);
  const client = new Client({
    host: socket,
    database,
    user: process.env.PGUSER,
    port: Number(process.env.PGPORT),
  });
  const report: any = {
    database,
    phase,
    checks: [],
    started_at: new Date().toISOString(),
  };
  async function statements(klass: any, direction: "up" | "down") {
    const sql: string[] = [];
    await klass.prototype[direction].call({
      addSql: (statement: string) => sql.push(statement),
    });
    for (const statement of sql) await client.query(statement);
  }
  async function tables() {
    return (
      await client.query(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      )
    ).rows.map((row: any) => row.tablename as string);
  }
  async function snapshot(names: string[]) {
    const result: Record<string, any> = {};
    for (const name of names) {
      assert.match(name, /^[a-z0-9_]+$/);
      result[name] = (
        await client.query(`select * from "${name}" order by id`)
      ).rows;
    }
    return result;
  }
  const association = "b2b_sales_representative";
  try {
    await client.connect();
    if (phase === "seed") {
      assert.deepEqual(
        await tables(),
        [],
        "A fresh empty disposable database is required",
      );
      // Execute the installed native identity migrations, rather than approximating
      // User/Customer schemas. This is a version-pinned test fixture, never runtime.
      for (const moduleName of ["user", "customer"]) {
        const entry = nativeRequire.resolve(`@medusajs/${moduleName}`);
        const folder = path.join(path.dirname(entry), "migrations");
        const pkg = JSON.parse(
          await readFile(
            path.join(path.dirname(entry), "../package.json"),
            "utf8",
          ),
        );
        assert.equal(pkg.version, "2.23.1");
        for (const file of (await readdir(folder))
          .filter((name) => /^Migration.*\.js$/.test(name))
          .sort()) {
          const exports = nativeRequire(path.join(folder, file));
          const klass = exports[file.replace(/\.js$/, "")];
          await statements(klass, "up");
        }
      }
      const folder = path.resolve(
        __dirname,
        "../../src/modules/b2b-core/migrations",
      );
      for (const file of (await readdir(folder))
        .filter(
          (name) =>
            /^Migration.*\.ts$/.test(name) &&
            name < "Migration20261202230000.ts",
        )
        .sort()) {
        const exports = await import(path.join(folder, file));
        await statements(exports[file.replace(/\.ts$/, "")], "up");
      }
      await client.query(
        `insert into "user" (id,email,first_name,metadata) values ('user_retained','merchant@example.test','Merchant','{"sentinel":"native-user"}')`,
      );
      await client.query(
        `insert into customer (id,email,first_name,has_account,metadata) values ('customer_retained','buyer@example.test','Buyer',true,'{"sentinel":"native-customer"}')`,
      );
      await client.query(
        `insert into b2b_company (id,name,slug,currency_code,metadata) values ('company_retained','Retained Company','retained-company','eur','{"business":"retained"}')`,
      );
      await client.query(
        `insert into b2b_buyer (id,company_id,customer_id,active) values ('buyer_retained','company_retained','customer_retained',true)`,
      );
      await client.query(
        `insert into b2b_company_address (id,company_id,kind,label,address_1,city,postal_code,country_code) values ('billing_retained','company_retained','billing','Billing','1 Synthetic Street','Paris','75001','fr')`,
      );
      await client.query(
        `insert into b2b_cart_context (id,company_id,customer_id,cart_id,origin) values ('cart_context_retained','company_retained','customer_retained','cart_retained','store')`,
      );
      await client.query(
        `insert into b2b_order_context (id,company_id,customer_id,order_id,origin,snapshot) values ('order_context_retained','company_retained','customer_retained','order_retained','store','{"historical_company":"Retained Company"}')`,
      );
      await client.query(
        `insert into b2b_sales_representative (id,company_id,user_id) values ('assignment_retained','company_retained','user_retained')`,
      );
      report.tables = await tables();
      report.snapshot = await snapshot(report.tables);
      report.checks.push(
        "Native User/Customer and complete historical Core migrations seeded with an informative association",
      );
    } else {
      const namesBefore = await tables();
      const before = await snapshot(namesBefore);
      report.snapshot_before = before;
      assert.equal(
        before[association].length,
        1,
        "A full restored/pre-upgrade association must exist",
      );
      assert.equal(before.user[0].id, "user_retained");
      assert.equal(before.customer[0].id, "customer_retained");
      const protectedTables = namesBefore.filter(
        (name) => name !== association,
      );
      // An external dependant must stop the non-cascading migration without loss.
      await client.query(
        `create table external_portfolio (id text primary key, assignment_id text references b2b_sales_representative(id))`,
      );
      await assert.rejects(
        statements(Migration20261202230000, "up"),
        (error: any) => error.code === "2BP01",
      );
      assert.equal(
        (await client.query(`select count(*) from b2b_sales_representative`))
          .rows[0].count,
        "1",
      );
      await client.query(`drop table external_portfolio`);
      report.checks.push(
        "Unknown external FK refuses retirement without cascading or deleting the association",
      );
      await statements(Migration20261202230000, "up");
      assert.deepEqual(await tables(), protectedTables);
      assert.deepEqual(
        await snapshot(protectedTables),
        Object.fromEntries(protectedTables.map((name) => [name, before[name]])),
      );
      report.checks.push(
        "Only association table removed; every other native/Core row and identity preserved exactly",
      );
      await statements(Migration20261202230000, "up");
      report.checks.push("Retirement replay is idempotent");
      await statements(Migration20261202230000, "down");
      assert.equal(
        (await client.query(`select count(*) from b2b_sales_representative`))
          .rows[0].count,
        "0",
      );
      assert.deepEqual(
        await snapshot(protectedTables),
        Object.fromEntries(protectedTables.map((name) => [name, before[name]])),
      );
      report.checks.push(
        "Rollback recreates empty association schema without inventing/restoring assignments or identities",
      );
      await statements(Migration20261202230000, "up");
      report.checks.push("Upgrade reapplies after rollback");
      report.preserved_tables = protectedTables;
    }
    report.status = "passed";
  } catch (error) {
    report.status = "failed";
    report.error = String((error as Error).stack);
    throw error;
  } finally {
    await client.end();
    report.finished_at = new Date().toISOString();
    await writeFile(reportFile, JSON.stringify(report, null, 2));
  }
}
void main();
