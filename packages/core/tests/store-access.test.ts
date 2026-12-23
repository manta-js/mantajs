import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardStoreCommerceMode, isPublicStoreBootstrap, isInvitationIdentityClaim } from "../src/lib/store-access";
import middlewares from "../src/api/middlewares";
import { nativeGuard } from "../src/lib/guard";
import { B2BExtensionRegistry } from "../src/extensions/registry";

function fixture(mode: string | null = "b2b_only", extensions?: B2BExtensionRegistry) {
  let current = mode;
  let calls = 0;
  const service = { extensions, get commerce() { return { mode: current }; }, listCommerceSettings: async () => { calls++; return current ? [{ id: "mode", mode: current }] : []; } };
  return {
    setMode(value: string) { current = value; },
    calls: () => calls,
    async request(method: string, originalUrl: string, actor?: string) {
      let continued = false;
      const req = { originalUrl, method, auth_context: actor ? { actor_type: "customer", actor_id: actor } : undefined, scope: { resolve: (key: string) => { assert.equal(key, "b2b_core"); return service; } } };
      const res = { setHeader: () => undefined };
      await guardStoreCommerceMode(req as any, res as any, () => { continued = true; });
      return continued;
    },
  };
}

test("only a registered addon declares its supported Company Store namespace and methods", async () => {
  const extensions = new B2BExtensionRegistry().register({
    id: "optional-addon",
    storeRoutes: [{ path: "/store/optional-addon", prefix: true, methods: ["GET", "POST"] }],
  });
  const enabled = fixture("b2b_only", extensions);
  assert.equal(await enabled.request("GET", "/store/optional-addon/orders/one"), true);
  assert.equal(await enabled.request("POST", "/store/optional-addon/cart/one"), true);
  for (const [method, path] of [
    ["DELETE", "/store/optional-addon/orders/one"],
    ["GET", "/store/optional-addon-foreign/orders/one"],
    ["GET", "/store/optional-addon%2forders/one"],
    ["GET", "/store/products"],
  ]) await assert.rejects(enabled.request(method, path), /company-scoped|invalid/i);
  await assert.rejects(fixture().request("GET", "/store/optional-addon/orders/one"), /company-scoped/i);
});

test("B2B-only closes native catalogue and personal commerce for anonymous and authenticated Customers", async () => {
  const store = fixture();
  for (const actor of [undefined, "customer_with_active_company"]) {
    for (const [method, url] of [
      ["GET", "/store/products"], ["GET", "/store/products/product_one"],
      ["POST", "/store/carts"], ["GET", "/store/carts/personal_cart"],
      ["POST", "/store/carts/personal_cart/complete"], ["GET", "/store/orders"],
      ["POST", "/store/payment-collections"], ["GET", "/store/shipping-options"],
      ["POST", "/store/search"], ["GET", "/store/unknown-future-commerce"],
      ["GET", "/STORE/%70roducts/?fields=*variants"],
      ["HEAD", "/store/products"], ["GET", "/store/collections"],
      ["GET", "/store/product-variants"], ["POST", "/store/returns"],
    ]) await assert.rejects(store.request(method, url, actor), /company-scoped/i, `${actor ?? "anonymous"} ${method} ${url}`);
  }
});

test("B2B-only preserves identity, regions and explicitly scoped Company resources", async () => {
  const store = fixture();
  for (const [method, url] of [
    ["POST", "/store/customers"], ["GET", "/store/customers/me"], ["POST", "/store/customers/me"],
    ["GET", "/store/customers/me/addresses"], ["POST", "/store/customers/me/addresses"],
    ["DELETE", "/store/customers/me/addresses/address_one"], ["GET", "/store/regions"],
    ["GET", "/store/regions/region_one"], ["GET", "/store/currencies"], ["GET", "/store/locales"],
    ["GET", "/store/payment-providers?region_id=region_one"],
    ["GET", "/store/b2b/me/companies"], ["POST", "/store/b2b/admission-requests"],
    ["POST", "/store/b2b/invitations/accept"], ["GET", "/store/b2b/admission-settings"],
    ["GET", "/store/b2b/starter-capabilities"],
    ["GET", "/store/b2b/products"], ["POST", "/store/b2b/carts"],
  ]) assert.equal(await store.request(method, url), true, `${method} ${url}`);
});

test("bootstrap is method-bound and cannot broaden identity or B2B prefixes", async () => {
  const store = fixture();
  for (const [method, url] of [
    ["POST", "/store/regions"], ["GET", "/store/customers"], ["GET", "/store/customers/foreign"],
    ["GET", "/store/customers/me/orders"], ["GET", "/store/b2b-other/products"],
    ["GET", "/store/customers/me/addresses/../products"],
    ["GET", "/store/customers/me/addresses/%2e%2e/products"],
    ["GET", "/store/customers/me/addresses/address%2forder"],
    ["GET", "/store/%62%32%62/companies/company_one/products"],
  ]) await assert.rejects(store.request(method, url), /company-scoped|invalid/i, `${method} ${url}`);
});

