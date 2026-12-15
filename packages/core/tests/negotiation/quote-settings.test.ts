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

test("quote defaults apply only to missing configuration, ignoring legacy disabled flags", async () => {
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
    merchant_initiated: true,
    customer_initiated: true,
  });
});

test("legacy lookup errors are irrelevant and writes are refused", async () => {
 let writes = 0;
 const module = { listQuoteSettings: async () => { throw Error("legacy database unused"); }, createQuoteSettings: async () => { writes++; } };
 assert.deepEqual(await getQuoteSettings(scopeFor(module)), { merchant_initiated:true, customer_initiated:true });
 await assert.rejects(quoteSettings({method:"POST",body:{merchant_initiated:false,customer_initiated:false},scope:scopeFor(module)} as any,{json:(x:any)=>x} as any), (error:any)=>error.type === "conflict" && error.message === "configuration_managed_in_code");
 assert.equal(writes,0);
});
