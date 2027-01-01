import assert from "node:assert/strict"
import test from "node:test"
import { starterCapabilities, readExtensionCapabilities } from "../src/lib/starter-capabilities.ts"

function read(features = [], capabilities) {
  const scope = {
    hasRegistration: key => key === "b2b_draft_owner" && !!capabilities,
    resolve: key => {
      if (key === "b2b_core") return { extensions: { list: () => features.map(feature => ({ feature })) } }
      assert.equal(key, "b2b_draft_owner")
      return { id: "sales-proposals", capabilities }
    },
  }
  return starterCapabilities(scope, "mixed", { extensions: readExtensionCapabilities })
}

test("Core alone exposes no commercial facade", async () => {
  assert.deepEqual(await read(), { version: 1, mode: "mixed", core: true, extensions: {} })
})
test("disabling initiation preserves access to prior requests", async () => {
  const { extensions } = await read([{ key: "approvals", isEnabled: async () => false }])
  assert.deepEqual(extensions.approvals, { installed: true, read: true, canInitiate: false, enabled: false })
})
test("draft owner flags remain independent", async () => {
  for (const quote of [true, false]) {
    const { extensions } = await read([], async () => ({ quote, merchant: !quote }))
    assert.deepEqual(extensions["sales-proposals"], { installed: true, read: true, quote, merchant: !quote })
  }
})
test("runtime failures are not reported as absent plugins", async () => {
  await assert.rejects(read([{ key: "approvals", isEnabled() { throw Error("engine unavailable") } }]), /engine unavailable/)
  await assert.rejects(read([], async () => { throw Error("database unavailable") }), /database unavailable/)
})
test("invalid capability values fail closed", async () => {
  await assert.rejects(read([{ key: "approvals", isEnabled: async () => "false" }]), /capabilit/i)
  await assert.rejects(read([], async () => ({ quote: "false" })), /capabilit/i)
})