test("only exact public B2B configuration GETs bypass customer authentication", () => {
  for (const originalUrl of [
    "/store/b2b/admission-settings", "/store/b2b/starter-capabilities",
    "/STORE/B2B/ADMISSION-SETTINGS/?locale=en",
  ]) assert.equal(isPublicStoreBootstrap({ method: "GET", originalUrl }), true, originalUrl);
  for (const method of ["POST", "DELETE", "HEAD", "OPTIONS"])
    assert.equal(isPublicStoreBootstrap({ method, originalUrl: "/store/b2b/admission-settings" }), false);
  for (const originalUrl of [
    "/store/b2b/admission-settings/private", "/store/b2b/admission-settings-other",
    "/store/b2b/%61dmission-settings", "/store/b2b/admission-settings%2f",
    "/store/b2b/admission-settings/../invitations/accept", "/store/b2b/me/companies",
    "/store/b2b/invitations/accept", "/store/b2b/admission-requests",
    "/store/b2b/products",
  ]) assert.equal(isPublicStoreBootstrap({ method: "GET", originalUrl }), false, originalUrl);
});

test("CORS preflight does not grant commerce rights or read the commerce setting", async () => {
  const store = fixture();
  assert.equal(await store.request("OPTIONS", "/store/products"), true);
  assert.equal(store.calls(), 0);
  await assert.rejects(store.request("GET", "/store/products"), /company-scoped/i);
});

test("only the exact invitation claim POST allows an unregistered authenticated identity", () => {
  assert.equal(isInvitationIdentityClaim({ method: "POST", originalUrl: "/store/b2b/invitations/claim" }), true);
  assert.equal(isInvitationIdentityClaim({ method: "POST", originalUrl: "/STORE/B2B/INVITATIONS/CLAIM/?locale=en" }), true);
  for (const method of ["GET", "DELETE", "HEAD", "OPTIONS"])
    assert.equal(isInvitationIdentityClaim({ method, originalUrl: "/store/b2b/invitations/claim" }), false);
  for (const originalUrl of [
    "/store/b2b/invitations/claim/extra", "/store/b2b/invitations/claims",
    "/store/b2b/invitations/%63laim", "/store/b2b/invitations/claim%2f",
    "/store/b2b/invitations/accept", "/store/b2b/admission-requests",
  ]) assert.equal(isInvitationIdentityClaim({ method: "POST", originalUrl }), false, originalUrl);
  assert.equal(isPublicStoreBootstrap({ method: "POST", originalUrl: "/store/b2b/invitations/claim" }), false);
});

test("Store middleware runs the mode gate before native segmentation and preserves public configuration bootstrap", async () => {
  const routes = middlewares.routes!;
  const native = routes.find((route) => route.matcher === "/store/*");
  assert.deepEqual(native?.middlewares, [guardStoreCommerceMode, nativeGuard]);
  const [vary, auth] = routes.find((route) => route.matcher === "/store/b2b/*")!.middlewares!;
  let varied = "";
  const response = { vary: (header: string) => { varied = header; }, json: (body: unknown) => body };
  await vary({} as any, response as any, () => {});
  const payment_session = { provider_id: "pp_stripe_stripe", data: { client_secret: "test-secret" } };
  assert.deepEqual(response.json({ payment_session }), { payment_session: { provider_id: "pp_stripe_stripe", data: {} } });
  assert.equal(varied, "X-Manta-Company-Id");
  for (const originalUrl of ["/store/b2b/admission-settings", "/store/b2b/starter-capabilities"]) {
    let continued = false;
    await auth({ method: "GET", originalUrl } as any, {} as any, () => { continued = true; });
    assert.equal(continued, true, originalUrl);
  }
});

test("a stored row with a missing or null mode is invalid rather than the mixed default", async () => {
  for (const row of [{ id: "mode" }, { id: "mode", mode: null }]) {
    const req = {
      method: "POST", originalUrl: "/store/carts",
      scope: { resolve: () => ({ listCommerceSettings: async () => [row] }) },
    };
    await assert.rejects(guardStoreCommerceMode(req as any, { setHeader() {} } as any, () => {
      throw Error("must not continue");
    }), /commerce.mode/i);
  }
});

test("native commerce follows the Core instance options without legacy database reads", async () => {
  const store = fixture("mixed");
  assert.equal(await store.request("POST", "/store/carts"), true);
  store.setMode("b2b_only");
  await assert.rejects(store.request("POST", "/store/carts"), /company-scoped/i);
  store.setMode("mixed");
  assert.equal(await store.request("POST", "/store/carts"), true);
  assert.equal(store.calls(), 0);
  await assert.rejects(fixture(null).request("GET", "/store/products"), /commerce.mode/);
});

test("settings storage failures and invalid stored modes never open a B2B-only store", async () => {
  await assert.rejects(fixture("invalid-mode").request("POST", "/store/carts"), /invalid|mode/i);
  await assert.rejects(guardStoreCommerceMode({ originalUrl: "/store/products", method: "GET", scope: { resolve: () => { throw Error("storage unavailable"); } } } as any, { setHeader() {} } as any, () => { throw Error("must not continue"); }), /storage unavailable/);
});
