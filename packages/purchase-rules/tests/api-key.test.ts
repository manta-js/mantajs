import test from "node:test";
import assert from "node:assert/strict";
import type { MedusaContainer } from "@medusajs/framework/types";
import { writeMinimum, type WriteMinimumInput } from "../src/lib/runtime";
import { adminGetMinimum, adminSetMinimum } from "../src/lib/api";
const base: WriteMinimumInput = {
  scope: "shop",
  scope_id: "default",
  currency_code: "eur",
  amount: "100",
  expected_version: 0,
  reason: "Default wholesale minimum",
  request_key: "request_legacy",
  actor_id: "user_1",
};
function fixture() {
  const rows: Record<string, any>[] = [];
  const keys = new Map<string, Record<string, any>>([
    [
      "apk_secret",
      {
        id: "apk_secret",
        type: "secret",
        revoked_at: null,
        deleted_at: null,
        created_by: "user_creator",
        token: "NEVER_AUDIT_THIS_TOKEN",
      },
    ],
    [
      "apk_publishable",
      {
        id: "apk_publishable",
        type: "publishable",
        revoked_at: null,
        deleted_at: null,
      },
    ],
    [
      "apk_revoked",
      {
        id: "apk_revoked",
        type: "secret",
        revoked_at: new Date(0),
        deleted_at: null,
      },
    ],
    [
      "apk_expired",
      {
        id: "apk_expired",
        type: "secret",
        revoked_at: new Date(Date.now() - 1000),
        deleted_at: null,
      },
    ],
    [
      "apk_scheduled",
      {
        id: "apk_scheduled",
        type: "secret",
        revoked_at: new Date(Date.now() + 60000),
        deleted_at: null,
      },
    ],
    [
      "apk_deleted",
      {
        id: "apk_deleted",
        type: "secret",
        revoked_at: null,
        deleted_at: new Date(0),
      },
    ],
    [
      "shared_actor",
      {
        id: "shared_actor",
        type: "secret",
        revoked_at: null,
        deleted_at: null,
      },
    ],
  ]);
  const service = {
    listPurchaseRulesSettings: async () => [],
    listPurchaseMinimumVersions: async (filters: any) =>
      rows
        .filter((row) =>
          Object.entries(filters).every(([k, v]) => row[k] === v),
        )
        .sort((a, b) => b.version - a.version)
        .slice(0, 1),
    listAndCountPurchaseMinimumVersions: async () => [rows, rows.length],
    createPurchaseMinimumVersions: async (row: any) => {
      const saved = { ...row, id: "pminv_" + (rows.length + 1) };
      rows.push(saved);
      return saved;
    },
  };
  const container = {
    resolve: (name: string) => {
      if (name === "purchase_rules") return service;
      if (name === "user")
        return {
          retrieveUser: async (id: string) => {
            if (!["user_1", "shared_actor"].includes(id))
              throw new Error("No user");
            return { id };
          },
        };
      if (name === "api_key")
        return {
          retrieveApiKey: async (id: string) => {
            const key = keys.get(id);
            if (!key) throw new Error("No key");
            return key;
          },
        };
      throw new Error("Unexpected dependency " + name);
    },
  } as unknown as MedusaContainer;
  return { container, rows, keys };
}
const response = () => ({ setHeader: () => {}, json: () => {} });
test("native secret API key can append an audited minimum without impersonating its creator", async () => {
  const { container, rows } = fixture();
  const row = await writeMinimum(container, {
    ...base,
    actor_id: "apk_secret",
    actor_type: "api-key",
  } as any);
  assert.equal(row.actor_id, "apk_secret");
  assert.equal(row.actor_type, "api-key");
  assert.equal(row.version, 1);
  assert.doesNotMatch(
    JSON.stringify(rows),
    /NEVER_AUDIT_THIS_TOKEN|user_creator/,
  );
  assert.equal(
    (
      await writeMinimum(container, {
        ...base,
        actor_id: "apk_secret",
        actor_type: "api-key",
      } as any)
    ).id,
    row.id,
  );
});
test("publishable, revoked, expired, deleted, missing and invalid-date keys are refused", async () => {
  const { container, keys } = fixture();
  keys.set("apk_invalid_date", {
    id: "apk_invalid_date",
    type: "secret",
    revoked_at: "invalid",
    deleted_at: null,
  });
  for (const id of [
    "apk_publishable",
    "apk_revoked",
    "apk_expired",
    "apk_deleted",
    "apk_missing",
    "apk_invalid_date",
  ])
    await assert.rejects(() =>
      writeMinimum(container, {
        ...base,
        actor_id: id,
        actor_type: "api-key",
      } as any),
    );
});
test("future native revocation is still valid until its scheduled expiration", async () => {
  const { container } = fixture();
  const row = await writeMinimum(container, {
    ...base,
    actor_id: "apk_scheduled",
    actor_type: "api-key",
  } as any);
  assert.equal(row.actor_type, "api-key");
});
test("historical User retries keep their original fingerprint with an optional explicit type", async () => {
  const { container, rows } = fixture();
  // Captured canonical fingerprint of the pre-actor_type contract, not recomputed by the implementation.
  rows.push({
    ...base,
    id: "pminv_legacy",
    amount: "100",
    version: 1,
    company_id: null,
    fingerprint:
      "8e444bf197cefbe02d52c03c3d9e31830ece962a5b4c9bf4ffac3e8865aaa144",
  });
  assert.equal((await writeMinimum(container, base)).id, "pminv_legacy");
  assert.equal(
    (await writeMinimum(container, { ...base, actor_type: "user" } as any)).id,
    "pminv_legacy",
  );
  assert.equal(rows.length, 1);
});
test("User and API-key identities cannot reuse the same request even if IDs coincide", async () => {
  const { container } = fixture();
  await writeMinimum(container, { ...base, actor_id: "shared_actor" });
  await assert.rejects(
    () =>
      writeMinimum(container, {
        ...base,
        actor_id: "shared_actor",
        actor_type: "api-key",
      } as any),
    /different input/,
  );
});
test("Admin reads accept a verified native API-key auth context and reject publishable or revoked keys", async () => {
  const { container } = fixture();
  const query = { scope: "shop", scope_id: "default", currency_code: "eur" };
  await adminGetMinimum(
    {
      scope: container,
      query,
      auth_context: { actor_type: "api-key", actor_id: "apk_secret" },
    } as any,
    response() as any,
  );
  for (const id of ["apk_publishable", "apk_revoked"])
    await assert.rejects(() =>
      adminGetMinimum(
        {
          scope: container,
          query,
          auth_context: { actor_type: "api-key", actor_id: id },
        } as any,
        response() as any,
      ),
    );
});
test("the Admin body cannot spoof actor id or actor type", async () => {
  const { container } = fixture();
  const { actor_id, ...body } = base;
  for (const extra of [{ actor_id: "apk_secret" }, { actor_type: "api-key" }])
    await assert.rejects(() =>
      adminSetMinimum(
        {
          scope: container,
          auth_context: { actor_type: "user", actor_id },
          body: { ...body, ...extra },
        } as any,
        {} as any,
      ),
    );
});

test("actor type is explicit for keys and unsupported actor types never gain merchant access", async () => {
  const { container } = fixture();
  await assert.rejects(
    () => writeMinimum(container, { ...base, actor_id: "apk_secret" }),
    /merchant User/,
  );
  for (const actor_type of ["customer", "system", "api_key", "publishable"])
    await assert.rejects(
      () => writeMinimum(container, { ...base, actor_type } as any),
      /Unsupported/,
    );
  await assert.rejects(
    () => writeMinimum(container, { ...base, actor_id: 123 } as any),
    /authenticated merchant/,
  );
});

test("revocation blocks even an otherwise identical idempotent replay", async () => {
  const { container, keys, rows } = fixture();
  const input = {
    ...base,
    actor_id: "apk_secret",
    actor_type: "api-key" as const,
  };
  await writeMinimum(container, input);
  keys.get("apk_secret")!.revoked_at = new Date(0);
  await assert.rejects(
    () => writeMinimum(container, input),
    /active native secret/,
  );
  assert.equal(rows.length, 1);
});
