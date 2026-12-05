import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { open, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import net from "node:net";
import {
  root,
  consumer,
  packages,
  prepareConsumer,
} from "./prepare-package-consumer.mjs";

await prepareConsumer();
const requireConsumer = createRequire(path.join(consumer, "package.json"));
const installed = {};
for (const [name] of packages) {
  const location = await realpath(
    requireConsumer.resolve(`${name}/package.json`),
  );
  assert.ok(
    location.startsWith(path.join(consumer, "node_modules") + path.sep),
    `${name} must resolve from a tarball installation, not workspace source`,
  );
  installed[name] = location;
}
assert.deepEqual(
  await readFile(
    requireConsumer.resolve(
      "@b2b/weight-shipping/compat/@medusajs+core-flows+2.22.5.patch",
    ),
  ),
  await readFile(path.join(root, "patches/@medusajs+core-flows+2.22.5.patch")),
  "A standalone installer receives the exact verified native compatibility patch",
);
assert.ok(
  requireConsumer
    .resolve("@b2b/weight-shipping/providers/weight-shipping")
    .startsWith(path.join(consumer, "node_modules")),
);
assert.ok(
  requireConsumer
    .resolve("@b2b/company-payment-options/lib/order-schedule")
    .startsWith(path.join(consumer, "node_modules")),
);
assert.ok(
  requireConsumer
    .resolve("@b2b/bank-transfer/providers/bank-transfer")
    .startsWith(path.join(consumer, "node_modules")),
);

process.loadEnvFile(path.join(root, "apps/demo-backend/.env"));
const database = new URL(process.env.DATABASE_URL);
assert.ok(
  ["127.0.0.1", "localhost"].includes(database.hostname) &&
    database.pathname === "/medusa_b2b_demo",
);
async function bootConsumer(pluginNames, logName) {
  await writeFile(
    path.join(consumer, "medusa-config.js"),
    `
const path = require('node:path');
const {defineConfig} = require('@medusajs/framework/utils');
module.exports = defineConfig({
  admin: {disable: true},
  projectConfig: {databaseUrl: process.env.DATABASE_URL, http: {
    jwtSecret: process.env.JWT_SECRET, cookieSecret: process.env.COOKIE_SECRET,
    storeCors: '', adminCors: '', authCors: ''
  }},
  plugins: ${JSON.stringify(pluginNames.map((resolve) => ({ resolve, options: {} })))},
  modules: [
    {resolve: '@medusajs/medusa/payment', options: {providers: [
      {resolve: path.join(__dirname, 'providers/demo-payment'), id: 'demo', options: {}}
      ${pluginNames.includes("@b2b/bank-transfer") ? ",{resolve: '@b2b/bank-transfer/providers/bank-transfer', id: 'bank', options: {context_secret:process.env.JWT_SECRET,instructions: 'Synthetic test transfer instructions; no real bank account.'}}" : ""}
    ]}},
    {resolve: '@medusajs/medusa/tax', options: {providers: [{resolve: path.join(__dirname, 'providers/demo-tax'), options: {fixturePath: path.join(__dirname, '.demo.json')}}]}},
    ${
      pluginNames.includes("@b2b/weight-shipping")
        ? `{resolve: '@medusajs/medusa/fulfillment', dependencies: ['query', 'weight_shipping'], options: {providers: [
      {resolve: '@medusajs/medusa/fulfillment-manual', id: 'manual'},
      {resolve: '@b2b/weight-shipping/providers/weight-shipping', id: 'weight'}
    ]}}`
        : `{resolve: '@medusajs/medusa/fulfillment', options: {providers: [{resolve: '@medusajs/medusa/fulfillment-manual', id: 'manual'}]}}`
    }
  ]
});\n`,
  );
  const port = await new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const value = server.address().port;
      server.close(() => resolve(value));
    });
  });
  const log = await open(path.join(consumer, logName), "w", 0o600);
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
  child.on("exit", () => {
    exited = true;
  });
  const base = `http://127.0.0.1:${port}`;
  async function stop() {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      if (exited) return resolve();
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
    for (let attempt = 0; attempt < 90 && !exited; attempt++) {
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
      `Packed consumer failed to start; see artifacts/consumer/${logName}`,
    );
    return { base, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
const app = await bootConsumer(
  packages.map(([name]) => name),
  "runtime.log",
);
const base = app.base;
let checks = 0;
try {
  const config = await (
    await fetch("http://127.0.0.1:9101/demo/config")
  ).json();
  const headers = {
    "content-type": "application/json",
    "x-publishable-api-key": config.publishable_key,
  };
  async function request(
    route,
    { method = "GET", body, token, status = 200 } = {},
  ) {
    const response = await fetch(base + route, {
      method,
      headers: {
        ...headers,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const raw = await response.text();
    let payload = null;
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = { body: raw };
      }
    }
    assert.equal(
      response.status,
      status,
      `${method} ${route}: ${JSON.stringify(payload).slice(0, 500)}`,
    );
    checks++;
    return payload;
  }
  const alice = (
    await request("/auth/customer/emailpass", {
      method: "POST",
      body: config.alice,
    })
  ).token;
  const admin = (
    await request("/auth/user/emailpass", {
      method: "POST",
      body: {
        email: "demo-admin@example.test",
        password: "DemoAdmin!2026",
      },
    })
  ).token;
  const company = config.company_ids.B;
  const { payment_providers } = await request(
    "/admin/payments/payment-providers",
    { token: admin },
  );
  assert.ok(
    payment_providers.some(
      (provider) => provider.id === "pp_bank-transfer_bank",
    ),
  );
  const settings = await request("/admin/b2b/quote-settings", { token: admin });
  assert.equal(typeof settings.quote_settings.merchant_initiated, "boolean");
  const companyPath = `/store/b2b/companies/${company}`;
  const productData = await request(
    `${companyPath}/products?region_id=${config.region_id}&sales_channel_id=${config.sales_channel_id}`,
    { token: alice },
  );
  const main = productData.products
    .flatMap((product) => product.variants)
    .find((variant) => variant.id === config.variant_id);
  assert.equal(main.calculated_price.calculated_amount, 65);
  const { cart } = await request(`${companyPath}/carts`, {
    method: "POST",
    token: alice,
    status: 201,
    body: {
      region_id: config.region_id,
      sales_channel_id: config.sales_channel_id,
    },
  });
  const updated = await request(`${companyPath}/carts/${cart.id}/line-items`, {
    method: "POST",
    token: alice,
    body: {
      variant_id: config.variant_id,
      quantity: 1,
    },
  });
  assert.equal(updated.cart.items[0].unit_price, 65);
  await request(`/store/carts/${cart.id}`, { token: alice, status: 403 });
  await request(`/store/carts/%63${cart.id.slice(1)}`, {
    token: alice,
    status: 403,
  });

  const fixture = config.proposition_demo;
  const calculation = await request("/admin/weight-shipping/calculate", {
    method: "POST",
    token: admin,
    body: {
      rate_card_id: fixture.rate_card_id,
      country_code: "fr",
      currency_code: "eur",
      items: [{ variant_id: config.variant_id, quantity: 4 }],
    },
  });
  assert.equal(calculation.quote.amount, 18);
  const templates = await request("/admin/b2b/payment-term-templates", {
    token: admin,
  });
  assert.ok(
    templates.templates.some((template) => template.code === "card_2x"),
  );
  const policy = await request(
    `/admin/b2b/companies/${config.company_ids.A}/payment-options`,
    { token: admin },
  );
  assert.ok(policy.payment_options.some((method) => method.code === "card_2x"));
  const { customer } = await request("/store/customers/me", { token: alice });
  const adminProposals = `/admin/b2b/companies/${config.company_ids.A}/propositions`;
  const { proposition: draft } = await request(adminProposals, {
    method: "POST",
    token: admin,
    status: 201,
    body: {
      customer_id: customer.id,
      region_id: config.region_id,
      sales_channel_id: config.sales_channel_id,
      shipping_address_id: fixture.addresses.A.fr,
      items: [{ variant_id: config.variant_id, quantity: 4 }],
      shipping_option_id: fixture.weight_shipping_option_id,
    },
  });
  assert.equal(draft.draft_order.shipping_methods[0].amount, 18);
  const { proposition: published } = await request(
    `${adminProposals}/${draft.id}/publish`,
    { method: "POST", token: admin, body: { revision: draft.revision } },
  );
  assert.equal(published.status, "published");
  const { proposition: review } = await request(
    `/store/b2b/companies/${config.company_ids.A}/propositions/${draft.id}`,
    { token: alice },
  );
  assert.equal(review.draft_order.items[0].unit_price, 80);
  assert.equal(
    review.payment_options.find((method) => method.code === "card_2x")
      .schedule_preview.installments.length,
    2,
  );
  await request(`${adminProposals}/${draft.id}/withdraw`, {
    method: "POST",
    token: admin,
    body: { revision: published.revision },
  });
} finally {
  await app.stop();
}

// This second app deliberately omits Proposition Management: payment boundaries belong
// to Company Payment Options even when a merchant installs no proposal plugin.
const independentPlugins = ["@mantajs/core", "@b2b/company-payment-options"];
const isolated = await bootConsumer(
  independentPlugins,
  "payment-only-runtime.log",
);
const firstAppChecks = checks;
try {
  const config = await (
    await fetch("http://127.0.0.1:9101/demo/config")
  ).json();
  const commonHeaders = {
    "content-type": "application/json",
    "x-publishable-api-key": config.publishable_key,
  };
  async function request(
    route,
    { baseUrl = isolated.base, method = "GET", body, token, status = 200 } = {},
  ) {
    const response = await fetch(baseUrl + route, {
      method,
      headers: {
        ...commonHeaders,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const raw = await response.text();
    let payload = null;
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = { body: raw };
      }
    }
    assert.equal(
      response.status,
      status,
      `${method} ${route}: ${JSON.stringify(payload).slice(0, 500)}`,
    );
    checks++;
    return payload;
  }
  const alice = (
    await request("/auth/customer/emailpass", {
      method: "POST",
      body: config.alice,
    })
  ).token;
  const admin = (
    await request("/auth/user/emailpass", {
      method: "POST",
      body: {
        email: "demo-admin@example.test",
        password: "DemoAdmin!2026",
      },
    })
  ).token;
  const bob = (
    await request("/auth/customer/emailpass", {
      method: "POST",
      body: {
        email: "bob@example.test",
        password: "BobDemo!2026",
      },
    })
  ).token;
  const companyId = config.company_ids.A;
  const bankSettings = await request("/admin/b2b/bank-transfer-settings", {
    token: admin,
  });
  const bankPublic = await request(
    `/store/b2b/companies/${companyId}/bank-transfer-settings`,
    { token: alice },
  );
  assert.deepEqual(
    bankPublic.bank_transfer_settings,
    bankSettings.bank_transfer_settings,
    "Packed Company Payment exposes bank settings without Quote Management",
  );
  await request(`/store/b2b/companies/${companyId}/bank-transfer-settings`, {
    token: bob,
    status: 403,
  });
  const proposalsRoute = `/admin/b2b/companies/${companyId}/propositions`;
  await request(proposalsRoute, { token: admin, status: 404 });
  const { propositions } = await request(proposalsRoute, {
    baseUrl: "http://127.0.0.1:9101",
    token: admin,
  });
  const example = propositions.find(
    (proposition) =>
      proposition.status === "confirmed" &&
      proposition.payment_schedule?.requests?.some(
        (payment) => payment.payment_collection_id && payment.amount > 0,
      ),
  );
  assert.ok(
    example,
    "Run the synthetic schedule acceptance suite first to create a confirmed order with payment requests",
  );
  const payment = example.payment_schedule.requests.find(
    (entry) => entry.payment_collection_id && entry.amount > 0,
  );
  const collectionId = payment.payment_collection_id;
  const scheduleRoute = `/store/b2b/companies/${companyId}/orders/${example.order_id}/payment-schedule`;
  const nativeRoute = `/admin/orders/${example.order_id}?fields=${encodeURIComponent(
    "id,total,currency_code,*payment_collections,*payment_collections.payment_sessions,*payment_collections.payments,*payment_collections.payments.captures,*payment_collections.payments.refunds",
  )}`;
  const viewBefore = await request(scheduleRoute, { token: alice });
  const before = await request(nativeRoute, { token: admin });
  await request(scheduleRoute, { token: bob, status: 403 });
  const collection = before.order.payment_collections.find(
    (entry) => entry.id === collectionId,
  );
  assert.ok(
    collection,
    "Payment request must reference a native collection on this order",
  );
  const existingProvider = collection.payment_sessions?.[0]?.provider_id;
  const forgedProvider =
    existingProvider === "pp_demo-card_demo"
      ? "pp_demo-bank_demo"
      : "pp_demo-card_demo";
  const variants = [
    `/store/payment-collections/${collectionId}/payment-sessions`,
    `/store/payment-collections/%${collectionId.charCodeAt(0).toString(16)}${collectionId.slice(1)}/payment-sessions`,
    `/store/PAYMENT-COLLECTIONS/${collectionId}/PAYMENT-SESSIONS`,
  ];
  for (const token of [undefined, alice, bob]) {
    for (const route of variants) {
      const denied = await request(route, {
        method: "POST",
        token,
        status: 403,
        body: {
          provider_id: forgedProvider,
          data: { outcome: "approved", amount: payment.amount },
        },
      });
      assert.equal(
        denied.message,
        "Use the company-scoped payment schedule API",
      );
    }
  }
  const after = await request(nativeRoute, { token: admin });
  const viewAfter = await request(scheduleRoute, { token: alice });
  assert.deepEqual(
    after,
    before,
    "Denied native calls must preserve native collections, sessions, captures and refunds exactly",
  );
  assert.deepEqual(
    viewAfter.totals,
    viewBefore.totals,
    "Denied calls must preserve schedule money totals",
  );
  assert.deepEqual(
    viewAfter.requests,
    viewBefore.requests,
    "Denied calls must preserve scheduled payment requests",
  );
  await writeFile(
    path.join(root, "artifacts/package-verification.json"),
    JSON.stringify(
      {
        status: "passed",
        installed_packages: installed,
        http_responses: checks,
        all_plugins_http_responses: firstAppChecks,
        independent_payment_guard_http_responses: checks - firstAppChecks,
        independent_payment_guard_plugins: independentPlugins,
        medusa: "2.22.5",
        checks: [
          "five independent tarball installations",
          "native app boots with all plugins and weight provider",
          "customer and merchant auth",
          "B catalog/cart65EUR",
          "native bypass403 including encoded ID",
          "native weight/country calculator4kg18EUR",
          "term templates and company policy",
          "merchant draft/publish and Alice review with installment preview",
          "packaging proposal withdrawn",
          "second native app boots with Core and Company Payment Options only; proposal routes404",
          "guest, Alice and outsider native collection session mutations403, including encoded and case variants",
          "current buyer scoped schedule200; outsider403",
          "native collection/session/capture/refund data and schedule amounts unchanged after denied mutations",
        ],
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `PASS packed-plugin consumers: ${checks} HTTP responses (${firstAppChecks} all-plugin; ${checks - firstAppChecks} Core+Company Payment only), including independent native payment boundary protection.`,
  );
} finally {
  await isolated.stop();
}
