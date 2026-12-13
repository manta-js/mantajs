import test from "node:test";
import assert from "node:assert/strict";
import { ensurePublishableApiKeyMiddleware, type MedusaStoreRequest, type MedusaRequest, type MedusaResponse } from "@medusajs/framework/http";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";
import { guardStoreCommerceMode } from "@mantajs/core/lib/store-access";
import { GET } from "../src/api/store/lists-settings/route";
import middleware from "../src/api/middlewares";
import { listsExtension } from "../src/extensions";

function fixture(key?: string, revoked = false) {
  const settings = { id: "lists_settings", enabled: false, personal_enabled: true, company_enabled: false, templates_enabled: true, created_at: "private-timestamp", metadata: { private: true } };
  let body: unknown;
  const headers: Record<string, string> = {};
  const req = { get: () => key, scope: { resolve: (name: string) => {
    if (name === "query") return { graph: async (query: { entity: string; filters: { token: string } }) => {
      assert.equal(query.entity, "api_key"); assert.equal(query.filters.token, key);
      return { data: key === "pk_valid" ? [{ token: key, revoked_at: revoked ? "2000-01-01" : null, sales_channels_link: [{ sales_channel_id: "sc_1" }] }] : [] };
    } };
    if (name === "lists") return { listListsSettings: async () => [settings] };
    throw Error(`Capabilities must not resolve actor data: ${name}`);
  } } } as unknown as MedusaStoreRequest;
  const res = { setHeader: (name: string, value: string) => { headers[name] = value; }, json: (value: unknown) => { body = value; } } as unknown as MedusaResponse;
  const request = async () => {
    let error: unknown;
    await ensurePublishableApiKeyMiddleware(req, res, failure => { error = failure; });
    if (error) throw error;
    await GET(req, res);
    return body;
  };
  return { request, headers, req };
}
test("anonymous publishable-key capability GET exposes exactly four shop toggles, including disabled usage", async () => {
  const value = fixture("pk_valid");
  assert.deepEqual(await value.request(), { settings: { enabled: false, personal_enabled: true, company_enabled: false, templates_enabled: true } });
  assert.equal(value.headers["Cache-Control"], "no-store");
  assert.equal(Object.hasOwn(value.req, "auth_context"), false);
});
test("native publishable key middleware rejects absent, unknown and revoked keys", async () => {
  for (const [key, revoked] of [[undefined, false], ["pk_unknown", false], ["pk_valid", true]] as const) await assert.rejects(() => fixture(key, revoked).request());
});
test("capability middleware does not broaden authenticated personal list paths", () => {
  const routes = middleware.routes ?? [];
  const route = routes.find(route => route.matcher === "/store/lists-settings");
  assert.deepEqual(route?.method, ["GET"]);
  assert.deepEqual(route?.middlewares, [ensurePublishableApiKeyMiddleware]);
  assert.ok(routes.some(route => route.matcher === "/store/lists"));
  assert.ok(routes.some(route => route.matcher === "/store/lists/*"));
  assert.ok(!routes.some(route => route.matcher === "/store/lists*"));
});
test("registered capabilities remain public in private mode while other methods, aliases and subpaths stay closed", async () => {
  const extensions = new B2BExtensionRegistry().register(listsExtension());
  const request = async (method: string, originalUrl: string, installed = true) => {
    let continued = false;
    const req = { method, originalUrl, scope: { resolve: () => ({ extensions: installed ? extensions : undefined, listCommerceSettings: async () => [{ mode: "b2b_only" }] }) } } as unknown as MedusaRequest;
    await guardStoreCommerceMode(req, { setHeader() {} } as unknown as MedusaResponse, () => { continued = true; });
    return continued;
  };
  assert.equal(await request("GET", "/store/lists-settings"), true);
  for (const [method, path] of [["POST", "/store/lists-settings"], ["GET", "/store/lists-settings/private"], ["GET", "/store/lists-settings-other"], ["GET", "/store/lists-settings%2f"], ["GET", "/store/lists"]]) await assert.rejects(() => request(method, path));
  await assert.rejects(() => request("GET", "/store/lists-settings", false));
});
