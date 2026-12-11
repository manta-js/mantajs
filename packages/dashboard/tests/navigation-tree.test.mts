import assert from "node:assert/strict"
import test from "node:test"
import { filterPermittedNavItems, getIsOpen } from "../src/components/layout/nav-item/nav-rules.ts"

test("third-level permissions remove denied drafts while keeping allowed siblings", () => {
  const tree = [{ to: "/orders", items: [{ to: "/proposals", items: [
    { to: "/drafts", permissions: ["order:read" as const] },
    { to: "/open" },
  ] }] }]
  const filtered = filterPermittedNavItems(tree, () => false)
  assert.deepEqual(filtered[0].items?.[0].items?.map(item => item.to), ["/open"])
  assert.equal(tree[0].items[0].items.length, 2, "the source remains reusable")
  assert.deepEqual(filterPermittedNavItems(tree, () => true), tree)
})

test("a nested active page opens every ancestor even when child paths are unrelated", () => {
  const children = [{ to: "/sales-proposals", items: [{ to: "/b2b/proposal-drafts" }] }]
  assert.equal(getIsOpen("/orders", children, "/b2b/proposal-drafts/draft_1"), true)
  assert.equal(getIsOpen(children[0].to, children[0].items, "/b2b/proposal-drafts"), true)
  assert.equal(getIsOpen("/orders", children, "/b2b/proposal-drafts-other"), false)
})
