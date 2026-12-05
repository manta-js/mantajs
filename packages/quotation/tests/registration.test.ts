import test from "node:test";
import assert from "node:assert/strict";
import register from "../src/loaders/register";
test("facade activates only its origin on the provided shared engine", async () => {
  const engine = { negotiationFeatures: new Set<string>() };
  await register({ container: { resolve: () => engine } } as any);
  assert.deepEqual([...engine.negotiationFeatures], ["quotation"]);
  assert.throws(
    () => register({ container: { resolve: () => engine } } as any),
    /already registered/,
  );
});
