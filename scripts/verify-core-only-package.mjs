import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { open, writeFile, readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
process.env.B2B_PACKED_CONSUMER_DIR ||= path.resolve("artifacts/consumer-v2");
const { root, consumer, prepareConsumer } = await import(
  "./prepare-package-consumer.mjs"
);
await prepareConsumer();
process.loadEnvFile(path.join(root, "apps/core-demo/.env"));
const database = new URL(process.env.DATABASE_URL);
assert.ok(
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
    database.pathname === "/medusa_b2b_core_demo",
);
await writeFile(
  path.join(consumer, "medusa-config.js"),
  `const {defineConfig}=require('@medusajs/framework/utils');module.exports=defineConfig({admin:{disable:true},projectConfig:{databaseUrl:process.env.DATABASE_URL,http:{storeCors:'',authCors:'',adminCors:'',jwtSecret:process.env.JWT_SECRET,cookieSecret:process.env.COOKIE_SECRET}},plugins:[{resolve:'@mantajs/core',options:{}}]});`,
);
const port = await new Promise((r) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => r(p));
  });
});
const log = await open("artifacts/b2b-guide/core-only-packed-runtime.log", "w");
const child = spawn(
  process.execPath,
  [
    path.join(consumer, "node_modules/@medusajs/cli/cli.js"),
    "start",
    "--port",
    String(port),
    "--host",
    "127.0.0.1",
  ],
  {
    cwd: consumer,
    env: {
      ...process.env,
      NODE_ENV: "production",
      MEDUSA_DISABLE_TELEMETRY: "true",
    },
    stdio: ["ignore", log.fd, log.fd],
  },
);
const base = `http://127.0.0.1:${port}`,
  trace = [];
let admin, key, alice, error;
async function api(p, { method = "GET", body, auth = admin, status } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      ...(key ? { "x-publishable-api-key": key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json().catch(() => null);
  trace.push({ method, path: p, status: r.status });
  assert.ok(
    status ? r.status === status : r.ok,
    `${method} ${p}: ${r.status} ${JSON.stringify(d)}`,
  );
  return d;
}
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    try {
      if ((await fetch(base + "/health")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(ready, "Packed Core-only backend must boot");
  const f = await fetch("http://127.0.0.1:9102/demo/config").then((r) =>
    r.json(),
  );
  assert.equal(f.core_demo, true);
  key = f.publishable_key;
  admin = (
    await api("/auth/user/emailpass", {
      method: "POST",
      body: { email: "demo-admin@example.test", password: "DemoAdmin!2026" },
      auth: null,
    })
  ).token;
  alice = (
    await api("/auth/customer/emailpass", {
      method: "POST",
      body: f.alice,
      auth: null,
    })
  ).token;
  const plugins = await api("/admin/plugins");
  assert.ok(JSON.stringify(plugins).includes("@mantajs/core"));
  for (const name of [
    "@b2b/company-payment-options",
      "@b2b/weight-shipping",
    "@b2b/bank-transfer",
  ])
    assert.ok(!JSON.stringify(plugins).includes(name));
  const prefix = `/store/b2b/companies/${f.company_ids.A}`;
  const products = (
    await api(
      `${prefix}/products?region_id=${f.region_id}&sales_channel_id=${f.sales_channel_id}`,
      { auth: alice },
    )
  ).products;
  const variant = products
    .flatMap((p) => p.variants)
    .find((v) => v.id === f.variant_id);
  assert.equal(Number(variant.calculated_price.calculated_amount), 80);
  let cart = (
    await api(prefix + "/carts", {
      method: "POST",
      auth: alice,
      body: {
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        email: f.alice.email,
        shipping_address: { phone: "+33123456789" },
      },
    })
  ).cart;
  cart = (
    await api(`${prefix}/carts/${cart.id}/line-items`, {
      method: "POST",
      auth: alice,
      body: { variant_id: f.variant_id, quantity: 1 },
    })
  ).cart;
  assert.equal(Number(cart.items[0].unit_price), 80);
  await api("/store/carts/" + cart.id, { auth: alice, status: 403 });
  cart = (
    await api(`${prefix}/carts/${cart.id}/shipping-methods`, {
      method: "POST",
      auth: alice,
      body: { option_id: f.shipping_option_id },
    })
  ).cart;
  await api(`${prefix}/carts/${cart.id}/payment-sessions`, {
    method: "POST",
    auth: alice,
    body: { provider_id: "pp_system_default" },
  });
  const order = (
    await api(`${prefix}/carts/${cart.id}/complete`, {
      method: "POST",
      auth: alice,
      body: {},
    })
  ).order;
  assert.ok(order.id);
  const viewed = (await api(`${prefix}/orders/${order.id}`, { auth: alice }))
    .order;
  assert.equal(viewed.b2b_context.company_id, f.company_ids.A);
  assert.equal(Number(viewed.items[0].unit_price), 80);
  await api("/store/orders/" + order.id, { auth: alice, status: 403 });
  const personal = (
    await api(
      `/store/products/${f.product_id}?region_id=${f.region_id}&sales_channel_id=${f.sales_channel_id}`,
      { auth: alice },
    )
  ).product;
  assert.equal(
    Number(
      personal.variants.find((v) => v.id === f.variant_id).calculated_price
        .calculated_amount,
    ),
    100,
  );
  await api("/admin/orders/" + order.id + "/cancel", {
    method: "POST",
    body: { no_notification: true },
  });
  const manifest = JSON.parse(
    await readFile(
      path.join(consumer, "node_modules/@mantajs/core/package.json"),
      "utf8",
    ),
  );
  assert.equal(manifest.version, "0.2.0");
} catch (e) {
  error = { message: e.message, stack: e.stack };
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
  await new Promise((r) => {
    child.once("exit", r);
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
      r();
    }, 5000).unref();
  });
  await log.close();
  await writeFile(
    "artifacts/b2b-guide/core-only-packed-receipt.json",
    JSON.stringify(
      {
        result: error ? "failed" : "passed",
        checks: trace.length,
        plugins: ["@mantajs/core"],
        trace,
        ...(error ? { error } : {}),
      },
      null,
      2,
    ),
  );
}
console.log(`${trace.length} HTTP; independent Core-only tarball consumer`);
