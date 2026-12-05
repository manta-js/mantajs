import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const episode = path.join(root, "artifacts/consignment-demo");
export const app = path.join(root, "artifacts/consignment-consumer");
export const base = "http://127.0.0.1:9115";
const runtime = JSON.parse(
  await readFile(path.join(episode, ".private/runtime.json"), "utf8"),
);
assert.equal(runtime.project_root, root);
assert.equal(runtime.database_name, "medusa_b2b_consignment_import");
export const fixture = JSON.parse(
  await readFile(path.join(app, ".fixture.json"), "utf8"),
);
export const credentials = JSON.parse(
  await readFile(path.join(episode, ".private/credentials.json"), "utf8"),
);
process.env.DATABASE_URL = runtime.database_url;
process.env.CONSIGNMENT_ARTIFACT_ROOT = episode;
process.env.JWT_SECRET = runtime.jwt_secret;
process.env.COOKIE_SECRET = runtime.cookie_secret;
export async function database() {
  const url = new URL(runtime.database_url);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/medusa_b2b_consignment_import");
  const client = new pg.Client({ connectionString: url.toString() });
  try {
    await client.connect();
    const { rows } = await client.query(
      "SELECT current_database() db, current_setting('data_directory') dir",
    );
    assert.equal(rows[0].db, runtime.database_name);
    assert.equal(rows[0].dir, runtime.data_directory);
    return client;
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
}
export async function api() {
  const login = await fetch(base + "/auth/user/emailpass", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(credentials),
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  return async (
    route,
    { method = "GET", body, auth = true, headers = {} } = {},
  ) => {
    const response = await fetch(base + route, {
      method,
      headers: {
        "content-type": "application/json",
        ...headers,
        ...(auth ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const raw = await response.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      data = { raw };
    }
    return { status: response.status, data };
  };
}
export async function checkpoint(client) {
  const result = {};
  for (const table of [
    "inventory_level",
    "inventory_item",
    "product",
    "product_variant",
    "sales_channel_stock_location",
    "stock_location",
    "b2b_company",
    "consignment_company_stock_location",
  ]) {
    result[table] = (
      await client.query(
        `SELECT * FROM "${table}" WHERE deleted_at IS NULL ORDER BY id`,
      )
    ).rows;
  }
  return result;
}
