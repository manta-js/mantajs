import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import path from "node:path";
import ts from "typescript";
import { Modules } from "@medusajs/framework/utils";
import * as importTypeScript from "../src/lib/company-return-lock";

const requireHere = createRequire(__filename);
const nativePath =
  "@medusajs/medusa/api/admin/returns/[id]/dismiss-items/[action_id]/route";

function loadHandler(source: string, imports: Record<string, unknown>) {
  const exports: Record<string, any> = {};
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: (name: string) => {
        if (!(name in imports))
          throw new Error(`Unexpected handler dependency ${name}`);
        return imports[name];
      },
    },
  );
  return exports;
}

test("deleting a dismissed receive item returns the receive-action preview on pristine Medusa", async () => {
  const events: string[] = [];
  let locked = false;
  let owner: string | undefined;
  const locking = {
    acquire: async (key: string, options: { ownerId: string; expire: number }) => {
      assert.equal(key, importTypeScript.companyReturnLockKey("return_company"));
      assert.equal(options.expire, importTypeScript.COMPANY_RETURN_LOCK_EXPIRE);
      assert.match(options.ownerId, /^b2b-return:/);
      assert.equal(locked, false);
      owner = options.ownerId;
      locked = true;
      events.push("acquire");
    },
    release: async (key: string, options: { ownerId: string }) => {
      assert.equal(key, importTypeScript.companyReturnLockKey("return_company"));
      assert.equal(options.ownerId, owner);
      assert.equal(locked, true);
      events.push("release");
      locked = false;
    },
  };
  const workflows = {
    removeItemReturnActionWorkflow: () => ({
      run: async () => ({ result: { action: "request-action-removed" } }),
    }),
    removeItemReceiveReturnActionWorkflow: () => ({
      run: async ({ input }: any) => {
        assert.equal(locked, true);
        events.push("receive-handler");
        assert.equal(input.return_id, "return_company");
        assert.equal(input.action_id, "receive_action");
        return { result: { action: "receive-action-removed" } };
      },
    }),
    updateReceiveItemReturnRequestWorkflow: () => ({
      run: async ({ input }: any) => {
        assert.equal(locked, true);
        events.push("native-post-handler");
        assert.equal(input.return_id, "return_company");
        assert.equal(input.action_id, "receive_action");
        assert.equal(input.data.quantity, 1);
        return { result: { action: "receive-action-updated" } };
      },
    }),
  };
  const utils = {
    ContainerRegistrationKeys: { REMOTE_QUERY: "remoteQuery" },
    remoteQueryObjectFromString: (x: any) => x,
  };
  const native = loadHandler(
    readFileSync(requireHere.resolve(nativePath), "utf8"),
    {
      "@medusajs/core-flows": workflows,
      "@medusajs/framework/utils": utils,
    },
  );
  const handler = loadHandler(
    readFileSync(
      path.join(
        __dirname,
        "../src/api/admin/b2b/returns/[id]/dismiss-items/[action_id]/route.ts",
      ),
      "utf8",
    ),
    {
      [nativePath]: native,
      "@medusajs/medusa/core-flows": workflows,
      "@medusajs/framework/utils": utils,
      "../../../../../../../lib/company-return-lock": importTypeScript,
    },
  );
  let response: any;
  const request = {
    params: { id: "return_company", action_id: "receive_action" },
    scope: {
      resolve: (name: string) => {
        if (name === Modules.LOCKING) return locking;
        if (name === utils.ContainerRegistrationKeys.REMOTE_QUERY)
          return async () => {
            assert.equal(locked, true);
            events.push("query");
            return [{ id: "return_company" }];
          };
        throw new Error(`Unexpected scoped dependency ${name}`);
      },
    },
    filterableFields: {},
    queryConfig: { fields: ["id"] },
    validatedBody: { quantity: 1 },
  };
  const result = {
    json: (body: any) => {
      assert.equal(locked, true);
      events.push("json");
      response = body;
    },
  };
  await handler.DELETE(request, result);
  assert.equal(response.order_preview.action, "receive-action-removed");
  assert.equal(response.return.id, "return_company");
  assert.deepEqual(events, ["acquire", "receive-handler", "query", "json", "release"]);
  assert.equal(locked, false);
  // POST now wraps the same native handler under the real lock. Prove native
  // delegation and payload preservation instead of obsolete function identity.
  assert.notEqual(handler.POST, native.POST);
  events.length = 0;
  await handler.POST(request, result);
  assert.equal(response.order_preview.action, "receive-action-updated");
  assert.equal(response.return.id, "return_company");
  assert.deepEqual(events, ["acquire", "native-post-handler", "query", "json", "release"]);
  assert.equal(locked, false);
});
