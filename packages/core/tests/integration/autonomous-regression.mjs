import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

// Run through Factory against an independent synthetic consumer; positional
// arguments: fixture.json receipt.json. SUITE_BASE_URL defaults to loopback9978.
// This complements the four base qualification orders and creates no new order.
const [fixturePath, receiptPath] = process.argv.slice(2);
assert.ok(
  fixturePath && receiptPath,
  "autonomous-regression.mjs fixture.json receipt.json",
);
const f = JSON.parse(readFileSync(fixturePath, "utf8"));
assert.ok(
  f.autonomous?.vip && f.autonomous.flat_option_id,
  "Run seedAutonomousRegression after base seed",
);
const a = f.autonomous;
const base = process.env.SUITE_BASE_URL || "http://127.0.0.1:9978";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Synthetic loopback target required",
);
const receipt = {
  status: "running",
  checks: [],
  scenarios: [],
  started_at: new Date().toISOString(),
};
const save = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
async function http(method, route, body, token, expected = 200) {
  const res = await fetch(base + route, {
    method,
    redirect: "manual",
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": f.publishable_key,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    value = { text: text.slice(0, 300) };
  }
  receipt.checks.push({ method, path: route, status: res.status, expected });
  save();
  assert.ok(
    [expected].flat().includes(res.status),
    `${method} ${route}: ${res.status} ${JSON.stringify(value)}`,
  );
  return value;
}
const login = async (actor, type) =>
  (await http("POST", `/auth/${type}/emailpass`, actor)).token;
const scenario = async (name, fn) => {
  await fn();
  receipt.scenarios.push({ name, status: "passed" });
  save();
};
const amount = (option) =>
  Number(option.calculated_price?.calculated_amount ?? option.amount);
let vip, merchant, bob;
const company = f.company_ids.A;
const carts = `/store/b2b/companies/${company}/carts`;
let companyCart;
try {
  vip = await login(a.vip, "customer");
  merchant = await login(f.merchant, "user");
  bob = await login(f.bob, "customer");
  assert.ok(vip && merchant && bob, "Real native authentication required");
  const store = (route, method = "GET", body, expected = 200, token = vip) =>
    http(method, route, body, token, expected);
  const admin = (route, method = "GET", body, expected = 200) =>
    http(method, route, body, merchant, expected);
  await scenario(
    "VIP personal cart retains50 while Company quantity stays80",
    async () => {
      let personal = (
        await store(
          "/store/carts",
          "POST",
          { region_id: f.region_id, sales_channel_id: f.sales_channel_id },
          [200, 201],
        )
      ).cart;
      // Explicit native customer attachment ensures the authenticated personal cart
      // carries the actual VIP Customer, rather than a guest pricing context.
      personal = (
        await store(`/store/carts/${personal.id}/customer`, "POST", {})
      ).cart;
      personal = (
        await store(`/store/carts/${personal.id}/line-items`, "POST", {
          variant_id: f.variant_id,
          quantity: 1,
        })
      ).cart;
      assert.equal(Number(personal.items[0].unit_price), 50);
      companyCart = (
        await store(
          carts,
          "POST",
          {
            region_id: f.region_id,
            sales_channel_id: f.sales_channel_id,
            email: a.vip.email,
            shipping_address: { phone: "+33100000000" },
          },
          201,
        )
      ).cart;
      companyCart = (
        await store(`${carts}/${companyCart.id}/line-items`, "POST", {
          variant_id: f.variant_id,
          quantity: 1,
        })
      ).cart;
      assert.equal(Number(companyCart.items[0].unit_price), 80);
      companyCart = (
        await store(
          `${carts}/${companyCart.id}/line-items/${companyCart.items[0].id}`,
          "POST",
          { quantity: 3 },
        )
      ).cart;
      assert.equal(Number(companyCart.items[0].unit_price), 80);
      assert.equal(Number(companyCart.items[0].quantity), 3);
      assert.equal(companyCart.items[0].is_custom_price, false);
      personal = (
        await store(
          `/store/carts/${personal.id}/line-items/${personal.items[0].id}`,
          "POST",
          { quantity: 2 },
        )
      ).cart;
      assert.equal(Number(personal.items[0].unit_price), 50);
      receipt.personal_cart_id = personal.id;
      receipt.company_cart_id = companyCart.id;
      receipt.prices = { personal: 50, company_before: 80, company_after: 80 };
      save();
    },
  );
  const prefix = `${carts}/${companyCart.id}`;
  await scenario(
    "Company flat shipping list, explicit calculation and attachment exclude personalVIP1",
    async () => {
      const listed = await store(`${prefix}/shipping-options`);
      assert.ok(
        !listed.shipping_options.some((o) => o.id === a.outside_option_id),
        "Germany-only option must not appear for France",
      );
      await store(
        `${prefix}/shipping-options/${a.outside_option_id}/calculate`,
        "POST",
        {},
        400,
      );
      await store(
        `${prefix}/shipping-methods`,
        "POST",
        { option_id: a.outside_option_id },
        400,
      );
      const option = listed.shipping_options.find(
        (o) => o.id === a.flat_option_id,
      );
      assert.ok(
        option,
        "Flat shipping option must be available for the real cart",
      );
      assert.equal(amount(option), 10);
      const calculated = (
        await store(
          `${prefix}/shipping-options/${a.flat_option_id}/calculate`,
          "POST",
          {},
        )
      ).shipping_option;
      assert.equal(amount(calculated), 10);
      companyCart = (
        await store(`${prefix}/shipping-methods`, "POST", {
          option_id: a.flat_option_id,
        })
      ).cart;
      assert.equal(
        Number(
          companyCart.shipping_methods.find(
            (m) => m.shipping_option_id === a.flat_option_id,
          ).amount,
        ),
        10,
      );
      receipt.flat_shipping = { list: 10, calculate: 10, attached: 10 };
      save();
    },
  );
  assert.ok(
    a.calculated_option_id,
    "The native calculated-provider fixture is required",
  );
  await scenario(
    "Native calculated provider validates Company and empty personal groups",
    async () => {
      const calculated = (
        await store(
          `${prefix}/shipping-options/${a.calculated_option_id}/calculate`,
          "POST",
          {},
        )
      ).shipping_option;
      assert.equal(amount(calculated), 37);
      companyCart = (
        await store(`${prefix}/shipping-methods`, "POST", {
          option_id: a.calculated_option_id,
        })
      ).cart;
      assert.equal(
        Number(
          companyCart.shipping_methods.find(
            (m) => m.shipping_option_id === a.calculated_option_id,
          ).amount,
        ),
        37,
      );
      receipt.calculated_shipping = { calculate: 37, attached: 37 };
      save();
    },
  );
  await scenario(
    "Contact, promotion and further item mutations preserve selected Company shipping price",
    async () => {
      companyCart = (
        await store(prefix, "POST", {
          shipping_address: { city: "Lyon", postal_code: "69001" },
        })
      ).cart;
      companyCart = (
        await store(`${prefix}/promotions`, "POST", {
          promo_codes: [],
          action: "replace",
        })
      ).cart;
      companyCart = (
        await store(`${prefix}/line-items`, "POST", {
          variant_id: f.variant_id,
          quantity: 1,
        })
      ).cart;
      const line = companyCart.items.find((i) => i.variant_id === f.variant_id);
      assert.equal(Number(line.quantity), 4);
      companyCart = (
        await store(`${prefix}/line-items/${line.id}`, "POST", { quantity: 3 })
      ).cart;
      assert.equal(
        Number(companyCart.items.find((i) => i.id === line.id).unit_price),
        80,
      );
      const selected = a.calculated_option_id;
      assert.equal(
        Number(
          companyCart.shipping_methods.find(
            (m) => m.shipping_option_id === selected,
          ).amount,
        ),
        37,
      );
    },
  );
  await scenario(
    "Wrong Company, wrong Buyer and revoked existing token cannot mutate",
    async () => {
      const line = companyCart.items.find((i) => i.variant_id === f.variant_id);
      const update = `${prefix}/line-items/${line.id}`;
      await store(update, "POST", { quantity: 99 }, 403, bob);
      await store(
        `/store/b2b/companies/${f.company_ids.B}/carts/${companyCart.id}/line-items/${line.id}`,
        "POST",
        { quantity: 99 },
        403,
      );
      await admin(
        `/admin/b2b/companies/${company}/buyers/${a.customer_id}`,
        "DELETE",
        undefined,
        204,
      );
      try {
        await store(update, "POST", { quantity: 99 }, 403);
        await store(
          `${prefix}/shipping-methods`,
          "POST",
          { option_id: a.flat_option_id },
          403,
        );
      } finally {
        await admin(
          `/admin/b2b/companies/${company}/buyers`,
          "POST",
          { customer_id: a.customer_id },
          201,
        );
      }
      const current = (await store(prefix)).cart;
      assert.equal(
        Number(current.items.find((i) => i.id === line.id).quantity),
        3,
      );
      assert.equal(
        Number(current.items.find((i) => i.id === line.id).unit_price),
        80,
      );
    },
  );
  receipt.status = "passed";
} catch (error) {
  receipt.status = "failed";
  receipt.error = error.stack;
  throw error;
} finally {
  receipt.finished_at = new Date().toISOString();
  save();
}
