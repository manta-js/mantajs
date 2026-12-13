import assert from "node:assert/strict"
import test from "node:test"
import { bankTransferModules, enabledFlag, mantaPlugins } from "../src/lib/manta-plugins.ts"

test("Core is the default and optional facade registration is independent", () => {
  assert.deepEqual(mantaPlugins({}).map(plugin => plugin.resolve), ["@mantajs/core"])
  for (const [composition, quotation, sales] of [["core", false, false], ["quotation", true, false], ["sales", false, true], ["all", true, true]]) {
    assert.deepEqual(mantaPlugins({ MANTA_COMPOSITION: composition }).map(plugin => plugin.resolve), [
      "@mantajs/core",
      ...(quotation ? ["@mantajs/quotation"] : []),
      ...(sales ? ["@mantajs/sales-proposals"] : []),
    ])
  }
  assert.throws(() => mantaPlugins({ MANTA_COMPOSITION: "invalid" }), /MANTA_COMPOSITION/)
})

test("plugin and Dashboard flags reject ambiguous values", () => {
  assert.equal(enabledFlag("MANTA_DASHBOARD", undefined), false)
  assert.equal(enabledFlag("MANTA_DASHBOARD", "false"), false)
  assert.equal(enabledFlag("MANTA_DASHBOARD", "true"), true)
  for (const value of ["", "1", "0", "yes", "TRUE"])
    assert.throws(() => enabledFlag("MANTA_DASHBOARD", value), /true or false/)
})

test("optional extensions are registered only when their flag is true", () => {
  const credit = { id: "company-credit" }, bank = { id: "bank-transfer" }
  const loaded = []
  const load = id => {
    loaded.push(id)
    return { "@mantajs/company-credit/workflows": { companyCreditExtension: credit }, "@mantajs/bank-transfer/lib/extension": { bankTransferExtension: bank } }[id]
  }
  assert.deepEqual(mantaPlugins({}, load)[0].options.extensions, [])
  assert.deepEqual(loaded, [])
  const plugins = mantaPlugins({ MANTA_PURCHASE_RULES: "true", MANTA_COMPANY_CREDIT: "true", MANTA_BANK_TRANSFER: "true" }, load)
  assert.deepEqual(plugins.map(plugin => plugin.resolve), ["@mantajs/core", "@mantajs/purchase-rules", "@mantajs/company-credit", "@mantajs/bank-transfer"])
  // Purchase rules registers itself at bootstrap: never passed twice to Core.
  assert.deepEqual(plugins[0].options.extensions, [credit, bank])
  assert.throws(() => mantaPlugins({ MANTA_BANK_TRANSFER: "true" }, () => ({})), /does not export bankTransferExtension/)
  assert.throws(() => mantaPlugins({ MANTA_COMPANY_CREDIT: "yes" }, load), /true or false/)
})

test("Bank modules follow the Bank flag", () => {
  assert.deepEqual(bankTransferModules({}), [])
  const modules = bankTransferModules({ MANTA_BANK_TRANSFER: "true", BANK_TRANSFER_INSTRUCTIONS: "IBAN" })
  assert.equal(modules[0].resolve, "@mantajs/bank-transfer/modules/bank-transfer")
  assert.deepEqual(modules[1].options.providers[0].options, { instructions: "IBAN" })
  assert.equal(modules[1].options.providers[0].id, "bank")
})

test("omitting Bank never imports it or registers its provider while other extensions remain usable", () => {
  const credit = { id: "mantajs.company-credit" };
  const loaded = [];
  const plugins = mantaPlugins({ MANTA_COMPOSITION: "all", MANTA_PURCHASE_RULES: "true", MANTA_COMPANY_CREDIT: "true", MANTA_BANK_TRANSFER: "false" }, id => {
    loaded.push(id);
    if (id !== "@mantajs/company-credit/workflows") throw new Error("An omitted package was imported");
    return { companyCreditExtension: credit };
  });
  assert.deepEqual(plugins.map(plugin => plugin.resolve), ["@mantajs/core", "@mantajs/quotation", "@mantajs/sales-proposals", "@mantajs/purchase-rules", "@mantajs/company-credit"]);
  assert.deepEqual(plugins[0].options.extensions, [credit]);
  assert.deepEqual(loaded, ["@mantajs/company-credit/workflows"]);
  assert.deepEqual(bankTransferModules({ MANTA_BANK_TRANSFER: "false" }), []);
  assert.deepEqual(mantaPlugins({ MANTA_COMPOSITION: "core" }, () => { throw new Error("Optional package is physically absent"); }).map(plugin => plugin.resolve), ["@mantajs/core"]);
});

test('Documents is an explicitly registered generic plugin, never a Core checkout extension',()=>{
 const plugins=mantaPlugins({MANTA_DOCUMENTS:'true'})
 const document=plugins.find(plugin=>plugin.resolve==='@mantajs/documents')
 assert.ok(document)
 assert.equal(document.options.private_storage_verified,true)
 assert.equal(document.options.private_download_links,false)
 assert.deepEqual(plugins[0].options.extensions,[])
 assert.ok(!mantaPlugins({MANTA_DOCUMENTS:'false'}).some(plugin=>plugin.resolve==='@mantajs/documents'))
 assert.throws(()=>mantaPlugins({MANTA_DOCUMENTS:'yes'}),/true or false/)
})
