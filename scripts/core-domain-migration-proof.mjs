import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import pg from "pg";
process.loadEnvFile("apps/demo-backend/.env");
const url = new URL(process.env.DATABASE_URL);
assert.ok(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/medusa_b2b_demo",
  "Only the synthetic local demo is permitted",
);
const db = new pg.Client({ connectionString: url.toString() });
await db.connect();
try {
  const snapshot = {};
  for (const [name, sql] of Object.entries({
    orders: 'select id,customer_id,currency_code from "order" order by id',
    contexts:
      "select id,order_id,company_id,customer_id,snapshot from b2b_order_context order by id",
    addresses:
      "select id,company_id,kind,address_1,city,postal_code,country_code from b2b_company_address order by id",
    summaries: "select id,order_id,totals from order_summary order by id",
  })) {
    const { rows } = await db.query(sql);
    snapshot[name] = {
      count: rows.length,
      sha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    };
  }
  await mkdir("artifacts/b2b-core-v2", { recursive: true });
  const file = "artifacts/b2b-core-v2/migration-before.json";
  if (process.argv[2] === "before")
    await writeFile(file, JSON.stringify(snapshot, null, 2));
  else {
    assert.deepEqual(snapshot, JSON.parse(await readFile(file, "utf8")));
    await writeFile(
      "artifacts/b2b-core-v2/migration-after.json",
      JSON.stringify(snapshot, null, 2),
    );
  }
  console.log(
    process.argv[2] === "before"
      ? "Synthetic data fingerprint recorded"
      : "PASS: native Order IDs/totals and company snapshots/addresses retained",
  );
} finally {
  await db.end();
}
