import "reflect-metadata";
import B2BCoreService from "../src/modules/b2b-core/service";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  commerceSettingsBody,
  readCommerceSettings,
  writeCommerceMode,
} from "../src/lib/commerce-settings";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";

function store(rows: any[] = []) {
  const calls: string[] = [];
  return {
    calls,
    rows,
    svc: {
      listCommerceSettings: async (filters: any) => {
        assert.deepEqual(filters, { scope: "store" });
        return rows.filter((row) => !row.deleted_at);
      },
      createCommerceSettings: async (input: any) => {
        calls.push(`create:${input.mode}`);
        const row = { id: "bcset_1", ...input };
        rows.push(row);
        return row;
      },
      updateCommerceSettings: async (input: any) => {
        calls.push(`update:${input.mode}`);
        Object.assign(rows.find((row) => row.id === input.id), input);
        return rows[0];
      },
    },
  };
}

test("Commerce mode is required in code and ignores legacy rows", async () => {
  const legacy = store([{ id: "old", mode: "mixed" }]);
  await assert.rejects(readCommerceSettings(legacy.svc as any), /commerce.mode/);
  assert.deepEqual(await readCommerceSettings({ ...legacy.svc, commerce: { mode: "b2b_only" } } as any), { mode: "b2b_only" });
  await assert.rejects(writeCommerceMode(legacy.svc as any, "mixed"), (error: any) => error.type === "conflict" && error.message === "configuration_managed_in_code");
  assert.deepEqual(legacy.calls, []);
});

test("Commerce settings body only accepts a known mode", () => {
  assert.ok(commerceSettingsBody.safeParse({ mode: "mixed" }).success);
  assert.ok(commerceSettingsBody.safeParse({ mode: "b2b_only" }).success);
  for (const input of [
    {},
    { mode: "b2c_only" },
    { mode: "mixed", scope: "other" },
    { mode: ["mixed"] },
  ])
    assert.equal(commerceSettingsBody.safeParse(input).success, false);
});

test("Commerce settings route requires merchant store permissions", async () => {
  // Native authorize() only records its policies when the RBAC module is installed.
  MedusaModule.isInstalled = () => true;
  const { default: middlewares } = await import("../src/api/middlewares.ts");
  const routes = (middlewares as any).routes as any[];
  // defineMiddlewares() normalizes `method` into `methods`.
  const policies = (method: string) =>
    routes
      .filter(
        (route) =>
          (route.methods ?? []).includes(method) &&
          (route.matcher instanceof RegExp
            ? route.matcher.test("/admin/b2b/settings/commerce")
            : route.matcher === "/admin/b2b/settings/commerce"),
      )
      .flatMap((route) => route.middlewares)
      .flatMap((middleware: any) => middleware.policies ?? []);
  assert.deepEqual(policies("GET"), [{ resource: "store", operation: "read" }]);
  assert.deepEqual(policies("POST"), [
    { resource: "store", operation: "update" },
  ]);
});

test("the generic workflow HTTP runner cannot run or continue the commerce settings workflow", () => {
  for (const url of [
    "/admin/workflows-executions/b2b-update-commerce-settings/run",
    "/admin/workflows-executions/B2B-UPDATE-COMMERCE-SETTINGS/steps/success",
  ]) {
    let nextCalled = false;
    assert.throws(
      () =>
        guardCoreWorkflowMutation({ originalUrl: url } as any, {} as any, () => {
          nextCalled = true;
        }),
      /dedicated B2B/,
      url,
    );
    assert.equal(nextCalled, false);
  }
});

test("Core requires explicit instance commerce options and freezes its own copy", async () => {
 for (const options of [undefined,{}, {commerce:{mode:"invalid"}}])
  assert.throws(()=>new B2BCoreService({},options),/commerce.mode/);
 const options:any={commerce:{mode:"b2b_only"}}; const service=new B2BCoreService({},options);
 options.commerce.mode="mixed";
 assert.deepEqual(await readCommerceSettings(service),{mode:"b2b_only"});
 assert.equal(Object.isFrozen(service.commerce),true);
});
