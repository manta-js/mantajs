import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import createB2bPolicies from "../src/migration-scripts/create-b2b-policies";

function fixture() {
  const policies: any[] = [
    {
      id: "existing",
      key: "b2b_company:read",
      resource: "b2b_company",
      operation: "read",
    },
  ];
  const created: string[] = [];
  const container = createMedusaContainer();
  container.register({
    rbac: asValue({
      listRbacPolicies: async () => policies,
      createRbacPolicies: async (rows: any[]) =>
        rows.map((row) => {
          assert.equal(
            policies.some((policy) => policy.key === row.key),
            false,
            `Duplicate ${row.key}`,
          );
          created.push(row.key);
          const policy = { id: `policy_${policies.length}`, ...row };
          policies.push(policy);
          return policy;
        }),
    }),
    logger: asValue({
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    }),
  });
  return { container, policies, created };
}

test("optional RBAC absence leaves ordinary plugin migration usable", async () => {
  await createB2bPolicies({ container: createMedusaContainer() } as any);
});

test("Company policy migration creates only missing CRUD policies and is repeatable", async () => {
  const f = fixture();
  await createB2bPolicies({ container: f.container } as any);
  assert.equal(f.policies.length, 8);
  assert.equal(f.created.length, 7);
  assert.equal(f.created.includes("b2b_company:read"), false);
  await createB2bPolicies({ container: f.container } as any);
  assert.equal(f.policies.length, 8);
  assert.equal(f.created.length, 7);
  assert.deepEqual(f.policies.map((policy) => policy.key).sort(), [
    "b2b_company:create",
    "b2b_company:delete",
    "b2b_company:read",
    "b2b_company:update",
    "b2b_company_group:create",
    "b2b_company_group:delete",
    "b2b_company_group:read",
    "b2b_company_group:update",
  ]);
});
