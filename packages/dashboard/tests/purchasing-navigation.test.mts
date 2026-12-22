import test from "node:test"
import assert from "node:assert/strict"
import { buildCommerceMenu, isOwnedMenuPath, B2B_PLUGIN_PAGES, b2bPluginRedirect, commercePageRedirect } from "../src/lib/commerce-space/space.ts"
const routes = [...Object.values(B2B_PLUGIN_PAGES), "/settings/purchase-rules"]
for (const mode of ["mixed", "b2b_only"] as const) test(`B2B menu follows merchant hierarchy in ${mode}`, () => {
  const sections = buildCommerceMenu(mode, { b2b: true, extensionRoutes: routes })
  const links = sections.find(x => x.id === "b2b")!.links
  assert.deepEqual(links[0].items?.map(x => x.to), ["/b2b/draft-orders", "/b2b/carts"])
  assert.deepEqual(links.slice(0, 4).map(x => x.to), ["/b2b/sales", "/b2b/orders", "/b2b/companies", "/b2b/buyers"])
  assert.deepEqual(links.find(x => x.to === "/b2b/companies")!.items!.map(x => x.to), ["/b2b/admission-requests", "/b2b/company-groups", "/b2b/company-credits", "/b2b/company-wishlists"])
  assert.deepEqual(links.find(x => x.to === "/b2b/payments")!.items!.map(x => x.to), ["/b2b/bank-transfers"])
  assert.deepEqual(links.slice(2).map(({to, icon, items}) => ({to, icon, children: items?.map(x => x.to)})), [
    { to: "/b2b/companies", icon: "companies", children: ["/b2b/admission-requests", "/b2b/company-groups", "/b2b/company-credits", "/b2b/company-wishlists"] },
    { to: "/b2b/buyers", icon: "customers", children: ["/b2b/invitations"] },
    { to: "/b2b/payments", icon: "payments", children: ["/b2b/bank-transfers"] },
    { to: "/b2b/product-lists", icon: "lists", children: undefined },
    { to: "/b2b/price-lists", icon: "priceLists", children: undefined },
    { to: "/b2b/promotions", icon: "promotions", children: ["/b2b/campaigns"] },
    { to: "/b2b/approvals", icon: "approvals", children: undefined },
    { to: "/b2b/documents", icon: "documents", children: undefined },
  ])
  const payments = links.findIndex(x => x.to === "/b2b/payments")
  assert.deepEqual(links.slice(payments, payments + 3).map(x => x.to), ["/b2b/payments", "/b2b/product-lists", "/b2b/price-lists"])
  assert.equal(links.at(-1)?.to, "/b2b/documents")
  assert.notEqual(links[0].icon, links[1].icon)
  assert.notEqual(links[payments].icon, links[payments + 2].icon)
  for (const link of links.flatMap(x => [x, ...(x.items ?? [])])) assert.ok(link.to.startsWith("/b2b/"), link.to)
  assert.equal(sections.filter(x => x.id !== "b2b").some(x => x.links.some(y => y.to.includes("product-lists"))), false)
  assert.equal(links.some(x => x.to.includes("purchase-rules")), false)
})
test("optional B2B entries are owned and omitted when their modules are absent", () => {
  const optional = ["/b2b/company-credits", "/b2b/company-wishlists", "/b2b/product-lists", "/b2b/bank-transfers", "/b2b/documents"]
  for (const path of optional) assert.equal(isOwnedMenuPath(path), true, path)
  const sections = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: ["/b2b/companies"] })
  const paths = sections.flatMap(x => x.links.flatMap(y => [y.to, ...(y.items ?? []).map(z => z.to)]))
  for (const path of optional) assert.equal(paths.includes(path), false)
})

