// Rules of the B2C and B2B spaces: request paths, cache keys, links, menus
// and route collisions.

import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { defined } from "./helpers.mts"
import type { CommerceSpace, CommerceMenuState, MenuLink } from "../src/lib/commerce-space/space.ts"
import { QueryClient, QueryObserver, hashKey } from "@tanstack/query-core"

import {
  b2bOnlyRedirect,
  buildCommerceMenu,
  commerceMenuState,
  isOwnedMenuPath,
  scopeQueryKey,
  searchSpace,
  spaceOfPath,
  spaceOfRequestUrl,
  toB2BRequestPath,
  toSpacePath,
} from "../src/lib/commerce-space/space.ts"


test("segmented admin requests go to their B2B route", () => {
  assert.equal(toB2BRequestPath("/admin/orders"), "/admin/b2b/orders")
  assert.equal(toB2BRequestPath("/admin/orders/o1/preview"), "/admin/b2b/orders/o1/preview")
  assert.equal(
    toB2BRequestPath("/admin/orders/o1/fulfillments/f1/shipments"),
    "/admin/b2b/orders/o1/fulfillments/f1/shipments"
  )
  assert.equal(toB2BRequestPath("/admin/price-lists/p1/prices/batch"), "/admin/b2b/price-lists/p1/prices/batch")
  assert.equal(toB2BRequestPath("/admin/promotions/p1/rules"), "/admin/b2b/promotions/p1/rules")
  assert.equal(toB2BRequestPath("/admin/returns/r1/receive/confirm"), "/admin/b2b/returns/r1/receive/confirm")
  assert.equal(toB2BRequestPath("/admin/draft-orders/d1/edit/items"), "/admin/b2b/draft-orders/d1/edit/items")
})

test("customers of the B2B space are its buyers", () => {
  assert.equal(toB2BRequestPath("/admin/customers"), "/admin/b2b/buyers")
  assert.equal(toB2BRequestPath("/admin/customers/c1"), "/admin/b2b/buyers/c1")
  assert.equal(toB2BRequestPath("/admin/customers/c1/addresses/a1"), "/admin/b2b/buyers/c1/addresses/a1")
})

test("the query string is kept", () => {
  assert.equal(
    toB2BRequestPath("/admin/orders?limit=20&offset=0"),
    "/admin/b2b/orders?limit=20&offset=0"
  )
})

test("requests without a B2B route keep their native path", () => {
  for (const path of [
    "/admin/products",
    "/admin/orders/o1/transfer",
    "/admin/customers/c1/customer-groups",
    "/admin/customer-groups",
    "/admin/payments/payment-providers",
    "/admin/b2b/companies",
    "/auth/user/emailpass",
  ]) {
    assert.equal(toB2BRequestPath(path), path)
  }
})

const B2B = { commerceSpace: "b2b" }

test("B2B cache keys of segmented families are kept apart from B2C keys", () => {
  assert.deepEqual(scopeQueryKey("b2c", ["orders", "list", { q: 1 }]), ["orders", "list", { q: 1 }])
  assert.deepEqual(scopeQueryKey("b2b", ["orders", "list", { q: 1 }]), ["orders", "list", { q: 1 }, B2B])
  assert.deepEqual(scopeQueryKey("b2b", ["customers", "detail", "c1"]), ["customers", "detail", "c1", B2B])
  assert.deepEqual(
    scopeQueryKey("b2b", [["orders", "detail", "o1"], "preview"]),
    [["orders", "detail", "o1"], "preview", B2B]
  )
  assert.deepEqual(scopeQueryKey("b2b", ["search", "list", { q: "x" }]), ["search", "list", { q: "x" }, B2B])
})

test("shared cache keys are not scoped", () => {
  assert.deepEqual(scopeQueryKey("b2b", ["products", "list"]), ["products", "list"])
  assert.deepEqual(scopeQueryKey("b2b", ["customer_groups", "list"]), ["customer_groups", "list"])
  const scoped = scopeQueryKey("b2b", ["orders"])
  assert.equal(scopeQueryKey("b2b", scoped), scoped)
})

