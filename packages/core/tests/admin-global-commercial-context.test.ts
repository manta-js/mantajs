import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createServer } from "node:http";
import { sign } from "jsonwebtoken";
import { authorize } from "@medusajs/framework/http";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { PolicyOperation } from "@medusajs/framework/utils";
import configuration from "../src/api/middlewares";

test("actual B2B global chain rejects scoped users and secret keys before native permissions/HTTP effects across families", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const global = configuration.routes?.find((route) => route.matcher === "/admin/b2b/*");
  assert.ok(global, "the real B2B global middleware chain must be registered");
  const app = express();
  let effects = 0;
  const secret = "isolated-core-admin-regression-secret";
  app.use((req: any, _res, next) => {
    req.scope = { resolve: (key: string) => {
      if (key === "logger") return { warn() {}, error() {}, info() {}, debug() {} };
      if (key === "configModule") return { projectConfig: { http: { jwtSecret: secret } } };
      if (key === "auth") return { listAuthMfa: async (filter: unknown) => {
        assert.deepEqual(filter, { auth_identity_id: "identity", status: "enabled" });
        return req.headers["x-test-mfa-enabled"] ? [{ id: "factor" }] : [];
      } };
      if (key === "api_key") return { authenticate: async () => ({ id: "key_test" }) };
      throw new Error(`Unexpected dependency ${key}`);
    } };
    req.rbac_context = { role_ids: ["test_role"], permissions: req.headers["x-test-no-permissions"] ? [] : ["*:*"],
      ...(req.headers["x-test-delegated"] ? { scope: { type: "company", id: "company_a" } } : {}) };
    next();
  });
  app.use(...global.middlewares as any[]);
  app.use(authorize([
    { resource: "capture", operation: PolicyOperation.create },
    { resource: "order", operation: PolicyOperation.update },
  ]) as any);
  app.use((_req, res) => { effects++; res.json({ ok: true }); });
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.type === "unauthorized" ? 401 : err.type === "forbidden" ? 403 : 500).json({ type: err.type });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const user = sign({ actor_type: "user", actor_id: "global_merchant", auth_identity_id: "identity" }, secret);
  const customer = sign({ actor_type: "customer", actor_id: "buyer_a" }, secret);
  const families = ["payments", "payment-collections", "fulfillments", "price-lists", "promotions", "campaigns", "returns", "claims", "exchanges", "reservations", "order-changes", "order-edits", "search", "companies"];
  const scenarios: { headers: Record<string, string>; status: 200 | 401 | 403 }[] = [
        { headers: { authorization: `Bearer ${user}` }, status: 200 },
        { headers: { authorization: `Bearer ${user}`, "x-test-mfa-enabled": "1" }, status: 401 },
        { headers: { authorization: `Bearer ${user}`, "x-test-delegated": "1" }, status: 403 },
        { headers: { authorization: `Bearer ${user}`, "x-test-no-permissions": "1" }, status: 403 },
        { headers: { authorization: "Basic " + Buffer.from("sk_test:").toString("base64") }, status: 401 },
        { headers: { authorization: `Bearer ${customer}` }, status: 401 },
        { headers: {}, status: 401 },

  ];
  try {
    for (const family of families) for (const suffix of ["", "/resource_b/capture"]) {
      const url = `http://127.0.0.1:${address.port}/admin/b2b/${family}${suffix}`;
      for (const scenario of scenarios) {
        const before = effects;
        const response = await fetch(url, { method: suffix ? "POST" : "GET", headers: scenario.headers });
        await response.arrayBuffer();
        assert.equal(response.status, scenario.status, `${family}${suffix}: ${Object.keys(scenario.headers).join(", ")}`);
        assert.equal(effects - before, scenario.status === 200 ? 1 : 0, "refusal must precede effects");
      }
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
