import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { pluralize } from "@medusajs/framework/utils";
import Service from "../src/modules/b2b-core/service";
import * as models from "../src/modules/b2b-core/models";

test("Query and existing Core consumers call the same Medusa methods", () => {
  const methods = Service.prototype as unknown as Record<string, unknown>;
  for (const [legacy, model] of Object.entries(models)) {
    assert.equal(model.name, "B2b" + legacy);
    for (const action of ["list", "listAndCount", "retrieve", "update", "create", "delete", "softDelete", "restore"]) {
      const suffix = action === "retrieve" ? legacy : pluralize(legacy);
      const native = methods[action + "B2b" + suffix];
      assert.equal(typeof native, "function", action + model.name);
      assert.equal(native, methods[action + suffix]);
    }
  }
});