// The native hooks invalidate with public keys, e.g. ordersQueryKeys.details()
// == ["orders", "detail"]. TanStack Query matches them as a prefix.
test("a public invalidation refreshes the B2C and the B2B entries of a family", async () => {
  const client = new QueryClient()
  const calls = { b2c: 0, b2b: 0 }
  const b2cKey = scopeQueryKey("b2c", ["orders", "detail", "o1", { query: { fields: "id" } }])
  const b2bKey = scopeQueryKey("b2b", ["orders", "detail", "o1", { query: { fields: "id" } }])
  const observers = (["b2c", "b2b"] as const).map((space) =>
    new QueryObserver(client, {
      queryKey: space === "b2b" ? b2bKey : b2cKey,
      queryFn: async () => ({ space, call: ++calls[space] }),
      staleTime: Infinity,
    })
  )
  const unsubscribe = observers.map((o) => o.subscribe(() => {}))
  await Promise.all(observers.map((o) => o.refetch()))
  const before = { ...calls }

  assert.notEqual(hashKey(b2cKey), hashKey(b2bKey))
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(b2bKey)).space, "b2b")
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(b2cKey)).space, "b2c")

  await client.invalidateQueries({ queryKey: ["orders", "detail"] })

  assert.equal(calls.b2b, before.b2b + 1)
  assert.equal(calls.b2c, before.b2c + 1)
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(b2bKey)).space, "b2b")
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(b2cKey)).space, "b2c")
  unsubscribe.forEach((u) => u())
  client.clear()
})

test("search requests of the B2B space go to the B2B search", () => {
  assert.equal(toB2BRequestPath("/admin/search"), "/admin/b2b/search")
  assert.equal(toB2BRequestPath("/admin/search?q=x&limit=5"), "/admin/b2b/search?q=x&limit=5")
})

test("the search follows the store mode, then the /b2b path", () => {
  const b2bOnly: CommerceMenuState = { ready: true, b2b: true, mode: "b2b_only" }
  const mixed: CommerceMenuState = { ready: true, b2b: true, mode: "mixed" }
  assert.equal(searchSpace(b2bOnly, "/products"), "b2b")
  assert.equal(searchSpace(b2bOnly, "/b2b/orders"), "b2b")
  assert.equal(searchSpace(mixed, "/b2b/orders"), "b2b")
  assert.equal(searchSpace(mixed, "/products"), "b2c")
  assert.equal(searchSpace(mixed, "/orders"), "b2c")
  assert.equal(searchSpace({ ready: false }, "/b2b/orders"), "b2c")
  assert.equal(searchSpace({ ready: true, b2b: false, mode: "mixed" }, "/b2b/orders"), "b2c")
})

test("the space follows the /b2b path", () => {
  assert.equal(spaceOfPath("/b2b"), "b2b")
  assert.equal(spaceOfPath("/b2b/orders/o1"), "b2b")
  assert.equal(spaceOfPath("/b2bx"), "b2c")
  assert.equal(spaceOfPath("/orders"), "b2c")
  assert.equal(spaceOfRequestUrl("http://host/app/b2b/orders?x=1", "/app"), "b2b")
  assert.equal(spaceOfRequestUrl("http://host/app/orders", "/app"), "b2c")
})

test("links stay inside the B2B space", () => {
  assert.equal(toSpacePath("b2b", "/orders/o1"), "/b2b/orders/o1")
  assert.equal(toSpacePath("b2b", "/orders?created_at=1"), "/b2b/orders?created_at=1")
  assert.equal(toSpacePath("b2b", "/customers/c1"), "/b2b/buyers/c1")
  assert.equal(toSpacePath("b2b", "/price-lists/p1/edit"), "/b2b/price-lists/p1/edit")
  assert.equal(toSpacePath("b2b", "/promotions"), "/b2b/promotions")
  assert.equal(toSpacePath("b2b", "/products/p1"), "/products/p1")
  assert.equal(toSpacePath("b2b", "/customer-groups/g1"), "/customer-groups/g1")
  assert.equal(toSpacePath("b2b", "/ordersx"), "/ordersx")
  assert.equal(toSpacePath("b2b", "edit"), "edit")
  assert.equal(toSpacePath("b2c", "/orders/o1"), "/orders/o1")
})

