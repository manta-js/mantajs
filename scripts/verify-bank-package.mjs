import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const consumer = path.join(root, "artifacts/bank-only-consumer");
const packed = path.join(root, "artifacts/bank-only-packs");
const port = Number(process.env.BANK_CONSUMER_PORT || 9113);
assert.ok(Number.isInteger(port) && port > 1024 && port < 65536);
const source = path.join(root, "packages/bank-transfer");
const forbidden = [
  "@mantajs/core",
  "@b2b/company-payment-options",
  "@b2b/weight-shipping",
];
const provider = "pp_bank-transfer_bank";
await access(path.join(source, ".medusa/server/src"));
await mkdir(consumer, { recursive: true });
await mkdir(packed, { recursive: true });
process.loadEnvFile(path.join(root, "apps/demo-backend/.env"));
const database = new URL(process.env.DATABASE_URL);
assert.ok(
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
    database.pathname === "/medusa_b2b_demo",
  "Only the dedicated synthetic local database is permitted",
);
const fixture = JSON.parse(
  await readFile(path.join(root, "apps/demo-backend/.demo.json"), "utf8"),
);

async function command(args, cwd, executable = "npm", logName) {
  const child = spawn(executable, args, {
    cwd,
    env: { ...process.env, MEDUSA_DISABLE_TELEMETRY: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "",
    diagnostic = "";
  child.stdout.on("data", (value) => (output += value));
  child.stderr.on("data", (value) => (diagnostic += value));
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (logName)
    await writeFile(path.join(consumer, logName), output + diagnostic, {
      mode: 0o600,
    });
  assert.equal(
    code,
    0,
    `${path.basename(executable)} ${args[0]} failed${logName ? `; see artifacts/bank-only-consumer/${logName}` : `: ${diagnostic.slice(-1000)}`}`,
  );
  return output;
}
const packedResult = JSON.parse(
  await command(
    ["pack", "--json", "--ignore-scripts", "--pack-destination", packed],
    source,
  ),
);
assert.equal(packedResult.length, 1);
assert.ok(
  packedResult[0].files.some((file) =>
    file.path.endsWith("providers/bank-transfer/index.js"),
  ),
);
const produced = path.join(packed, packedResult[0].filename);
const hash = createHash("sha256")
  .update(await readFile(produced))
  .digest("hex")
  .slice(0, 16);
const tarball = path.join(packed, `bank-transfer-${hash}.tgz`);
await rename(produced, tarball);
await writeFile(
  path.join(consumer, "package.json"),
  JSON.stringify(
    {
      name: "medusa-bank-only-consumer",
      private: true,
      version: "0.0.0",
      dependencies: {
        "@b2b/bank-transfer": `file:${path.relative(consumer, tarball)}`,
        "@medusajs/cli": "2.22.1",
        "@medusajs/framework": "2.22.1",
        "@medusajs/medusa": "2.22.1",
      },
    },
    null,
    2,
  ) + "\n",
);
await command(
  [
    "install",
    "--workspaces=false",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
  ],
  consumer,
  "npm",
  "install.log",
);
const requireConsumer = createRequire(path.join(consumer, "package.json"));
const installed = await realpath(
  requireConsumer.resolve("@b2b/bank-transfer/package.json"),
);
assert.ok(
  installed.startsWith(path.join(consumer, "node_modules") + path.sep),
  "The provider must load from the installed tarball",
);
const manifest = JSON.parse(await readFile(installed, "utf8"));
for (const name of forbidden) {
  assert.ok(
    !manifest.dependencies?.[name] && !manifest.peerDependencies?.[name],
    `${name} must not be a Bank Transfer dependency`,
  );
  await assert.rejects(
    access(path.join(consumer, "node_modules", name)),
    `${name} must not be installed in the consumer`,
  );
}
assert.ok(
  requireConsumer
    .resolve("@b2b/bank-transfer/providers/bank-transfer")
    .startsWith(path.join(consumer, "node_modules")),
);
await cp(
  path.join(root, "apps/demo-backend/.medusa/server/src/providers/demo-tax"),
  path.join(consumer, "providers/demo-tax"),
  { recursive: true },
);
await cp(
  path.join(root, "apps/demo-backend/.demo.json"),
  path.join(consumer, ".demo.json"),
);
await writeFile(
  path.join(consumer, "medusa-config.js"),
  `
const path = require('node:path');
const { defineConfig } = require('@medusajs/framework/utils');
module.exports = defineConfig({
  admin: { disable: true },
  projectConfig: { databaseUrl: process.env.DATABASE_URL, http: {
    jwtSecret: process.env.JWT_SECRET, cookieSecret: process.env.COOKIE_SECRET,
    storeCors: '', adminCors: '', authCors: ''
  }},
  plugins: [{ resolve: '@b2b/bank-transfer', options: {} }],
  modules: [
    {resolve: '@medusajs/medusa/payment', options: {providers: [{
      resolve: '@b2b/bank-transfer/providers/bank-transfer', id: 'bank',
      options: {instructions: 'Synthetic bank account only. Do not transfer real money.', context_secret: process.env.JWT_SECRET}
    }]}},
    {resolve: '@medusajs/medusa/tax', options: {providers: [{resolve:path.join(__dirname,'providers/demo-tax'),options:{fixturePath:path.join(__dirname,'.demo.json')}}]}},
    {resolve: '@medusajs/medusa/fulfillment', options: {providers: [{resolve:'@medusajs/medusa/fulfillment-manual', id:'manual'}]}}
  ]
});\n`,
);
await command(
  [path.join(consumer, "node_modules/@medusajs/cli/cli.js"), "db:migrate"],
  consumer,
  process.execPath,
  "migration.log",
);
await new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once("error", reject);
  server.listen(port, "127.0.0.1", () => server.close(resolve));
});
const log = await open(path.join(consumer, "runtime.log"), "w", 0o600);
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
let exited = false;
child.on("exit", () => (exited = true));
const base = `http://127.0.0.1:${port}`;
let checks = 0,
  admin,
  originalSettings,
  originalRegionProviders,
  regionChanged = false;
async function request(
  route,
  { method = "GET", body, token, status = 200, binary = false } = {},
) {
  const response = await fetch(base + route, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": fixture.publishable_key,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const value =
    binary && response.ok
      ? Buffer.from(await response.arrayBuffer())
      : response.status === 204
        ? null
        : await response.json().catch(() => null);
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${route}: ${response.status} ${JSON.stringify(value).slice(0, 500)}`,
  );
  if (response.ok && /\/(?:admin|store)\/bank-/.test(route))
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  checks++;
  return value;
}
const post = (route, body, options) =>
  request(route, { method: "POST", body, ...options });
const denied = (route, options) =>
  request(route, { status: [401, 403, 404], ...options });
const invalid = (route, options) =>
  request(route, { status: [400, 403, 409, 422], ...options });
const totals = (view) => view.bank_transfer.totals;
async function stop() {
  child.kill("SIGTERM");
  if (!exited)
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => {
        if (!exited) child.kill("SIGKILL");
        resolve();
      }, 5000).unref();
    });
  await log.close();
}
try {
  let ready = false;
  for (let i = 0; i < 90 && !exited; i++) {
    try {
      if ((await fetch(base + "/health")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.ok(
    ready,
    "Bank-only consumer did not start; see its private runtime log",
  );
  admin = (
    await post("/auth/user/emailpass", {
      email: "demo-admin@example.test",
      password: "DemoAdmin!2026",
    })
  ).token;
  for (const route of [
    "/store/b2b/me/companies",
    "/admin/b2b/companies",
    "/admin/b2b/payment-catalog",
  ])
    await request(route, { token: admin, status: 404 });
  originalSettings = (
    await request("/admin/bank-transfer-settings", { token: admin })
  ).bank_transfer_settings;
  const settings = {
    enabled: true,
    proof_required: true,
    instructions:
      "Compte fictif BANK-ONLY. Ne jamais effectuer de virement réel. Référence : numéro de commande.",
  };
  await post("/admin/bank-transfer-settings", settings, { token: admin });
  const region = (
    await request(
      `/admin/regions/${fixture.region_id}?fields=id,*payment_providers`,
      { token: admin },
    )
  ).region;
  originalRegionProviders = region.payment_providers.map((p) => p.id);
  if (!originalRegionProviders.includes(provider)) {
    await post(
      `/admin/regions/${fixture.region_id}`,
      { payment_providers: [...originalRegionProviders, provider] },
      { token: admin },
    );
    regionChanged = true;
  }
  async function freshCustomer(label) {
    const email = `bank-only-${label}-${randomUUID()}@example.test`,
      password = "BankOnly!2026";
    const registered = await post("/auth/customer/emailpass/register", {
      email,
      password,
    });
    const customer = (
      await post(
        "/store/customers",
        { email, first_name: "Bank", last_name: label },
        { token: registered.token },
      )
    ).customer;
    const token = (await post("/auth/customer/emailpass", { email, password }))
      .token;
    return { email, customer, token };
  }
  const buyer = await freshCustomer("buyer"),
    outsider = await freshCustomer("outsider");
  await denied("/admin/bank-transfer-settings", { token: buyer.token });
  const visibleSettings = (
    await request("/store/bank-transfer-settings", { token: buyer.token })
  ).bank_transfer_settings;
  assert.equal(visibleSettings.instructions, settings.instructions);
  const address = {
    first_name: "Bank",
    last_name: "Only",
    address_1: "1 rue de démonstration",
    city: "Paris",
    postal_code: "75001",
    country_code: "fr",
  };
  const cart = (
    await post(
      "/store/carts",
      {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        email: buyer.email,
        shipping_address: address,
        billing_address: address,
      },
      { token: buyer.token },
    )
  ).cart;
  assert.equal(cart.customer_id, buyer.customer.id);
  const withItem = (
    await post(
      `/store/carts/${cart.id}/line-items`,
      { variant_id: fixture.variant_id, quantity: 1 },
      { token: buyer.token },
    )
  ).cart;
  assert.equal(
    Number(withItem.items[0].unit_price),
    100,
    "Standalone checkout uses native personal pricing, without company context",
  );
  await post(
    `/store/carts/${cart.id}/shipping-methods`,
    { option_id: fixture.shipping_option_id },
    { token: buyer.token },
  );
  const cartRoute = `/store/bank-transfers/carts/${cart.id}`;
  const cartView = await request(cartRoute, { token: buyer.token });
  assert.equal(cartView.proofs.length, 0);
  const session = await post(
    `${cartRoute}/payment-session`,
    { provider_id: provider },
    { token: buyer.token },
  );
  assert.ok(
    session.session?.id || session.payment_session?.id,
    "Native payment session is returned",
  );
  await invalid(`/store/carts/${cart.id}/complete`, {
    method: "POST",
    body: {},
    token: buyer.token,
  });
  const pendingCart = (
    await request(`/store/carts/${cart.id}`, { token: buyer.token })
  ).cart;
  assert.ok(
    !pendingCart.completed_at,
    "Required proof failure must not complete the cart",
  );
  const pdf = Buffer.from(
    "%PDF-1.4\n% Synthetic bank-only transfer proof\n%%EOF\n",
  );
  const proof = (
    await post(
      `${cartRoute}/proof`,
      {
        filename: "bank-only-proof.pdf",
        content_base64: pdf.toString("base64"),
      },
      { token: buyer.token, status: 201 },
    )
  ).proof;
  assert.ok(proof.id);
  assert.ok(!JSON.stringify(proof).includes("content_base64"));
  const download = `${cartRoute}/proof/${proof.id}/download`;
  assert.deepEqual(
    await request(download, { token: buyer.token, binary: true }),
    pdf,
  );
  await denied(download, { token: outsider.token });
  await denied(download);
  await denied(`${cartRoute}/proof`, {
    method: "POST",
    token: outsider.token,
    body: { filename: "wrong.pdf", content_base64: pdf.toString("base64") },
  });
  const completion = await post(
    `/store/carts/${cart.id}/complete`,
    {},
    { token: buyer.token },
  );
  assert.equal(completion.type, "order");
  const order = completion.order;
  assert.ok(order.id && order.status !== "draft");
  assert.equal(
    (
      await request(
        `/admin/orders/${order.id}?fields=id,customer_id,is_draft_order`,
        { token: admin },
      )
    ).order.customer_id,
    buyer.customer.id,
  );
  const repeated = await post(
    `/store/carts/${cart.id}/complete`,
    {},
    { token: buyer.token },
  );
  assert.equal(
    repeated.order.id,
    order.id,
    "Retry does not create another order",
  );
  const orderRoute = `/store/bank-transfers/orders/${order.id}`;
  let view = await request(orderRoute, { token: buyer.token });
  assert.equal(Number(totals(view).paid), 0);
  const transferReference = session.session.data.reference;
  assert.equal(
    view.bank_transfer.reference,
    transferReference,
    "Checkout preserves the reference presented before proof upload",
  );
  assert.equal(Number(totals(view).remaining), Number(totals(view).total));
  assert.equal(
    view.proofs[0].id,
    proof.id,
    "The private cart proof follows the completed order",
  );
  const adminRoute = `/admin/bank-transfers/orders/${order.id}`;
  await post(`${adminRoute}/review`, { action: "approve" }, { token: admin });
  view = await request(orderRoute, { token: buyer.token });
  assert.equal(
    Number(totals(view).paid),
    0,
    "Review is not a receipt of money",
  );
  const total = Number(totals(view).total);
  assert.equal(
    order.currency_code,
    "eur",
    "This synthetic money fixture is explicitly EUR",
  );
  const partial = Math.floor(Math.round(total * 100) / 2) / 100;
  const receipt = {
    amount: partial,
    reference: "BANK-ONLY-PARTIAL",
    idempotency_key: `bank-only:${order.id}:partial`,
  };
  const firstReceipt = await post(`${adminRoute}/receipts`, receipt, {
    token: admin,
  });
  const duplicateReceipt = await post(`${adminRoute}/receipts`, receipt, {
    token: admin,
  });
  assert.equal(firstReceipt.receipt.id, duplicateReceipt.receipt.id);
  view = await request(orderRoute, { token: buyer.token });
  assert.equal(Number(totals(view).paid), partial);
  assert.ok(Number(totals(view).remaining) > 0);
  assert.equal(
    (
      await request(`/admin/orders/${order.id}?fields=id,payment_status`, {
        token: admin,
      })
    ).order.payment_status,
    "partially_captured",
  );
  await post(
    `${adminRoute}/receipts`,
    {
      amount: Number((total - partial).toFixed(2)),
      reference: "BANK-ONLY-BALANCE",
      idempotency_key: `bank-only:${order.id}:balance`,
    },
    { token: admin },
  );
  view = await request(orderRoute, { token: buyer.token });
  assert.equal(Number(totals(view).paid), total);
  assert.equal(Number(totals(view).remaining), 0);
  assert.equal(
    view.bank_transfer.reference,
    transferReference,
    "Reference survives retirement of the unpaid checkout session",
  );
  await denied(orderRoute, { token: outsider.token });
  await denied(`${adminRoute}/receipts`, {
    method: "POST",
    body: receipt,
    token: buyer.token,
  });
  const native = (
    await request(
      `/admin/orders/${order.id}?fields=id,payment_status,*payment_collections,*payment_collections.payments,*payment_collections.payments.captures,*payment_collections.payments.refunds`,
      { token: admin },
    )
  ).order;
  assert.equal(
    native.payment_status,
    "captured",
    "The native order reflects full bank settlement",
  );
  const captures = native.payment_collections
    .flatMap((c) => c.payments || [])
    .flatMap((p) => p.captures || []);
  assert.equal(
    Number(captures.reduce((n, c) => n + Number(c.amount), 0).toFixed(2)),
    total,
    "Native captures agree with manually attested received funds",
  );
  const marked = (
    await post(
      "/store/carts",
      {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
        email: buyer.email,
        metadata: {
          b2b_context: { company_id: "synthetic-forbidden-context" },
        },
      },
      { token: buyer.token },
    )
  ).cart;
  await invalid(`/store/bank-transfers/carts/${marked.id}`, {
    token: buyer.token,
  });
  const record = {
    composition: ["@b2b/bank-transfer"],
    medusa: "2.22.1",
    checks,
    installed_package: installed,
    tarball,
    customer_id: buyer.customer.id,
    order_id: order.id,
    shared_synthetic_database: true,
    b2b_plugins_installed: false,
    native_pending_checkout_and_receipts: true,
  };
  await writeFile(
    path.join(root, "artifacts/bank-only-package-verification.json"),
    JSON.stringify(record, null, 2) + "\n",
  );
  console.log(
    `PASS Bank Transfer standalone packed consumer: ${checks} HTTP checks, native personal checkout, private proof, pending order and partial/full native receipts; no B2B plugins installed.`,
  );
} finally {
  if (!exited && admin) {
    try {
      if (originalSettings)
        await post("/admin/bank-transfer-settings", originalSettings, {
          token: admin,
        });
      if (regionChanged)
        await post(
          `/admin/regions/${fixture.region_id}`,
          { payment_providers: originalRegionProviders },
          { token: admin },
        );
    } finally {
      await stop();
    }
  } else await stop();
}
