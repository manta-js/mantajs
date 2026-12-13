import test from "node:test";
import assert from "node:assert/strict";
import { ApiLoader, type MedusaStoreRequest, type MedusaRequest, type MedusaResponse } from "@medusajs/framework/http";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { configManager } from "@medusajs/framework/config";
import express from "express";
import { resolve } from "node:path";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";
import { guardStoreCommerceMode } from "@mantajs/core/lib/store-access";
import middleware from "../src/api/middlewares";
import { listsExtension } from "../src/extensions";

async function requestCapabilities(key?: string, revoked = false) {
  const settings = { id: "lists_settings", enabled: false, personal_enabled: true, company_enabled: false, templates_enabled: true, created_at: "private-timestamp", metadata: { private: true } };
  const config = configManager.loadConfig({ baseDir: resolve(import.meta.dirname, ".."), projectConfig: { projectConfig: { http: { storeCors: "", adminCors: "", authCors: "", jwtSecret: "fixture", cookieSecret: "fixture" } } }, throwOnValidationError: false });
  const scope = createMedusaContainer();
  scope.register({
    logger: asValue({ debug() {}, info() {}, warn() {}, error() {} }), configModule: asValue(config),
    lists: asValue({ listListsSettings: async () => [settings] }),
    query: asValue({ graph: async (query: { entity: string; filters: { token: string } }) => {
      assert.equal(query.entity, "api_key"); assert.equal(query.filters.token, key);
      return { data: key === "pk_valid" ? [{ token: key, revoked_at: revoked ? "2000-01-01" : null, sales_channels_link: [{ sales_channel_id: "sc_1" }] }] : [] };
    } }),
  });
  const app = express();
  app.use((req, _res, next) => { (req as unknown as MedusaStoreRequest).scope = scope; next(); });
  await new ApiLoader({ app, container: scope, sourceDir: resolve(import.meta.dirname, "../src/api") }).load();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/store/lists-settings`, { headers: key ? { "x-publishable-api-key": key } : {} });
    return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() };
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
test("anonymous publishable-key capability GET exposes exactly four shop toggles, including disabled usage", async () => {
  const value = await requestCapabilities("pk_valid");
  assert.equal(value.status, 200);
  assert.deepEqual(value.body, { settings: { enabled: false, personal_enabled: true, company_enabled: false, templates_enabled: true } });
  assert.equal(value.cache, "no-store");
});
test("native Store router rejects absent, unknown and revoked publishable keys", async () => {
  for (const [key, revoked] of [[undefined, false], ["pk_unknown", false], ["pk_valid", true]] as const) { const response = await requestCapabilities(key, revoked); assert.ok(response.status >= 400 && response.status < 500); assert.equal(Object.hasOwn(response.body as object, "settings"), false); }
});
test("capability middleware does not broaden authenticated personal list paths", () => {
  const routes = middleware.routes ?? [];
  // The actual ApiLoader above supplies native publishable-key validation for
  // every Store route; this plugin adds no Customer authentication to bootstrap.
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