test("B2C pages lead to the B2B space when the store is B2B only", () => {
  assert.equal(b2bOnlyRedirect("/orders"), "/b2b/orders")
  assert.equal(b2bOnlyRedirect("/orders/o1"), "/b2b/orders/o1")
  assert.equal(b2bOnlyRedirect("/customers/c1"), "/b2b/buyers/c1")
  assert.equal(b2bOnlyRedirect("/customer-groups/g1"), "/b2b/company-groups")
  assert.equal(b2bOnlyRedirect("/draft-orders"), "/b2b/draft-orders")
  assert.equal(b2bOnlyRedirect("/products"), null)
  assert.equal(b2bOnlyRedirect("/b2b/orders"), null)
})

test("the dashboard only deduplicates menu links", () => {
  assert.equal(isOwnedMenuPath("/b2b"), true)
  assert.equal(isOwnedMenuPath("/b2b/companies"), true)
  assert.equal(isOwnedMenuPath("/b2b/buyers"), true)
  assert.equal(isOwnedMenuPath("/b2b/reservations"), true)
  assert.equal(isOwnedMenuPath("/b2b/company-groups"), true)
  assert.equal(isOwnedMenuPath("/b2b/orders"), true)
  assert.equal(isOwnedMenuPath("/b2b/audiences"), false)
})

const CORE_ROUTES = ["/b2b", "/b2b/companies", "/b2b/company-groups", "/b2b/buyers", "/b2b/orders", "/b2b/audiences", "/b2b/reservations", "/b2b/draft-orders", "/b2b/price-lists", "/b2b/promotions", "/b2b/campaigns"]
const flat = (links: MenuLink[]): string[] => links.flatMap((l) => [l.to, ...flat(l.items ?? [])])

test("full B2B composition places commercial and access pages at their approved levels", () => {
  const commercial = ["/b2b/sales-proposals", "/b2b/carts", "/b2b/invitations", "/b2b/admission-requests"]
  for (const mode of ["mixed", "b2b_only"] as const) {
    const menu = buildCommerceMenu(mode, { b2b: true, extensionRoutes: [...CORE_ROUTES, ...commercial] })
    const links = defined(menu.find((section) => section.id === "b2b")).links
    const at = (to: string) => defined(links.find(link => link.to === to))
    const sales = at("/b2b/sales")
    assert.equal(sales.label, "b2b.menu.sales")
    assert.equal(sales.containerOnly, true)
    assert.deepEqual(sales.items?.map(({to, label}) => ({to, label})), [
      { label: "b2b.menu.drafts", to: "/b2b/draft-orders" },
      { label: "b2b.menu.carts", to: "/b2b/carts" },
    ])
    assert.ok(sales.items?.every(item => !item.items))
    assert.ok(!at("/b2b/orders").items?.length)
    assert.ok(!at("/b2b/orders").containerOnly)
    assert.deepEqual(at("/b2b/buyers").items, [{ label: "b2b.menu.teamInvitations", to: "/b2b/invitations" }])
    assert.deepEqual(at("/b2b/companies").items, [{ label: "b2b.menu.accessRequests", to: "/b2b/admission-requests" }, { label: "b2b.menu.companyGroups", to: "/b2b/company-groups" }])
    assert.equal(links.some(link => link.to === "/b2b/draft-orders"), false)
    assert.equal(new Set(flat(links)).size, flat(links).length)
    for (const route of commercial) assert.equal(isOwnedMenuPath(route), true)
  }
})

