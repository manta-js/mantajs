import assert from "node:assert/strict";
import test from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import { getQuoteSettings, quoteSettings } from "../../src/negotiation/lib/quote-settings.ts";

const scopeFor = (module: any) => ({
  resolve: (key: string) =>
    key === "locking"
      ? { execute: async (_key: string, fn: () => any) => fn() }
      : {
          negotiationFeatures: new Set(["quotation", "sales-proposals"]),
          ...module,
        },
});

test("quote defaults apply only to missing configuration, preserving explicit disabled flags", async () => {
  const missing = new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "Missing settings",
  );
  const module: any = {
    retrieveQuoteSettings: async () => {
      throw missing;
    },
    listQuoteSettings: async () => [],
  };
  assert.deepEqual(await getQuoteSettings(scopeFor(module)), {
    merchant_initiated: true,
    customer_initiated: true,
  });
  const disabled = {
    id: "default",
    merchant_initiated: false,
    customer_initiated: true,
  };
  module.retrieveQuoteSettings = async () => disabled;
  module.listQuoteSettings = async () => [disabled];
  assert.deepEqual(await getQuoteSettings(scopeFor(module)), {
    merchant_initiated: false,
    customer_initiated: true,
  });
});

test("lookup failure cannot enable quote initiation or insert replacement settings", async () => {
  const failure = new Error("Database lookup unavailable");
  let writes = 0;
  const module = {
    retrieveQuoteSettings: async () => {
      throw failure;
    },
    listQuoteSettings: async () => {
      throw failure;
    },
    createQuoteSettings: async () => {
      writes++;
    },
    updateQuoteSettings: async () => {
      writes++;
    },
  };
  const scope = scopeFor(module);
  await assert.rejects(getQuoteSettings(scope), (error) => error === failure);
  await assert.rejects(
    quoteSettings(
      {
        method: "POST",
        body: { merchant_initiated: true, customer_initiated: false },
        scope,
      } as any,
      { json: (data: any) => data } as any,
    ),
    (error) => error === failure,
  );
  assert.equal(writes, 0);
});
