import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Execute the actual workflow handler; isolate workflow registration/decorators.
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../src/workflows/steps/index.ts", import.meta.url), "utf8");
const module = { exports: {} as Record<string, any> };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: module.exports,
  module,
  require: (id: string) => {
    if (id === "@medusajs/framework/utils" || id === "@mantajs/core/lib/context") return require(id);
    if (id === "@medusajs/framework/workflows-sdk") return { createStep: (_: string, handler: unknown) => handler, StepResponse: class { constructor(public result: unknown) {} } };
    return {};
  },
});
const validate = (input: unknown, container: unknown) => module.exports.assertCompanyExistsStep(input, { container });
test("account opening uses Core public retrieveCompany, never a graph Company alias", async () => {
  const calls: unknown[] = [];
  const container: any = { resolve: (key: string) => {
    calls.push(key);
    assert.equal(key, "b2b_core");
    return { retrieveCompany: async (id: string) => { calls.push(id); return { id, currency_code: "EUR" }; } };
  } };
  await validate({ company_id: "company_test", currency_code: "eur" }, container);
  assert.deepEqual(calls, ["b2b_core", "company_test"]);
});
test("missing Core company and currency mismatch refuse account opening", async () => {
  const input = { company_id: "company_test", currency_code: "eur" };
  const failure = new Error("native_company_not_found");
  await assert.rejects(() => validate(input, { resolve: () => ({ retrieveCompany: async () => { throw failure; } }) }), failure);
  for (const currency_code of [null, "", "usd"])
    await assert.rejects(() => validate(input, { resolve: () => ({ retrieveCompany: async () => ({ id: input.company_id, currency_code }) }) }), /must use its currency/);
});