test("registered children remain reachable when their normal parents are absent", () => {
  const routes = ["/b2b/invitations", "/b2b/admission-requests", "/b2b/draft-orders"]
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: routes })
  assert.deepEqual(new Set(flat(menu[2].links)), new Set([...routes, "/b2b/sales"]))
})

test("without the Manta Core the menu is the native one", () => {
  const menu = buildCommerceMenu("mixed", { b2b: false, extensionRoutes: [] })
  assert.equal(menu.length, 1)
  assert.equal(menu[0].heading, undefined)
  assert.deepEqual(
    menu[0].links.map((l) => l.to),
    ["/orders", "/products", "/inventory", "/customers", "/promotions", "/price-lists"]
  )
})

test("the mixed menu has the catalog, then a B2C and a B2B section", () => {
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: CORE_ROUTES })
  assert.deepEqual(menu.map((s) => s.id), ["catalog", "b2c", "b2b"])
  assert.equal(menu[0].heading, undefined)
  assert.ok(menu[1].heading && menu[2].heading)
  assert.deepEqual(flat(menu[0].links), [
    "/products", "/collections", "/categories", "/product-options", "/inventory", "/reservations",
  ])
  assert.deepEqual(flat(menu[1].links), [
    "/orders", "/customers", "/customer-groups", "/price-lists", "/promotions", "/campaigns",
  ])
  assert.deepEqual(flat(menu[2].links), [
    "/b2b/sales", "/b2b/draft-orders", "/b2b/orders",
    "/b2b/companies", "/b2b/company-groups", "/b2b/buyers",
    "/b2b/price-lists", "/b2b/promotions", "/b2b/campaigns",
  ])
})

test("drafts appear in both spaces when the draft order extension is installed", () => {
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: [...CORE_ROUTES, "/draft-orders"] })
  assert.deepEqual(defined(menu[1].links[0].items).map((i) => i.to), ["/draft-orders"])
  assert.deepEqual(defined(menu[2].links[0].items).map((i) => i.to), ["/b2b/draft-orders"])
  const b2bOnly = buildCommerceMenu("b2b_only", { b2b: true, extensionRoutes: CORE_ROUTES })
  assert.deepEqual(defined(b2bOnly[1].links[0].items).map((i) => i.to), ["/b2b/draft-orders"])
})

test("the B2B-only menu has one B2B list without headings", () => {
  const menu = buildCommerceMenu("b2b_only", { b2b: true, extensionRoutes: CORE_ROUTES })
  assert.deepEqual(menu.map((s) => s.id), ["catalog", "b2b"])
  assert.ok(menu.every((s) => s.heading === undefined))
  assert.deepEqual(defined(menu[0].links[1].items).map((item) => item.to), ["/b2b/reservations"])
  const links = flat(menu[1].links)
  assert.ok(!links.some((to) => ["/orders", "/customers", "/customer-groups", "/price-lists"].includes(to)))
  assert.ok(links.includes("/b2b/promotions") && links.includes("/b2b/campaigns"))
})

test("the menu follows the commerce settings once they answer", () => {
  assert.deepEqual(commerceMenuState({ status: "pending" }), { ready: false })
  assert.deepEqual(
    commerceMenuState({ status: "success", mode: "b2b_only" }),
    { ready: true, b2b: true, mode: "b2b_only" }
  )
  // A user who cannot read the settings still works in both spaces.
  assert.deepEqual(
    commerceMenuState({ status: "error", errorStatus: 403 }),
    { ready: true, b2b: true, mode: "mixed" }
  )
  // Without the Manta Core plugin, or when the server fails, the menu is native.
  for (const errorStatus of [404, 500, undefined]) {
    assert.deepEqual(
      commerceMenuState({ status: "error", errorStatus }),
      { ready: true, b2b: false, mode: "mixed" }
    )
  }
})

