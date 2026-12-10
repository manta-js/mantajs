import assert from "node:assert/strict"
import test from "node:test"
import { enabledFlag, mantaPlugins } from "../src/lib/manta-plugins.ts"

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
