import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const episode = path.join(root, "artifacts/consignment-demo");
const app = path.join(root, "artifacts/consignment-consumer");
const runtime = JSON.parse(
  await readFile(path.join(episode, ".private/runtime.json"), "utf8"),
);
assert.equal(runtime.project_root, root);
const url = new URL(runtime.database_url);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, "55591");
url.pathname = "/postgres";
const admin = new pg.Client({ connectionString: url.toString() });
await admin.connect();
const name = "consignment_migration_" + randomUUID().replaceAll("-", "");
let created = false;
let db;
try {
  assert.equal(
    (await admin.query("SHOW data_directory")).rows[0].data_directory,
    runtime.data_directory,
  );
  await admin.query(`CREATE DATABASE "${name}"`);
  created = true;
  url.pathname = "/" + name;
  const child = spawn(
    process.execPath,
    [path.join(app, "node_modules/@medusajs/cli/cli.js"), "db:migrate"],
    {
      cwd: app,
      env: {
        ...process.env,
        DATABASE_URL: url.toString(),
        JWT_SECRET: runtime.jwt_secret,
        COOKIE_SECRET: runtime.cookie_secret,
        MEDUSA_DISABLE_TELEMETRY: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  await writeFile(path.join(episode, "fresh-migrations.log"), output);
  assert.equal(
    code,
    0,
    "Fresh six-plugin migration failed; see fresh-migrations.log",
  );
  db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  for (const table of [
    "bank_transfer_setting",
    "consignment_request",
    "consignment_logistics_operation",
    "consignment_stock_effect",
    "consignment_return",
    "consignment_stock_count",
    "consignment_company_stock_location",
  ]) {
    assert.ok(
      (await db.query("SELECT to_regclass($1) name", [table])).rows[0].name,
      table,
    );
  }
  const require = createRequire(import.meta.url);
  const { Migration20261028180001Consignment: Bridge } = require(
    path.join(
      app,
      "node_modules/@b2b/consignment/.medusa/server/src/modules/consignment/migrations/Migration20261028180001Consignment.js",
    ),
  );
  const migration = new Bridge(undefined, undefined);
  const up = [];
  migration.addSql = (sql) => up.push(sql);
  await migration.up();
  await db.query(
    "INSERT INTO consignment_logistics_operation (id, operation_key, request_id, actor_id, plan) VALUES ('preserve', 'preserve-key', 'preserve-request', 'synthetic', '{}')",
  );
  for (const sql of up) await db.query(sql);
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int n FROM consignment_logistics_operation WHERE id='preserve'",
      )
    ).rows[0].n,
    1,
  );
  const down = [];
  migration.addSql = (sql) => down.push(sql);
  await migration.down();
  assert.deepEqual(down, []);
  await writeFile(
    path.join(episode, "fresh-migrations-verification.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        fresh_native_six_plugin_migration: true,
        bridge_reapply_preserves_existing_data: true,
        bridge_down_non_destructive: true,
        temporary_database: name,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS fresh native six-plugin installation; existing logistics data preserved by bridge replay; bridge rollback leaves data intact",
  );
} finally {
  await db?.end();
  if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.end();
}