test("buyers lead the B2B customer entry when the company pages are missing", () => {
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: ["/b2b/buyers"] })
  assert.equal(menu[2].links[0].to, "/b2b/buyers")
  assert.deepEqual(menu[2].links[0].items, [])
})

test("the sidebar only links registered B2B pages", () => {
  const menu = buildCommerceMenu("mixed", {
    b2b: true,
    extensionRoutes: ["/b2b/companies", "/draft-orders"],
  })
  assert.deepEqual(flat(menu[2].links), ["/b2b/companies"])
  for (const name of ["orders", "draft-orders", "price-lists", "promotions"]) {
    assert.equal(isOwnedMenuPath(`/b2b/${name}`), true)
  }
})

test("targeting requests remain scoped to the plugin API", () => {
  assert.equal(toB2BRequestPath("/admin/price-lists/pl_1/audience"), "/admin/b2b/price-lists/pl_1/audience")
  assert.equal(toB2BRequestPath("/admin/promotions/p1/audience"), "/admin/b2b/promotions/p1/audience")
})

// Reservations: the B2B space reads and writes the reservations of Company
// order lines on its own route; inventory stays shared and native.
test("reservations of the B2B space go to the B2B reservation route", () => {
  assert.equal(toB2BRequestPath("/admin/reservations"), "/admin/b2b/reservations")
  assert.equal(toB2BRequestPath("/admin/reservations/res_1"), "/admin/b2b/reservations/res_1")
  assert.equal(
    toB2BRequestPath("/admin/reservations?line_item_id=ordli_1&limit=50"),
    "/admin/b2b/reservations?line_item_id=ordli_1&limit=50"
  )
  for (const path of [
    "/admin/inventory-items",
    "/admin/inventory-items/iitem_1/location-levels",
    "/admin/stock-locations",
    "/admin/reservations/res_1/extra",
  ]) {
    assert.equal(toB2BRequestPath(path), path)
  }
})

test("reservation cache keys are scoped, and public invalidations reach both spaces", async () => {
  const list = ["reservation_items", "list", { query: { line_item_id: ["ordli_1"] } }]
  assert.deepEqual(scopeQueryKey("b2c", list), list)
  assert.deepEqual(scopeQueryKey("b2b", list), [...list, B2B])
  assert.deepEqual(
    scopeQueryKey("b2b", ["reservation_items", "detail", "res_1"]),
    ["reservation_items", "detail", "res_1", B2B]
  )
  assert.deepEqual(scopeQueryKey("b2b", ["inventory_items", "detail"]), ["inventory_items", "detail"])

  const client = new QueryClient()
  const calls = { b2c: 0, b2b: 0 }
  const observers = (["b2c", "b2b"] as const).map((space) =>
    new QueryObserver(client, {
      queryKey: scopeQueryKey(space, list),
      queryFn: async () => ({ space, call: ++calls[space] }),
      staleTime: Infinity,
    })
  )
  const unsubscribe = observers.map((o) => o.subscribe(() => {}))
  await Promise.all(observers.map((o) => o.refetch()))
  const before = { ...calls }
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(scopeQueryKey("b2b", list))).space, "b2b")
  assert.equal(defined(client.getQueryData<{ space: CommerceSpace }>(list)).space, "b2c")

  // reservationItemsQueryKeys.lists() of the native mutation hooks.
  await client.invalidateQueries({ queryKey: ["reservation_items", "list"] })
  assert.equal(calls.b2b, before.b2b + 1)
  assert.equal(calls.b2c, before.b2c + 1)
  unsubscribe.forEach((u) => u())
  client.clear()
})

