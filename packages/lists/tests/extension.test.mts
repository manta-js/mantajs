import { test } from "node:test";
import assert from "node:assert/strict";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";
import { listsExtension } from "../src/extensions";
test("installed Lists extension registers against the real public Core contract", () => {
  const registry = new B2BExtensionRegistry();
  assert.doesNotThrow(() => registry.register(listsExtension()));
  assert.equal(registry.list()[0].feature?.key, "lists");
});
