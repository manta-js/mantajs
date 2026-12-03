import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import path from "node:path";
import ts from "typescript";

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
  const workflows = {
    removeItemReturnActionWorkflow: () => ({
      run: async () => ({ result: { action: "request-action-removed" } }),
    }),
    removeItemReceiveReturnActionWorkflow: () => ({
      run: async ({ input }: any) => {
        assert.equal(input.return_id, "return_company");
        assert.equal(input.action_id, "receive_action");
        return { result: { action: "receive-action-removed" } };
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
    },
  );
  let response: any;
  await handler.DELETE(
    {
      params: { id: "return_company", action_id: "receive_action" },
      scope: { resolve: () => async () => [{ id: "return_company" }] },
      filterableFields: {},
      queryConfig: { fields: ["id"] },
    },
    {
      json: (body: any) => {
        response = body;
      },
    },
  );
  assert.equal(response.order_preview.action, "receive-action-removed");
  assert.equal(response.return.id, "return_company");
  assert.equal(handler.POST, native.POST);
});