test("reservation hooks use the request client and keys of their space", async () => {
  const source = await readFile(new URL("../src/hooks/api/reservations.tsx", import.meta.url), "utf8")
  assert.doesNotMatch(source, /lib\/client/)
  assert.equal(source.match(/useCommerceSpace\(\)/g)?.length, 5)
  assert.equal(source.match(/queryKey = scope\(reservationItemsQueryKeys\./g)?.length, 2)
  assert.equal(source.match(/placeholderData: inSpacePlaceholder\(queryKey/g)?.length, 2)
  // Invalidations keep the public prefixes, so both spaces refresh.
  assert.doesNotMatch(source, /invalidateQueries\(\{\s*queryKey: scope\(/)
})

test("B2B URLs reach registered plugin routes without a dashboard route override", async () => {
  const routeMap = await readFile(
    new URL("../src/dashboard-app/routes/get-route.map.tsx", import.meta.url),
    "utf8"
  )
  const registration = await readFile(
    new URL("../src/dashboard-app/dashboard-app.tsx", import.meta.url),
    "utf8"
  )
  assert.match(routeMap, /children:\s*coreRoutes/)
  assert.doesNotMatch(routeMap, /path:\s*["']\/?b2b\//)
  assert.doesNotMatch(registration, /isOwnedRoute|withB2BSpaceRoutes|B2B_ROUTE_MIRRORS/)
})

for (const mode of ["mixed", "b2b_only"] as const) {
  test(`${mode} keeps campaigns and their parent links in their commercial space`, () => {
    const menu = buildCommerceMenu(mode, { b2b: true, extensionRoutes: CORE_ROUTES })
    const b2b = menu.find(section => section.id === "b2b")
    assert.ok(flat(defined(b2b).links).includes("/b2b/campaigns"))
    assert.ok(!flat(defined(b2b).links).includes("/campaigns"))
    const b2c = menu.find(section => section.id === "b2c")
    if (b2c) assert.ok(flat(b2c.links).includes("/campaigns"))
  })
}

test("campaign detail and editing links, loaders and cache stay scoped", () => {
  for (const suffix of ["", "/cmp_1", "/cmp_1/edit", "/create"]) {
    assert.equal(toSpacePath("b2b", `/campaigns${suffix}`), `/b2b/campaigns${suffix}`)
    assert.equal(b2bOnlyRedirect(`/campaigns${suffix}`), `/b2b/campaigns${suffix}`)
    assert.equal(toSpacePath("b2c", `/campaigns${suffix}`), `/campaigns${suffix}`)
  }
  for (const suffix of ["", "/cmp_1", "/cmp_1/promotions"]) {
    assert.equal(toB2BRequestPath(`/admin/campaigns${suffix}`), `/admin/b2b/campaigns${suffix}`)
  }
  assert.deepEqual(scopeQueryKey("b2b", ["campaigns", "detail", "cmp_1"]), ["campaigns", "detail", "cmp_1", B2B])
  assert.equal(isOwnedMenuPath("/b2b/campaigns"), true)
})

test("B2B promotion option requests use company targeting options", () => {
  for (const path of ["/promotions/rule-attribute-options/rules", "/promotions/rule-value-options/rules/company.id"]) {
    assert.equal(toB2BRequestPath(`/admin${path}`), `/admin/b2b${path}`)
  }
})


for (const [label, key] of [
  ["Rule option cache", ["rule-value-options", "rules", "region"]],
  ["Campaign cache", ["campaigns", "detail", "procamp_selected"]],
] as const) {
  test(`${label} keeps B2B responses separate from fresh B2C responses`, async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } })
    const personal = scopeQueryKey("b2c", key)
    const business = scopeQueryKey("b2b", key)
    try {
      await client.fetchQuery({ queryKey: personal, queryFn: async () => ({ channel: "b2c" }) })
      const result = await client.fetchQuery({ queryKey: business, queryFn: async () => ({ channel: "b2b" }) })
      assert.deepEqual(result, { channel: "b2b" }, "Fresh personal data must not prevent the business request from running")
      assert.notDeepEqual(business, personal)
      assert.deepEqual(client.getQueryData(personal), { channel: "b2c" })
      assert.deepEqual(client.getQueryData(business), { channel: "b2b" })
    } finally { client.clear() }
  })
}
