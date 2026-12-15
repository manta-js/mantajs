import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { MedusaModule } from "@medusajs/framework/modules-sdk";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const workflows: Array<{ name: string; input: Record<string, unknown> }> = [];
const fakeWorkflows = Object.fromEntries([
  "openCompanyCreditAccountWorkflow", "updateCompanyCreditAccountWorkflow", "recordCompanyCreditTransactionWorkflow",
].map((name) => [name, () => ({ run: async ({ input }: any) => {
  workflows.push({ name, input });
  return { result: { id: input.id ?? "ccacc_created", transactions: [], balance: 15, replayed: false } };
} })]));

// Run actual handlers/helpers/policies, isolating only workflow registration and
// ledger storage. Native Core authorizeAdmin and native RBAC execute unchanged.
function load(relative: string): any {
  const file = resolve(root, relative);
  const module = { exports: {} as any };
  runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports: module.exports, module,
    require: (id: string) => {
      if (id.endsWith("workflows/steps")) return { creditService: (scope: any) => scope.resolve("company_credit") };
      if (id.endsWith("/workflows")) return fakeWorkflows;
      if (id.startsWith("@mantajs/core/")) return load(resolve(root, "../core/src", `${id.slice("@mantajs/core/".length)}.ts`));
      if (id.startsWith(".")) return load(resolve(dirname(file), `${id}.ts`));
      return require(id);
    },
  }, { filename: file });
  return module.exports;
}

const endpoints = [
  ["src/api/admin/company-credits/route.ts", "GET", "company_credit_account", "read", {}],
  ["src/api/admin/company-credits/route.ts", "POST", "company_credit_account", "create", { company_id: "company_fixture", currency_code: "eur" }],
  ["src/api/admin/company-credits/[id]/route.ts", "GET", "company_credit_account", "read", {}],
  ["src/api/admin/company-credits/[id]/route.ts", "POST", "company_credit_account", "update", { metadata: { reviewed: true } }],
  ["src/api/admin/company-credits/[id]/transactions/route.ts", "GET", "company_credit_account", "read", {}],
  ["src/api/admin/company-credits/[id]/transactions/route.ts", "POST", "company_credit_account", "update", { type: "credit", amount: 5, expected_balance: 10, idempotency_key: "synthetic-manual-key" }],
  ["src/api/admin/company-credits/settings/route.ts", "GET", "store", "read", {}],
  ["src/api/admin/company-credits/settings/route.ts", "POST", "store", "update", { enabled: true }],
] as const;

function request(body: unknown = {}) {
  const effects = { database: 0, responses: 0 };
  const service = {
    listAndCountCompanyCreditAccounts: async () => [[], 0],
    listCompanyCreditAccounts: async () => [{ id: "ccacc_url" }],
    listAndCountCompanyCreditTransactions: async () => [[], 0],
    heldAmounts: async () => new Map(),
    isFeatureEnabled: async () => true,
    setFeatureEnabled: async () => undefined,
  };
  const req: any = {
    method: "POST", originalUrl: "/admin/Company-Credits/ccacc_url", params: { id: "ccacc_url" }, query: {}, body,
    auth_context: { actor_type: "user", actor_id: "merchant_server" },
    rbac_context: { scope: null, role_ids: ["role_fixture"], permissions: ["*:*"] },
    scope: { resolve: (key: string) => {
      if (key !== "company_credit") throw new Error("native_role_resolution_failed");
      effects.database++; return service;
    } },
  };
  const res: any = { status: () => res, json: () => { effects.responses++; } };
  return { req, res, effects };
}

for (const [file, method, resource, operation, body] of endpoints) {
  test(`${method} ${file} refuses identity, scope and native role failures before ledger access`, async (t) => {
    t.mock.method(MedusaModule, "isInstalled", () => true);
    const handler = load(file)[method];
    for (const kind of ["anonymous", "customer", "api-key", "scoped", "no-role", "wrong-policy", "role-resolution-error"]) {
      const { req, res, effects } = request(body);
      workflows.length = 0;
      if (kind === "anonymous") delete req.auth_context;
      if (kind === "customer" || kind === "api-key") req.auth_context.actor_type = kind;
      if (kind === "scoped") req.rbac_context.scope = { type: "company", id: "company_other" };
      if (kind === "no-role") req.rbac_context.role_ids = [];
      if (kind === "wrong-policy") req.rbac_context.permissions = [`${resource}:${operation === "read" ? "update" : "read"}`];
      if (kind === "role-resolution-error") delete req.rbac_context.role_ids;
      await assert.rejects(() => handler(req, res), (error: any) => {
        if (kind === "role-resolution-error") return error.message === "native_role_resolution_failed";
        return error.type === (["anonymous", "customer", "api-key"].includes(kind) ? "unauthorized" : "forbidden");
      }, kind);
      assert.equal(effects.database, 0, kind);
      assert.equal(effects.responses, 0, kind);
      assert.equal(workflows.length, 0, kind);
    }
  });

  test(`${method} ${file} keeps its exact native ${resource}:${operation} permission`, async (t) => {
    t.mock.method(MedusaModule, "isInstalled", () => true);
    const { req, res, effects } = request(body);
    req.rbac_context.permissions = [`${resource}:${operation}`];
    if (method === "POST" && file.includes("/settings/")) {
      await assert.rejects(() => load(file)[method](req, res), /configuration_managed_in_code/);
      assert.equal(effects.responses, 0);
    } else {
      await load(file)[method](req, res);
      assert.equal(effects.responses, 1);
    }
  });
}

