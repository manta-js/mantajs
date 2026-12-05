import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const base = process.env.BACKEND_URL || "http://127.0.0.1:9102";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
let key,
  token,
  calls = 0;
async function api(path, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-publishable-api-key": key } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  assert.ok(response.ok, `${path} ${response.status} ${JSON.stringify(data)}`);
  calls++;
  return data;
}
const fixture = await api("/demo/config");
assert.equal(fixture.core_demo, true);
key = fixture.publishable_key;
token = (await api("/auth/customer/emailpass", fixture.alice)).token;
const results = [];
for (const context of ["personal", "A", "B"]) {
  const prefix =
    context === "personal"
      ? "/store"
      : `/store/b2b/companies/${fixture.company_ids[context]}`;
  for (const code of ["B2B10", "PERSO5"]) {
    let cart = (
      await api(prefix + "/carts", {
        region_id: fixture.region_id,
        sales_channel_id: fixture.sales_channel_id,
      })
    ).cart;
    cart = (
      await api(prefix + `/carts/${cart.id}/line-items`, {
        variant_id: fixture.variant_id,
        quantity: 1,
      })
    ).cart;
    assert.equal(
      Number(cart.items[0].unit_price),
      context === "A" ? 80 : context === "B" ? 65 : 100,
    );
    cart = (
      await api(prefix + `/carts/${cart.id}/promotions`, {
        promo_codes: [code],
      })
    ).cart;
    const discount = cart.items
      .flatMap((item) => item.adjustments || [])
      .reduce((sum, adjustment) => sum + Number(adjustment.amount), 0);
    assert.equal(
      discount,
      context === "A" && code === "B2B10"
        ? 8
        : context === "personal" && code === "PERSO5"
          ? 5
          : 0,
      `${context} ${code}`,
    );
    results.push({ context, code, discount });
  }
}
await writeFile(
  "artifacts/b2b-core-v2/demo-scenarios-proof.json",
  JSON.stringify({ result: "passed", http_checks: calls, results }, null, 2),
);
console.log(
  `PASS ${calls} HTTP demo checks: group prices and personal/company code isolation`,
);
