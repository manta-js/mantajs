import assert from "node:assert/strict"
import test from "node:test"
import { contextualizeBreadcrumbs } from "../src/components/layout/shell/breadcrumb-context.ts"

const labels = { catalog: "Catalogue", b2c: "B2C", b2b: "B2B" }
for (const family of ["products", "collections", "categories", "product-options", "inventory", "reservations"]) {
  for (const suffix of ["", "/create", "/id", "/id/edit"]) {
    test(`shared ${family}${suffix} retains its Catalogue parent`, () => {
      const crumbs = [{ label: family, path: `/${family}` }, { label: "Detail", path: `/${family}/id` }]
      assert.deepEqual(contextualizeBreadcrumbs(`/${family}${suffix}`, crumbs, labels), [
        { label: "Catalogue", path: "/products" }, ...crumbs,
      ])
    })
  }
}
for (const space of ["b2b", "b2c"] as const) {
  for (const family of ["orders", "draft-orders", "promotions", "campaigns", "price-lists"]) {
    for (const suffix of ["", "/create", "/id", "/id/edit"]) {
      test(`${space} ${family}${suffix} preserves its resource and detail parents`, () => {
        const prefix = space === "b2b" ? "/b2b" : ""
        const crumbs = [{ label: family, path: `${prefix}/${family}` }, { label: "Detail", path: `${prefix}/${family}/id` }]
        const nativeCrumbs = space === "b2b" ? [{ label: "B2B", path: "/b2b" }, ...crumbs] : crumbs
        assert.deepEqual(contextualizeBreadcrumbs(`${prefix}/${family}${suffix}`, nativeCrumbs, labels), [
          { label: labels[space], path: `${prefix}/orders` }, ...crumbs,
        ])
      })
    }
  }
}
test("settings and unrelated paths retain their existing breadcrumbs", () => {
  for (const path of ["/settings/products", "/products-extra", "/b2b-extra/orders"]) {
    const crumbs = [{ label: "Settings", path }]
    assert.deepEqual(contextualizeBreadcrumbs(path, crumbs, labels), crumbs)
  }
})

for (const family of ["sales-proposals", "carts"]) {
  for (const view of ["active", "history"]) test(`B2B ${family} ${view} breadcrumbs preserve list and detail links`, () => {
    const url = new URL(`https://admin.example/b2b/${family}/record_1?view=${view}`)
    const crumbs = [{ label: "B2B", path: "/b2b" }, { label: family, path: `/b2b/${family}?view=${view}` }, { label: "Detail", path: `/b2b/${family}/record_1` }]
    assert.deepEqual(contextualizeBreadcrumbs(url.pathname, crumbs, labels), [{ label: "B2B", path: "/b2b/orders" }, ...crumbs.slice(1)])
  })
}