test("Manta redirects generic plugin links only to registered B2B adapters", () => {
  assert.equal(b2bPluginRedirect("/documents/doc_123", routes), "/b2b/documents/doc_123")
  assert.equal(b2bPluginRedirect("/bank-transfers", routes), "/b2b/bank-transfers")
  assert.equal(b2bPluginRedirect("/documents/doc_123", []), null)
  assert.equal(b2bPluginRedirect("/documents-unrelated", routes), null)
  assert.equal(b2bPluginRedirect("/products", routes), null)
})

test("standalone and mixed stores keep both scopes while B2B-only selects its adapters", () => {
  for (const mode of ["mixed", "b2b_only"] as const) {
    for (const path of ["/documents", "/documents/doc_123", "/bank-transfers"]) {
      assert.equal(commercePageRedirect({ ready: true, b2b: false, mode }, path, routes), null)
      assert.equal(commercePageRedirect({ ready: true, b2b: true, mode }, path, routes), mode === "b2b_only" ? `/b2b${path}` : null)
      assert.equal(commercePageRedirect({ ready: true, b2b: true, mode }, path, []), null)
    }
  }
  assert.equal(commercePageRedirect({ ready: false }, "/documents", routes), undefined)
  assert.equal(commercePageRedirect({ ready: true, b2b: true, mode: "mixed" }, "/orders", routes), null)
  assert.equal(commercePageRedirect({ ready: true, b2b: true, mode: "b2b_only" }, "/orders", routes), "/b2b/orders")
})

for (const mode of ["mixed", "b2b_only"] as const) test(`Sales children stay reachable across optional compositions in ${mode}`, () => {
  const b2b = (extensionRoutes: string[]) => buildCommerceMenu(mode, { b2b: true, extensionRoutes, salesDesk: { merchant_initiated: true, customer_initiated: false, assistance: false } }).find(x => x.id === "b2b")!.links
  const full = [...Object.values(B2B_PLUGIN_PAGES)]
  const sales = ["/b2b/draft-orders", "/b2b/carts", "/b2b/sales-proposals"]
  for (let mask = 0; mask < 8; mask++) {
    const children = sales.filter((_, i) => mask & (1 << i))
    for (const orders of [[], ["/b2b/orders"]]) {
      const links = b2b([...orders, ...children])
      assert.deepEqual(links.map(x => x.to), [...(mask ? ["/b2b/sales"] : []), ...orders])
      if (mask) {
        assert.equal(links[0].containerOnly, true)
        assert.deepEqual(links[0].items?.map(x => x.to), children.map(to => to.endsWith("sales-proposals") ? to + "?intent=prepared_order" : to))
      }
    }
  }
  const native = buildCommerceMenu(mode, { b2b: false, extensionRoutes: [...full, "/draft-orders"] })
  assert.deepEqual(native[0].links[0].items, [{ label: "b2b.menu.drafts", to: "/draft-orders" }])
})

test("SD-01 Sales Desk links follow every combination of intake settings", () => {
  for (const mode of ["mixed", "b2b_only"] as const) {
    for(let mask = 0; mask < 8; mask++){
      const salesDesk = { merchant_initiated: !!(mask & 1), customer_initiated: !!(mask & 2), assistance: !!(mask & 4) }
      const links = buildCommerceMenu(mode, { b2b: true, extensionRoutes: routes, salesDesk })
        .find(s => s.id === "b2b")!.links
      const children = links[0].items ?? []
      assert.ok(children.every(item => !item.items && item.label !== "b2b.menu.salesDesk"))
      assert.equal(links[1].to, "/b2b/orders")
      assert.deepEqual((children.slice(2) ?? []).map(x => x.to),
        ["prepared_order", "quote", "assistance"].filter((_,i) => mask & (1 << i))
          .map(intent => "/b2b/sales-proposals?intent=" + intent))
      const withoutPlugin = buildCommerceMenu(mode, {b2b:true, extensionRoutes:["/b2b/orders"], salesDesk})
      assert.deepEqual(withoutPlugin.find(s => s.id === "b2b")!.links.map(x=>x.to), ["/b2b/orders"])
    }
  }
})
