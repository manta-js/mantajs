import test from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "../src/api/admin/b2b/purchase-rules/settings/route";
import middlewares from "../src/api/middlewares";
import { adminGetMinimum } from "../src/lib/api";
import { writeMinimum } from "../src/lib/runtime";
import { purchaseRulesExtension } from "../src/extensions";
function fixture() {
  const apiKey = {
    id: "apk_valid",
    type: "secret",
    revoked_at: null as Date | null,
    deleted_at: null,
  };
  let setting: { id: string; enabled: boolean } | undefined;
  const history = [
    {
      id: "pminv_a",
      policy_key: "shop:default:eur",
      scope: "shop",
      scope_id: "default",
      currency_code: "eur",
      amount: "100",
      version: 1,
      reason: "Original merchant decision",
      actor_id: "user_a",
      actor_type: "user",
    },
  ];
  const svc = {
    listPurchaseRulesSettings: async () => (setting ? [setting] : []),
    createPurchaseRulesSettings: async (row: typeof setting) => {
      setting = row;
      return row;
    },
    updatePurchaseRulesSettings: async (row: typeof setting) => {
      setting = row;
      return row;
    },
    listPurchaseMinimumVersions: async () => history,
    listAndCountPurchaseMinimumVersions: async () => [history, history.length],
  };
  const scope = {
    resolve(key: string) {
      if (key === "purchase_rules") return svc;
      if (key === "api_key")
        return {
          retrieveApiKey: async (id: string) => {
            if (id !== apiKey.id) throw new Error("Key missing");
            return apiKey;
          },
        };
      if (key === "user")
        return {
          retrieveUser: async (id: string) => {
            if (id !== "user_a") throw new Error("not merchant");
            return { id };
          },
        };
      throw new Error(key);
    },
  };
  const req = {
    scope,
    auth_context: { actor_type: "user", actor_id: "user_a" },
    body: { enabled: false },
    query: { scope: "shop", scope_id: "default", currency_code: "eur" },
  } as any;
  const response = () => ({
    body: undefined as any,
    headers: {} as Record<string, string>,
    setHeader(key: string, value: string) {
      this.headers[key] = value;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  });
  return { req, response, history, apiKey };
}
test("settings endpoint persists disabled state and enabling is allowed while disabled", async () => {
  const { req, response } = fixture();
  const initial = response();
  await GET(req, initial as any);
  assert.deepEqual(initial.body, { enabled: true });
  assert.equal(initial.headers["Cache-Control"], "private, no-store");
  const disabled = response();
  await POST(req, disabled as any);
  assert.deepEqual(disabled.body, { enabled: false });
  const after = response();
  await GET(req, after as any);
  assert.equal(after.body.enabled, false);
  req.body = { enabled: true };
  const enabled = response();
  await POST(req, enabled as any);
  assert.equal(enabled.body.enabled, true);
});
test("strict settings bodies reject coercion, actor spoofing and unknown fields without mutation", async () => {
  const { req, response } = fixture();
  for (const body of [
    null,
    [],
    {},
    { enabled: "false" },
    { enabled: 0 },
    { enabled: false, actor_id: "user_a" },
    { enabled: true, extra: true },
  ]) {
    req.body = body;
    await assert.rejects(() => POST(req, response() as any));
    const current = response();
    await GET(req, current as any);
    assert.equal(current.body.enabled, true);
  }
});
test("settings reads and writes revalidate authenticated merchant identity", async () => {
  const { req, response } = fixture();
  for (const auth of [
    undefined,
    { actor_type: "customer", actor_id: "user_a" },
    { actor_type: "user", actor_id: "customer_a" },
  ]) {
    req.auth_context = auth;
    await assert.rejects(() => GET(req, response() as any));
    await assert.rejects(() => POST(req, response() as any));
  }
});
test("disabled feature keeps history readable, neutralizes validation and refuses new policy writes", async () => {
  const { req, response, history } = fixture();
  await POST(req, response() as any);
  const read = response();
  await adminGetMinimum(req, read as any);
  assert.equal(read.body.enabled, false);
  assert.equal(read.body.history[0].reason, "Original merchant decision");
  assert.equal(history.length, 1);
  await purchaseRulesExtension().validatePurchase!(
    { operation: "cart.complete", commerce_type: "b2b" } as any,
    { container: req.scope },
  );
  await assert.rejects(
    () =>
      writeMinimum(req.scope, {
        scope: "shop",
        scope_id: "default",
        currency_code: "eur",
        amount: "1",
        expected_version: 1,
        reason: "Disabled change",
        request_key: "disabled_change",
        actor_id: "user_a",
      }),
    /disabled/,
  );
});
test("settings routes carry native store read/update policy after native authentication", () => {
  for (const [method, operation] of [
    ["GET", "read"],
    ["POST", "update"],
  ]) {
    const route = middlewares.routes?.find(
      (route) =>
        route.matcher === "/admin/b2b/purchase-rules/settings" &&
        (route as any).methods?.includes(method),
    );
    assert(route, "Settings middleware absent");
    assert.equal(route.middlewares?.length, 2);
    assert.deepEqual((route.middlewares?.[1] as any).policies, [
      { resource: "store", operation },
    ]);
  }
});

test("native secret-key identity works and revocation immediately blocks settings", async () => {
  const { req, response, apiKey } = fixture();
  req.auth_context = { actor_type: "api-key", actor_id: "apk_valid" };
  await POST(req, response() as any);
  const read = response();
  await GET(req, read as any);
  assert.equal(read.body.enabled, false);
  apiKey.revoked_at = new Date(0);
  await assert.rejects(
    () => GET(req, response() as any),
    /active native secret/,
  );
  await assert.rejects(
    () => POST(req, response() as any),
    /active native secret/,
  );
});
