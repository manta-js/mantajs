import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
process.loadEnvFile("apps/demo-backend/.env");
const u = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1"].includes(u.hostname) &&
    u.pathname === "/medusa_b2b_demo",
);
const db = new pg.Client({ connectionString: u.toString() });
await db.connect();
const id = randomBytes(8).toString("hex"),
  fn = "b2b_core_fail_" + id,
  slug = "billing-fault-" + id,
  label = "fault-" + id;
const base = process.env.BACKEND_URL || "http://127.0.0.1:9101";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
try {
  await db.query(
    `create function ${fn}() returns trigger language plpgsql as $$ begin raise exception 'Injected company billing persistence failure'; end $$`,
  );
  await db.query(
    `create trigger ${fn} before insert on b2b_company_address for each row when (new.label = '${label}') execute function ${fn}()`,
  );
  const login = await (
    await fetch(base + "/auth/user/emailpass", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "demo-admin@example.test",
        password: "DemoAdmin!2026",
      }),
    })
  ).json();
  const response = await fetch(base + "/admin/b2b/companies", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${login.token}`,
    },
    body: JSON.stringify({
      name: "Billing persistence failure proof",
      slug,
      currency_code: "eur",
      billing_address: {
        label,
        address_1: "12 Test Street",
        city: "Paris",
        postal_code: "75011",
        country_code: "fr",
      },
    }),
  });
  assert.equal(response.status, 500);
  assert.equal(
    (
      await db.query(
        "select count(*)::integer as count from b2b_company where slug=$1",
        [slug],
      )
    ).rows[0].count,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::integer as count from b2b_company_address where label=$1",
        [label],
      )
    ).rows[0].count,
    0,
  );
  console.log(
    "PASS real PostgreSQL fault after company insertion: billing persistence fails; Company and address roll back together; no orphan or fake compensation.",
  );
} finally {
  await db.query(`drop trigger if exists ${fn} on b2b_company_address`);
  await db.query(`drop function if exists ${fn}()`);
  await db.end();
}
