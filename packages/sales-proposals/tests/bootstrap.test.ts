import register from "../src/loaders/register";
import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { container } from "@medusajs/framework";
import { asValue } from "@medusajs/framework/awilix";
import { WorkflowLoader } from "@medusajs/framework/workflows";
import { assertNegotiationOrigin } from "@mantajs/core/negotiation";

test("native plugin discovery activates sales-proposals without an API read", async () => {
  const negotiationFeatures = new Set();
  container.register({
    logger: asValue({ info() {}, debug() {} }),
    b2b_proposition_management: asValue({ negotiationFeatures }),
  });
  const loader = new WorkflowLoader(resolve(__dirname, "../src/workflows"), container);
  await loader.load();
  assert.deepEqual([...negotiationFeatures], ["sales-proposals"]);
  assert.doesNotThrow(() => assertNegotiationOrigin(container, "merchant"));
  await loader.load();
  assert.deepEqual([...negotiationFeatures], ["sales-proposals"]);
});

// The function called at workflow import must throw synchronously, not leave an
// unhandled rejected Promise while Medusa continues to serve requests.
test("bootstrap fails synchronously when prerequisites cannot resolve", async () => {
  assert.throws(() => register({ container: { resolve() { throw new Error("module unavailable"); } } } as any), /module unavailable/);
  assert.throws(() => register({ container: { resolve() { return {}; } } } as any), /feature registration/);
});
