import type {} from "../src/types/company-rbac.ts"
import assert from "node:assert/strict"
import test from "node:test"
import { filterPermittedNavItems, getIsOpen, isPathActive, type NavBranch } from "../src/components/layout/nav-item/nav-rules.ts"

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

test("Company readers retain Team invitations inside a non-navigable Buyers container", () => {
 const tree: NavBranch[] = [{ to: "/b2b/buyers", permissions: ["customer:read" as const], items: [{to: "/b2b/invitations", permissions: ["b2b_company:read" as const]}] }]
 const filtered = filterPermittedNavItems(tree, permissions => permissions.every(permission => permission === "b2b_company:read"))
 assert.equal(filtered.length, 1)
 assert.equal(filtered[0].containerOnly, true)
 assert.deepEqual(filtered[0].items?.map(child => child.to), ["/b2b/invitations"])
 assert.equal(filterPermittedNavItems(tree, () => false).length, 0)
})


test("query-bearing Bank links keep their Payments parent expanded and their own page active", () => {
  const bank = { to: "/bank-transfers?context=company" };
  assert.equal(getIsOpen("/b2b/payments", [bank], "/bank-transfers"), true);
  assert.equal(isPathActive("/bank-transfers", bank.to), true);
  assert.equal(isPathActive("/bank-transfers/order_1", bank.to), true);
  assert.equal(isPathActive("/bank-transfers-other", bank.to), false);
});

test("Sales groups only permitted resources and disappears without any", () => {
  const tree: NavBranch[] = [{ to: "/b2b/sales", containerOnly: true, items: [
    { to: "/b2b/draft-orders", permissions: ["order:read"] },
    { to: "/b2b/carts", permissions: ["b2b_company:read"] },
    { to: "/b2b/sales-proposals", permissions: ["order:read"] },
  ] }]
  const visible = (grant: string) => filterPermittedNavItems(tree, p => p.every(key => key === grant))
  assert.deepEqual(visible("b2b_company:read")[0].items?.map(x => x.to), ["/b2b/carts"])
  assert.deepEqual(visible("order:read")[0].items?.map(x => x.to), ["/b2b/draft-orders", "/b2b/sales-proposals"])
  assert.deepEqual(visible(""), [])
})
