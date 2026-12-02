import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCompanyOrderContact } from "../src/lib/order-contact";

test("transaction email updates the native Order, leaving Customer services untouched", async () => {
  const writes: unknown[] = [];
  const container = {
    resolve(name: string) {
      assert.equal(name, "order");
      return {
        async updateOrders(...args: unknown[]) {
          writes.push(args);
        },
      };
    },
  } as any;
  assert.equal(
    await applyCompanyOrderContact(
      container,
      { id: "order", email: "buyer@example.test" },
      "receiving@example.test",
    ),
    "receiving@example.test",
  );
  assert.deepEqual(writes, [["order", { email: "receiving@example.test" }]]);
  await applyCompanyOrderContact(
    container,
    { id: "order", email: "receiving@example.test" },
    "receiving@example.test",
  );
  assert.equal(
    writes.length,
    1,
    "replay with persisted contact does not rewrite it",
  );
});

test("Order contact persistence failures propagate before an attribution snapshot is attached", async () => {
  const container = {
    resolve: () => ({
      updateOrders: async () => {
        throw new Error("persistence failed");
      },
    }),
  } as any;
  await assert.rejects(
    applyCompanyOrderContact(
      container,
      { id: "order" },
      "receiving@example.test",
    ),
    /persistence failed/,
  );
});

test("other trusted native callers retain their supplied Order contact", async () => {
  const container = {
    resolve: () => {
      throw new Error("no write expected");
    },
  } as any;
  assert.equal(
    await applyCompanyOrderContact(
      container,
      { id: "order", email: "existing@example.test" },
      undefined,
    ),
    "existing@example.test",
  );
});
