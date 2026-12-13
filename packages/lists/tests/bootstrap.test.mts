import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { container } from "@medusajs/framework";
import { asValue } from "@medusajs/framework/awilix";
import { WorkflowLoader } from "@medusajs/framework/workflows";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";

test("native workflow discovery registers Lists before an API read", async () => {
  const extensions = new B2BExtensionRegistry();
  container.register({
    logger: asValue({ info() {}, debug() {} }),
    b2b_core: asValue({ extensions }),
    lists: asValue({}),
  });
  const loader = new WorkflowLoader(resolve(import.meta.dirname, "../src/workflows"), container);
  await loader.load();
  assert.deepEqual(extensions.list().map(({ id }) => id), ["lists"]);
  await loader.load();
  assert.equal(extensions.list().length, 1);
});