function routesFor(path: string, method: string) {
  return load("src/api/middlewares.ts").default.routes.filter((route: any) => {
    const methods = route.methods ?? route.method;
    if (methods && ![methods].flat().includes(method)) return false;
    const pathname = path.split("?")[0];
    return typeof route.matcher === "string"
      ? new RegExp(`^${route.matcher.replace(/:[^/]+/g, "[^/]+")}/?$`, "i").test(pathname)
      : route.matcher.test(pathname);
  });
}

for (const method of ["GET", "POST"]) {
  test(`mixed-case detail ${method} still has native CompanyCredit policy before DB`, async (t) => {
    t.mock.method(MedusaModule, "isInstalled", () => true);
    const routes = routesFor("/ADMIN/Company-Credits/ccacc_url", method);
    const guards = routes.flatMap((route: any) => route.middlewares).filter((fn: any) => fn.policies);
    assert.equal(guards.length, 1, "Express case-insensitive detail must be protected");
    const { req, res, effects } = request(); req.rbac_context.permissions = [];
    await assert.rejects(() => guards[0](req, res, () => assert.fail("unauthorized continuation")), /Insufficient permissions/);
    assert.equal(effects.database, 0);
  });
  test(`mixed-case Settings ${method} keeps only store policy, not account-id policy`, () => {
    const policies = routesFor("/admin/company-credits/Settings", method)
      .flatMap((route: any) => route.middlewares).flatMap((fn: any) => fn.policies ?? []);
    assert.deepEqual(JSON.parse(JSON.stringify(policies)), [{ resource: "store", operation: method === "GET" ? "read" : "update" }]);
  });
}

const privilegedIds = ["company-credit-open-account", "company-credit-update-account", "company-credit-manual-transaction", "company-credit-select-cart", "company-credit-remove-cart"];
// Medusa 2.23.1 has exactly these POST mutations, no separate cancel route.
for (const action of ["run", "steps/success", "steps/failure"]) {
  test(`native runner ${action} rejects the five exact IDs, encoded and mixed-case, before workflow engine`, async () => {
    for (const id of privilegedIds) for (const wireId of [id, id.toUpperCase(), `%63${id.slice(1)}`]) {
      const path = `/ADMIN/workflows-executions/${wireId}/${action}?probe=1`;
      const guards = routesFor(path, "POST").flatMap((route: any) => route.middlewares);
      assert.ok(guards.length, "plugin must register its own workflow HTTP boundary");
      const req: any = { method: "POST", originalUrl: path, params: { workflow_id: "untrusted_body_alias" }, body: { input: { created_by: "forged", customer_id: "another_customer" } } };
      await assert.rejects(async () => { for (const guard of guards) await guard(req, {}, () => assert.fail("engine reached")); }, (error: any) => error.type === "forbidden");
    }
  });
  test(`native runner ${action} allows exact nearby custom IDs and rejects malformed encoding`, async () => {
    for (const id of ["company-credit-merchant-custom", "company-credit-open-account-report", "company-credit-open-account%2Fcustom", "custom-workflow"]) {
      const path = `/admin/workflows-executions/${id}/${action}`; let advanced = 0;
      for (const route of routesFor(path, "POST")) for (const guard of route.middlewares)
        await guard({ method: "POST", originalUrl: path }, {}, () => { advanced++; });
      assert.equal(advanced, 1, "custom workflow must remain available");
    }
    const path = `/admin/workflows-executions/%ZZ/${action}`;
    const guards = routesFor(path, "POST").flatMap((route: any) => route.middlewares);
    await assert.rejects(async () => { for (const guard of guards) await guard({ originalUrl: path }, {}, () => assert.fail("malformed continuation")); }, (error: any) => error.type === "invalid_data");
  });
}

test("dedicated Admin workflows keep server actor/account identity and reject injected trusted inputs", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  for (const [file, method, _resource, _operation, body] of endpoints.filter((e) => e[1] === "POST" && !e[0].includes("settings"))) {
    const handler = load(file)[method]; const { req, res } = request(body);
    workflows.length = 0; await handler(req, res);
    assert.equal(workflows.length, 1);
    if (file.includes("[id]")) assert.equal(workflows[0].input[file.includes("transactions") ? "account_id" : "id"], "ccacc_url");
    if (!file.includes("[id]") || file.includes("transactions")) assert.equal(workflows[0].input.created_by, "merchant_server");
    for (const injected of ["created_by", "actor_id", "account_id"]) {
      workflows.length = 0; req.body = { ...body, [injected]: "forged_actor_or_account" };
      await assert.rejects(() => handler(req, res), (error: any) => error.type === "invalid_data");
      assert.equal(workflows.length, 0);
    }
  }
});


test("composition cannot be changed through the historical credit settings endpoint", async (t) => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const { req, res, effects } = request({ enabled: false });
  req.rbac_context.permissions = ["store:update"];
  await assert.rejects(() => load("src/api/admin/company-credits/settings/route.ts").POST(req, res), /configuration_managed_in_code/);
  assert.equal(effects.database, 0);
  assert.equal(effects.responses, 0);
});
