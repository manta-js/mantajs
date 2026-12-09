// Query contract of the global search: the `entity` list each area sends.

import assert from "node:assert/strict"
import test from "node:test"

import { searchEntityQuery } from "../src/lib/search/search-query.ts"
import { toB2BRequestPath } from "../src/lib/commerce-space/space.ts"

const registered = ["order", "product", "customer"]

test("B2B \"all\" sends every registered entity", () => {
  assert.deepEqual(
    searchEntityQuery({ area: "all", space: "b2b", registered, customized: false }),
    { entity: ["order", "product", "customer"], dynamic: true }
  )
  assert.equal(toB2BRequestPath("/admin/search"), "/admin/b2b/search")
})

test("B2B \"all\" with nothing registered does not fetch", () => {
  assert.deepEqual(
    searchEntityQuery({ area: "all", space: "b2b", registered: [], customized: false }),
    { entity: undefined, dynamic: false }
  )
})

test("B2C \"all\" keeps the native rule", () => {
  assert.deepEqual(
    searchEntityQuery({ area: "all", space: "b2c", registered, customized: false }),
    { entity: undefined, dynamic: true }
  )
  assert.deepEqual(
    searchEntityQuery({ area: "all", space: "b2c", registered, customized: true }),
    { entity: registered, dynamic: true }
  )
  assert.deepEqual(
    searchEntityQuery({ area: "all", space: "b2c", registered: [], customized: true }),
    { entity: undefined, dynamic: false }
  )
})

test("a registered area searches only its entity, in both spaces", () => {
  for (const space of ["b2c", "b2b"] as const) {
    assert.deepEqual(
      searchEntityQuery({ area: "order", space, registered, customized: false }),
      { entity: ["order"], dynamic: true }
    )
  }
})

test("static and unregistered areas do not fetch", () => {
  for (const area of ["navigation", "command", "region"]) {
    assert.deepEqual(
      searchEntityQuery({ area, space: "b2b", registered, customized: false }),
      { entity: undefined, dynamic: false }
    )
  }
})
