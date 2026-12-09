// Previous results shown while a segmented query loads. The global search
// stays mounted while the page moves between B2C and B2B: one TanStack
// observer goes from the keys of one space to the keys of the other.

import assert from "node:assert/strict"
import test from "node:test"

import { defined, record, string } from "./helpers.mts"
import type { CommerceSpace } from "../src/lib/commerce-space/space.ts"
import type { PlaceholderDataFunction, QueryKey } from "@tanstack/query-core"
type Page = { space: CommerceSpace; offset: number }
import { QueryClient, QueryObserver, keepPreviousData } from "@tanstack/query-core"

import { inSpacePlaceholder, scopeQueryKey } from "../src/lib/commerce-space/space.ts"

const settle = () => new Promise((resolve) => setImmediate(resolve))

// A search screen whose server answers when the test says so. `placeholder`
// builds the placeholderData option of a key, as the hook does on render.
function searchScreen(placeholder: (key: QueryKey) => PlaceholderDataFunction<Page> = (key) => inSpacePlaceholder(key, keepPreviousData)) {
  const client = new QueryClient()
  const answers = new Map<string, () => void>()
  const options = (space: CommerceSpace, offset: number) => {
    const queryKey = scopeQueryKey(space, ["search", "list", { query: { q: "acme", offset } }])
    return {
      queryKey,
      queryFn: () =>
        new Promise<Page>((resolve) => answers.set(`${space}:${offset}`, () => resolve({ space, offset }))),
      placeholderData: placeholder(queryKey),
      staleTime: Infinity,
    }
  }
  const observer = new QueryObserver(client, options("b2c", 0))
  const unsubscribe = observer.subscribe(() => {})
  return {
    client,
    show(space: CommerceSpace, offset: number) {
      observer.setOptions(options(space, offset))
      return observer.getCurrentResult()
    },
    async answer(space: CommerceSpace, offset: number) {
      await settle()
      defined(answers.get(`${space}:${offset}`))()
      await settle()
      return observer.getCurrentResult()
    },
    close() {
      unsubscribe()
      client.clear()
    },
  }
}

test("paging inside a space keeps the previous page on screen", async () => {
  const screen = searchScreen()
  await screen.answer("b2c", 0)

  const b2cNext = screen.show("b2c", 10)
  assert.equal(b2cNext.isPlaceholderData, true)
  assert.deepEqual(b2cNext.data, { space: "b2c", offset: 0 })
  const b2cLoaded = await screen.answer("b2c", 10)
  assert.equal(b2cLoaded.isPlaceholderData, false)
  assert.deepEqual(b2cLoaded.data, { space: "b2c", offset: 10 })

  screen.show("b2b", 0)
  await screen.answer("b2b", 0)
  const b2bNext = screen.show("b2b", 10)
  assert.equal(b2bNext.isPlaceholderData, true)
  assert.deepEqual(b2bNext.data, { space: "b2b", offset: 0 })
  assert.deepEqual((await screen.answer("b2b", 10)).data, { space: "b2b", offset: 10 })
  screen.close()
})

test("a switch of space shows the pending state, not the results of the other space", async () => {
  const screen = searchScreen()
  await screen.answer("b2c", 0)

  const toB2B = screen.show("b2b", 0)
  assert.equal(toB2B.status, "pending")
  assert.equal(toB2B.isPlaceholderData, false)
  assert.equal(toB2B.data, undefined)
  assert.deepEqual((await screen.answer("b2b", 0)).data, { space: "b2b", offset: 0 })

  const backToB2C = screen.show("b2c", 20)
  assert.equal(backToB2C.status, "pending")
  assert.equal(backToB2C.data, undefined)
  screen.close()
})

test("a switch of space while a page loads drops the placeholder of that page", async () => {
  const screen = searchScreen()
  await screen.answer("b2c", 0)
  assert.equal(screen.show("b2c", 10).isPlaceholderData, true)

  const toB2B = screen.show("b2b", 10)
  assert.equal(toB2B.status, "pending")
  assert.equal(toB2B.data, undefined)

  // Paging on while nothing B2B has loaded: the last loaded data is B2C.
  assert.equal(screen.show("b2b", 20).data, undefined)
  assert.deepEqual((await screen.answer("b2b", 20)).data, { space: "b2b", offset: 20 })
  screen.close()
})

test("without the space guard, keepPreviousData shows B2C results under a B2B key", async () => {
  const screen = searchScreen(() => keepPreviousData)
  await screen.answer("b2c", 0)

  const toB2B = screen.show("b2b", 0)
  assert.equal(toB2B.isPlaceholderData, true)
  assert.deepEqual(toB2B.data, { space: "b2c", offset: 0 })
  screen.close()
})

test("a public search invalidation still reaches the entries of both spaces", async () => {
  const screen = searchScreen()
  await screen.answer("b2c", 0)
  screen.show("b2b", 0)
  await screen.answer("b2b", 0)

  const entries = () => screen.client.getQueryCache().findAll({ queryKey: ["search", "list"] })
  assert.deepEqual(
    entries().map((query) => string(record(query.state.data).space)).sort(),
    ["b2b", "b2c"]
  )
  screen.client.invalidateQueries({ queryKey: ["search", "list"] })
  assert.deepEqual(
    entries().map((query) => query.state.isInvalidated),
    [true, true]
  )
  screen.close()
})
