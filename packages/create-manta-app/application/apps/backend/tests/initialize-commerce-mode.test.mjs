import assert from "node:assert/strict"
import test from "node:test"
import { initializeStarterCommerceMode } from "../src/lib/initialize-commerce-mode.ts"

function fixture(initial = null) {
  let row = initial
  const calls = []
  const service = {
    listCommerceSettings: async (filter, options) => {
      assert.deepEqual(filter, { scope: "store" })
      assert.deepEqual(options, { take: 1 })
      return row ? [row] : []
    },
    createCommerceSettings: async data => { calls.push(["create", data]); row = { id: "setting_1", ...data } },
    updateCommerceSettings: async data => { calls.push(["update", data]); row = { ...row, ...data } },
  }
  const write = async (target, mode) => {
    const [existing] = await target.listCommerceSettings({ scope: "store" }, { take: 1 })
    if (existing) await target.updateCommerceSettings({ id: existing.id, mode })
    else await target.createCommerceSettings({ scope: "store", mode })
  }
  return { service, write, calls, get: () => row, replace: value => { row = value } }
}

test("new B2B demo initialises the persistent Admin presentation once", async () => {
  const f = fixture()
  const result = await initializeStarterCommerceMode(f.service, "b2b_only", f.write)
  assert.deepEqual(result, { initialized: true, mode: "b2b_only", requestedMode: "b2b_only", diverged: false })
  assert.deepEqual(f.calls, [["create", { scope: "store", mode: "b2b_only" }]])
  await initializeStarterCommerceMode(f.service, "b2b_only", f.write)
  assert.equal(f.calls.length, 1)
})

test("re-seeding preserves a merchant setting even when the requested starter mode differs", async () => {
  const f = fixture({ id: "merchant_setting", scope: "store", mode: "mixed" })
  const result = await initializeStarterCommerceMode(f.service, "b2b_only", f.write)
  assert.deepEqual(result, { initialized: false, mode: "mixed", requestedMode: "b2b_only", diverged: true })
  assert.equal(f.get().mode, "mixed")
  assert.deepEqual(f.calls, [])
})

test("unknown mode is rejected before any persistent access", async () => {
  let read = false
  const service = { listCommerceSettings: async () => { read = true; return [] } }
  await assert.rejects(initializeStarterCommerceMode(service, "b2b-only", async () => {}), /COMMERCE_MODE/)
  assert.equal(read, false)
})

test("a merchant setting created during initialization cannot be overwritten by the Core upsert", async () => {
  const f = fixture()
  const concurrentWrite = async (target, mode) => {
    f.replace({ id: "merchant_setting", scope: "store", mode: "mixed" })
    await f.write(target, mode)
  }
  await assert.rejects(initializeStarterCommerceMode(f.service, "b2b_only", concurrentWrite), /appeared|preserved/)
  assert.equal(f.get().mode, "mixed")
  assert.deepEqual(f.calls, [])
})
