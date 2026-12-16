import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import express from "express";
import { ApiLoader, defineMiddlewares } from "@medusajs/framework/http";
import { configManager } from "@medusajs/framework/config";
import { registerDocumentCommerceAccess } from "../src/lib/document-commerce-registration.ts";
import { registerBankTransferAccess } from "../src/lib/bank-transfer-registration.ts";

// Evaluate the actual application config; only unrelated import side effects
// are replaced. The four prefix registrations, methods and native normalizer
// remain the production source, not a hand-maintained test copy.
async function applicationBridges() {
  const source = await readFile(new URL("../src/api/middlewares.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  const dependencies = { create: () => ({}), value: value => value };
  const document = (req, _res, next) => { registerDocumentCommerceAccess(req.scope, req.method, req.originalUrl, dependencies); next(); };
  const bank = (req, _res, next) => { registerBankTransferAccess(req.scope, req.method, req.originalUrl, dependencies); next(); };
  vm.runInNewContext(code, { exports: module.exports, module, require: name => {
    if (name === "@medusajs/framework/http") return { defineMiddlewares, authenticate: () => (_req, _res, next) => next(), configureStoreSearch: () => (_req, _res, next) => next() };
    if (name.endsWith("application-middlewares")) return { applicationMiddlewareRoutes: () => [] };
    if (name.endsWith("document-commerce-access")) return { registerDocumentCommerceBridge: document };
    if (name.endsWith("bank-transfer-access")) return { registerBankTransferBridge: bank };
    return new Proxy({}, { get: () => (_req, _res, next) => next() });
  } });
  return module.exports.default.routes.filter(row => ["/admin/manta/documents", "/admin/b2b/documents", "/admin/bank-transfers", "/admin/b2b/bank-transfers"].includes(row.matcher));
}

test("native Medusa dispatch registers optional bridges before list, detail and actions", async () => {
  const configs = await applicationBridges();
  assert.equal(configs.length, 4);
  const root = await mkdtemp(path.join(tmpdir(), "manta-bridge-routing-"));
  const symbol = `mantaBridgeTest${Date.now()}`;
  globalThis[symbol] = { routes: configs };
  await writeFile(path.join(root, "middlewares.js"), `exports.default = globalThis[${JSON.stringify(symbol)}]`);
  configManager.loadConfig({ baseDir: root, projectConfig: { projectConfig: { http: { jwtSecret: "fixture-only-test-secret", cookieSecret: "fixture-only-test-secret" } } } });
  const app = express();
  let core = true;
  app.use((req, _res, next) => {
    const registrations = new Map([...(core ? [["b2b_core", {}]] : []), ["manta_documents", {}], ["bank_transfer", {}]]);
    req.scope = { hasRegistration: key => registrations.has(key), register: (key, value) => registrations.set(key, value), resolve: key => registrations.get(key) };
    req.seenRegistrations = registrations; next();
  });
  const routes = [
    ["/admin/manta/documents", "GET"], ["/admin/manta/documents/djob_1", "GET"], ["/admin/manta/documents/djob_1/download", "GET"], ["/admin/manta/documents/djob_1/retry", "POST"],
    ["/admin/b2b/documents", "GET"], ["/admin/b2b/documents/djob_1", "GET"], ["/admin/b2b/documents/djob_1/download", "GET"], ["/admin/b2b/documents/djob_1/cancel", "POST"],
    ["/admin/bank-transfers", "GET"], ["/admin/bank-transfers/orders/order_1", "GET"], ["/admin/bank-transfers/orders/order_1/proof/proof_1/download", "GET"], ["/admin/bank-transfers/orders/order_1/review", "POST"],
    ["/admin/b2b/bank-transfers", "GET"], ["/admin/b2b/bank-transfers/orders/order_1", "GET"], ["/admin/b2b/bank-transfers/orders/order_1/review", "POST"],
  ];
  for (const [url, method] of routes) {
    const dir = path.join(root, url); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "route.js"), `exports.AUTHENTICATE=false;exports.${method}=(req,res)=>res.json({document:req.seenRegistrations.has('documentCommerceAccess'),bank:req.seenRegistrations.has('bankTransferAccess')})`);
  }
  const logger = { debug() {}, info() {}, warn() {}, error() {} };
  const loader = new ApiLoader({ app, sourceDir: root, container: { resolve: () => logger } });
  let server;
  try {
    await loader.load();
    server = app.listen(0, "127.0.0.1"); await new Promise(resolve => server.once("listening", resolve));
    for (const enabled of [true, false]) {
      core = enabled;
      for (const [url, method] of routes) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${url}?probe=1`, { method });
        assert.equal(response.status, 200, `${method} ${url}`);
        const value = await response.json();
        assert.equal(url.includes("documents") ? value.document : value.bank, enabled, `${method} ${url} core=${enabled}`);
      }
    }
  } finally {
    await new Promise(resolve => server ? server.close(resolve) : resolve());
    delete globalThis[symbol]; await rm(root, { recursive: true, force: true });
  }
});
