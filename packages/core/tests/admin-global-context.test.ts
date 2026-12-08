import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createServer } from "node:http";
import { sign } from "jsonwebtoken";
import { requireGlobalAdminContext } from "../src/lib/authorize-admin";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import configuration from "../src/api/middlewares";
import { adminOrderRoutesMiddlewares } from "@medusajs/medusa/api/admin/orders/middlewares";
import { buyerRouteMiddlewares, buyerCandidateMiddlewares } from "../src/lib/buyers";
import { companyDraftOrderMiddlewares } from "../src/lib/drafts";
import { nativeNegotiationMiddlewares } from "../src/negotiation/lib/native-api";
import { companyOrderListMiddlewares } from "../src/lib/company-order-list";

for (const matcher of [
  "/admin/b2b/payments/:id/capture",
  "/admin/b2b/orders/:id/cancel",
  "/admin/b2b/draft-orders/:id/convert-to-order",
  "/admin/b2b/buyers",
]) test(`global and actual native leaf security chain rejects early/late scopes: ${matcher}`, async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const global = configuration.routes!.find((route) => route.matcher === "/admin/b2b/*")!;
  const app = express();
  let effects = 0;
  const secret = "isolated-core-admin-regression-secret";
  app.use((req: any, _res, next) => {
    req.scope = { resolve: (key: string) => {
      if (key === "logger") return { warn() {}, error() {}, info() {}, debug() {} };
      if (key === "configModule") return { projectConfig: { http: { jwtSecret: secret } } };
      if (key === "api_key") return { authenticate: async () => ({ id: "key_test" }) };
      throw new Error(`Unexpected dependency ${key}`);
    } };
    req.rbac_context = { role_ids: ["test_role"], permissions: req.headers["x-test-no-permissions"] ? [] : ["*:*"],
      ...(req.headers["x-test-delegated"] ? { scope: { type: "company", id: "company_a" } } : {}) };
    next();
  });
  app.use(...global.middlewares as any[]);
  // An application may attach its scope on a family ancestor: this is after
  // the broad global chain but before the native leaf's authorization.
  app.use((req: any, _res, next) => {
    if (req.headers["x-test-late-scope"]) req.rbac_context.scope = { type: "company", id: "company_a" };
    next();
  });
  const capture = configuration.routes!.find(route => route.matcher === matcher)!;
  assert.ok(capture, "the selected real native mirror is registered");
  assert.equal(capture.middlewares![0], requireGlobalAdminContext);
  const securityChain = capture.middlewares!.filter(middleware =>
    middleware === requireGlobalAdminContext || (middleware as { policies?: unknown }).policies);
  assert.ok(securityChain.length);
  app.use(...securityChain as any[]);
  app.use((_req, res) => { effects++; res.json({ ok: true }); });
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.type === "unauthorized" ? 401 : err.type === "forbidden" ? 403 : 500).json({ type: err.type });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const user = sign({ actor_type: "user", actor_id: "global_merchant", auth_identity_id: "identity" }, secret);
  const customer = sign({ actor_type: "customer", actor_id: "buyer_a" }, secret);
  const requestPath = matcher.replace(":id", "resource_b");
  const method = capture.methods?.[0] ?? "POST";
  try {
      const url = `http://127.0.0.1:${address.port}${requestPath}`;
      for (const scenario of [
        { headers: { authorization: `Bearer ${user}` }, status: 200 },
        { headers: { authorization: `Bearer ${user}`, "x-test-delegated": "1" }, status: 403 },
        { headers: { authorization: `Bearer ${user}`, "x-test-late-scope": "1" }, status: 403 },
        { headers: { authorization: `Bearer ${user}`, "x-test-no-permissions": "1" }, status: 403 },
        { headers: { authorization: "Basic " + Buffer.from("sk_test:").toString("base64") }, status: 401 },
        { headers: { authorization: `Bearer ${customer}` }, status: 401 },
        { headers: {}, status: 401 },
      ] as { headers: Record<string, string>; status: number }[]) {
        const before = effects;
        const response = await fetch(url, { method, headers: scenario.headers });
        await response.arrayBuffer();
        assert.equal(response.status, scenario.status, `${requestPath}: ${JSON.stringify(scenario.headers)}`);
        assert.equal(effects - before, scenario.status === 200 ? 1 : 0, "refusal must precede effects");
      }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test("every native Admin mirror and imported Admin validation chain starts with the global guard and preserves its native sequence", () => {
  const orders = adminOrderRoutesMiddlewares
    .filter(route => typeof route.matcher === "string" && route.matcher.startsWith("/admin/orders/:id") && !route.matcher.includes("/transfer"))
    .map(route => ({ ...route, matcher: String(route.matcher).replace("/admin/orders", "/admin/b2b/orders") }));
  for (const original of [...orders, ...companyDraftOrderMiddlewares, ...buyerRouteMiddlewares, ...buyerCandidateMiddlewares, ...companyOrderListMiddlewares]) {
    const mirrored = configuration.routes!.find(route =>
      route.matcher === original.matcher &&
      String(route.methods ?? []) === String(original.method ?? []) &&
      (original.middlewares ?? []).every(middleware => route.middlewares?.includes(middleware)));
    assert.ok(mirrored, String(original.matcher));
    assert.equal(mirrored.middlewares![0], requireGlobalAdminContext, String(original.matcher));
    assert.deepEqual(mirrored.middlewares!.slice(1), original.middlewares, String(original.matcher));
  }
});

 test("negotiation native mirrors refuse ancestor scopes before native policies", () => {
   assert.ok(nativeNegotiationMiddlewares.length > 0);
   for (const route of nativeNegotiationMiddlewares) {
     assert.equal(route.middlewares[0], requireGlobalAdminContext, String(route.matcher));
     const scoped = { auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { scope: { type: "company", id: "other" } } };
     const original = MedusaModule.isInstalled;
     MedusaModule.isInstalled = () => true;
     try { assert.throws(() => requireGlobalAdminContext(scoped as any, {} as any, () => { throw new Error("must not advance"); }), /unscoped RBAC context/); }
     finally { MedusaModule.isInstalled = original; }
   }
 });
