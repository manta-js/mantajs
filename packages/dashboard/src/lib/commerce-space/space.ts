// Commerce spaces: the native B2C screens and their B2B counterparts under
// /b2b. This module holds the pure rules (request paths, cache keys, links,
// menus and route collisions). It has no imports so that the node:test suites
// can load it directly.

export type CommerceSpace = "b2c" | "b2b"
export type CommerceMode = "mixed" | "b2b_only"

export const B2B_PATH = "/b2b"
/**
 * Last element of the cache key of a B2B query of a segmented family. The
 * public key stays its prefix, so a public invalidation reaches it.
 */
export const B2B_QUERY_SCOPE: Readonly<{ commerceSpace: "b2b" }> = Object.freeze({
  commerceSpace: "b2b",
})

/**
 * Admin routes served for the B2B segment by the Manta Core plugin, without
 * the `/admin/b2b` prefix. A native request is sent to its B2B counterpart
 * only when one of these patterns matches; anything else keeps its native
 * path, where the server applies the B2C segment.
 */
export const B2B_ADMIN_ROUTES: readonly string[] = [
  "/buyers",
  "/buyers/:id",
  "/buyers/:id/addresses",
  "/buyers/:id/addresses/:address_id",
  "/campaigns",
  "/campaigns/:id",
  "/campaigns/:id/promotions",
  "/claims",
  "/claims/:id",
  "/claims/:id/cancel",
  "/claims/:id/claim-items",
  "/claims/:id/claim-items/:action_id",
  "/claims/:id/inbound/items",
  "/claims/:id/inbound/items/:action_id",
  "/claims/:id/inbound/shipping-method",
  "/claims/:id/inbound/shipping-method/:action_id",
  "/claims/:id/outbound/items",
  "/claims/:id/outbound/items/:action_id",
  "/claims/:id/outbound/shipping-method",
  "/claims/:id/outbound/shipping-method/:action_id",
  "/claims/:id/request",
  "/draft-orders",
  "/draft-orders/:id",
  "/draft-orders/:id/convert-to-order",
  "/draft-orders/:id/edit",
  "/draft-orders/:id/edit/confirm",
  "/draft-orders/:id/edit/items",
  "/draft-orders/:id/edit/items/:action_id",
  "/draft-orders/:id/edit/items/item/:item_id",
  "/draft-orders/:id/edit/promotions",
  "/draft-orders/:id/edit/request",
  "/draft-orders/:id/edit/shipping-methods",
  "/draft-orders/:id/edit/shipping-methods/:action_id",
  "/draft-orders/:id/edit/shipping-methods/method/:method_id",
  "/exchanges",
  "/exchanges/:id",
  "/exchanges/:id/cancel",
  "/exchanges/:id/inbound/items",
  "/exchanges/:id/inbound/items/:action_id",
  "/exchanges/:id/inbound/shipping-method",
  "/exchanges/:id/inbound/shipping-method/:action_id",
  "/exchanges/:id/outbound/items",
  "/exchanges/:id/outbound/items/:action_id",
  "/exchanges/:id/outbound/shipping-method",
  "/exchanges/:id/outbound/shipping-method/:action_id",
  "/exchanges/:id/request",
  "/fulfillments/:id/cancel",
  "/order-changes/:id",
  "/order-edits",
  "/order-edits/:id",
  "/order-edits/:id/confirm",
  "/order-edits/:id/items",
  "/order-edits/:id/items/:action_id",
  "/order-edits/:id/items/item/:item_id",
  "/order-edits/:id/request",
  "/order-edits/:id/shipping-method",
  "/order-edits/:id/shipping-method/:action_id",
  "/orders",
  "/orders/export",
  "/orders/:id",
  "/orders/:id/archive",
  "/orders/:id/cancel",
  "/orders/:id/changes",
  "/orders/:id/complete",
  "/orders/:id/context",
  "/orders/:id/credit-lines",
  "/orders/:id/fulfillments",
  "/orders/:id/fulfillments/:fulfillment_id/cancel",
  "/orders/:id/fulfillments/:fulfillment_id/mark-as-delivered",
  "/orders/:id/fulfillments/:fulfillment_id/shipments",
  "/orders/:id/line-items",
  "/orders/:id/payment-sessions/authorize",
  "/orders/:id/preview",
  "/orders/:id/shipping-options",
  "/payment-collections",
  "/payment-collections/:id",
  "/payment-collections/:id/mark-as-paid",
  "/payment-collections/:id/payment-sessions",
  "/payments",
  "/payments/:id",
  "/payments/:id/capture",
  "/payments/:id/refund",
  "/price-lists",
  "/price-lists/:id",
  "/price-lists/:id/audience",
  "/price-lists/:id/prices",
  "/price-lists/:id/prices/batch",
  "/price-lists/:id/products",
  "/promotions/rule-attribute-options/:rule_type",
  "/promotions/rule-value-options/:rule_type/:rule_attribute_id",
  "/promotions",
  "/promotions/:id",
  "/promotions/:id/:rule_type",
  "/promotions/:id/audience",
  "/promotions/:id/buy-rules/batch",
  "/promotions/:id/rules/batch",
  "/promotions/:id/target-rules/batch",
  "/reservations",
  "/reservations/:id",
  "/returns",
  "/returns/:id",
  "/returns/:id/cancel",
  "/returns/:id/dismiss-items",
  "/returns/:id/dismiss-items/:action_id",
  "/returns/:id/receive",
  "/returns/:id/receive-items",
  "/returns/:id/receive-items/:action_id",
  "/returns/:id/receive/confirm",
  "/returns/:id/request",
  "/returns/:id/request-items",
  "/returns/:id/request-items/:action_id",
  "/returns/:id/shipping-method",
  "/returns/:id/shipping-method/:action_id",
  "/search",
]

/** Native routes shared by both segments whose shape a B2B pattern would capture. */
const SHARED_ADMIN_ROUTES = [
  /^\/admin\/payments\/payment-providers(\/|$)/,
]

const B2B_ROUTE_PATTERNS = B2B_ADMIN_ROUTES.map(
  (route) =>
    new RegExp(
      "^" + route.replace(/:[a-z_]+/g, "[^/]+").replace(/\//g, "\\/") + "$"
    )
)

/**
 * The path a request of the B2B space is sent to. Customers are the B2B
 * buyers; the other segmented resources keep their name under /admin/b2b.
 */
export function toB2BRequestPath(path: string): string {
  const queryStart = path.search(/[?#]/)
  const pathname = queryStart === -1 ? path : path.slice(0, queryStart)
  const rest = queryStart === -1 ? "" : path.slice(queryStart)

  if (!pathname.startsWith("/admin/") || pathname.startsWith("/admin/b2b/")) {
    return path
  }
  if (SHARED_ADMIN_ROUTES.some((re) => re.test(pathname))) {
    return path
  }

  const route = pathname
    .slice("/admin".length)
    .replace(/^\/customers(?=\/|$)/, "/buyers")
    .replace(/\/$/, "")

  if (!B2B_ROUTE_PATTERNS.some((re) => re.test(route))) {
    return path
  }

  return `/admin/b2b${route}${rest}`
}

/** Query key families whose data differs between B2C and B2B. */
export const SEGMENTED_QUERY_FAMILIES: ReadonlySet<string> = new Set([
  "orders",
  "draft-orders",
  "claims",
  "exchanges",
  "returns",
  "fulfillments",
  "payment",
  "payment-collection",
  "price-lists",
  "price-list-prices",
  "promotions",
  "campaigns",
  "rule-value-options",
  "reservation_items",
  "customers",
  "customers-addresses",
  "search",
])

function queryFamily(key: readonly unknown[]): string | undefined {
  let head: unknown = key[0]
  while (Array.isArray(head)) {
    head = head[0]
  }
  return typeof head === "string" ? head : undefined
}

function isScoped(key: readonly unknown[]): boolean {
  const last = key[key.length - 1]
  return (
    typeof last === "object" &&
    last !== null &&
    !Array.isArray(last) &&
    Object.keys(last).length === 1 &&
    (last as { commerceSpace?: unknown }).commerceSpace === "b2b"
  )
}

/**
 * The cache key of a query in a space. B2B keys of segmented families end
 * with B2B_QUERY_SCOPE, so B2C and B2B data never share an entry. Query keys
 * match filters by prefix: an invalidation with the public key, such as
 * `ordersQueryKeys.details()`, refreshes the entries of both spaces.
 * Invalidations therefore use public keys. Other keys are shared.
 */
export function scopeQueryKey<T extends readonly unknown[]>(
  space: CommerceSpace,
  key: T
): T {
  if (space !== "b2b" || isScoped(key)) {
    return key
  }
  const family = queryFamily(key)
  if (!family || !SEGMENTED_QUERY_FAMILIES.has(family)) {
    return key
  }
  return [...key, B2B_QUERY_SCOPE] as unknown as T
}

/** Space of a cache key made by scopeQueryKey. */
export function queryKeySpace(key: readonly unknown[]): CommerceSpace {
  return isScoped(key) ? "b2b" : "b2c"
}

/**
 * The `placeholderData` option of a query whose key is `key`, made by
 * scopeQueryKey. A placeholder function, such as keepPreviousData, only
 * receives the previous data of the same space: paging keeps the previous
 * page on screen, while a switch between B2C and B2B shows the pending state
 * instead of the data of the other space. Call it on every render: a new
 * function stops TanStack Query from reusing the placeholder it showed for
 * the previous key.
 */
export function inSpacePlaceholder<P>(key: readonly unknown[], placeholder: P): P {
  if (typeof placeholder !== "function") {
    return placeholder
  }
  const space = queryKeySpace(key)
  const keep = placeholder as unknown as (data: unknown, query: unknown) => unknown
  const fromSameSpace = (
    previousData: unknown,
    previousQuery?: { queryKey: readonly unknown[] }
  ) =>
    previousQuery && queryKeySpace(previousQuery.queryKey) === space
      ? keep(previousData, previousQuery)
      : undefined
  return fromSameSpace as unknown as P
}

/** Space of a router pathname, without the router basename. */
export function spaceOfPath(pathname: string): CommerceSpace {
  return pathname === B2B_PATH || pathname.startsWith(`${B2B_PATH}/`)
    ? "b2b"
    : "b2c"
}

/** Space of a loader request, given the router basename. */
export function spaceOfRequestUrl(url: string, basename = "/"): CommerceSpace {
  const { pathname } = new URL(url, "http://localhost")
  const base = basename.replace(/\/$/, "")
  const routerPath =
    base && pathname.startsWith(base) ? pathname.slice(base.length) : pathname
  return spaceOfPath(routerPath || "/")
}

/** Native pages that have a B2B counterpart, with the counterpart's path. */
const SPACE_PAGES: ReadonlyArray<[string, string]> = [
  ["/orders", `${B2B_PATH}/orders`],
  ["/draft-orders", `${B2B_PATH}/draft-orders`],
  ["/customers", `${B2B_PATH}/buyers`],
  ["/price-lists", `${B2B_PATH}/price-lists`],
  ["/promotions", `${B2B_PATH}/promotions`],
  ["/campaigns", `${B2B_PATH}/campaigns`],
]

function matchPage(path: string, page: string): string | null {
  if (path === page) {
    return ""
  }
  return /^[/?#]/.test(path.slice(page.length)) && path.startsWith(page)
    ? path.slice(page.length)
    : null
}

/**
 * A link of the native screens, kept inside the current space: in the B2B
 * space an absolute link to orders, customers, price lists or promotions
 * goes to the B2B page. Relative links and other pages are unchanged.
 */
export function toSpacePath(space: CommerceSpace, to: string): string {
  if (space !== "b2b" || !to.startsWith("/")) {
    return to
  }
  for (const [native, b2b] of SPACE_PAGES) {
    const rest = matchPage(to, native)
    if (rest !== null) {
      return `${b2b}${rest}`
    }
  }
  return to
}

/** Optional generic plugins retain their standard Medusa routes outside Manta.
 * B2B-only Manta selects their registered adapters without requiring a Core import
 * or capability probe inside independently installed plugins.
 */
export function b2bPluginRedirect(pathname: string, routes: readonly string[]): string | null {
  for (const native of ["/bank-transfers", "/documents"]) {
    const target = `${B2B_PATH}${native}`
    const rest = matchPage(pathname, native)
    if (rest !== null && routes.some(route => normalizeRoutePath(route) === target)) {
      return `${target}${rest}`
    }
  }
  return null
}

/**
 * Where a B2C page leads when the store sells B2B only, or null when the
 * page is not a B2C page. Customer groups have no B2B counterpart: their
 * pages lead to the company groups.
 */
export function b2bOnlyRedirect(pathname: string): string | null {
  if (matchPage(pathname, "/customer-groups") !== null) {
    return `${B2B_PATH}/company-groups`
  }
  const target = toSpacePath("b2b", pathname)
  return target === pathname ? null : target
}

/** Core routes placed in the B2B sidebar when registered by the plugin. */
export const B2B_PLUGIN_PAGES = {
  orders: `${B2B_PATH}/orders`,
  approvals: `${B2B_PATH}/approvals`,
  payments: `${B2B_PATH}/payments`,
  drafts: `${B2B_PATH}/draft-orders`,
  salesProposals: `${B2B_PATH}/sales-proposals`,
  invitations: `${B2B_PATH}/invitations`,
  admissionRequests: `${B2B_PATH}/admission-requests`,
  carts: `${B2B_PATH}/carts`,
  companies: `${B2B_PATH}/companies`,
  buyers: `${B2B_PATH}/buyers`,
  companyGroups: `${B2B_PATH}/company-groups`,
  reservations: `${B2B_PATH}/reservations`,
  priceLists: `${B2B_PATH}/price-lists`,
  promotions: `${B2B_PATH}/promotions`,
  campaigns: `${B2B_PATH}/campaigns`,
  companyCredit: `${B2B_PATH}/company-credits`,
  companyWishlists: `${B2B_PATH}/company-wishlists`,
  productLists: `${B2B_PATH}/product-lists`,
  bankTransfer: `${B2B_PATH}/bank-transfers`,
  documents: `${B2B_PATH}/documents`,
} as const

function normalizeRoutePath(path: string): string {
  const withSlash = path.startsWith("/") ? path : `/${path}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash
}

/** Extension links already placed by the B2B sidebar. */
export const isOwnedMenuPath = (path: string): boolean => {
  const normalized = normalizeRoutePath(path)
  return normalized === B2B_PATH || Object.values(B2B_PLUGIN_PAGES).some((entry) => entry === normalized)
}

export type MenuLink = {
  /** i18n key of the label */
  label: string
  to: string
  icon?: MenuIcon
  containerOnly?: boolean
  items?: MenuLink[]
}

export type MenuIcon =
  | "orders"
  | "salesProposals"
  | "documents"
  | "approvals"
  | "carts"
  | "products"
  | "inventory"
  | "customers"
  | "companies"
  | "promotions"
  | "priceLists"
  | "payments"
  | "lists"
  | "rules"

export type MenuSection = {
  id: "catalog" | "b2c" | "b2b" | "native"
  /** i18n key of the separator heading, when the section has one */
  heading?: string
  links: MenuLink[]
}

export type SalesDeskSettings = {
  merchant_initiated: boolean
  merchant_cart?: boolean
  customer_initiated: boolean
  assistance: boolean
}

export type MenuAvailability = {
  salesDesk?: SalesDeskSettings
  /** Whether the Manta Core plugin answered the commerce settings. */
  b2b: boolean
  /** Routes registered by extensions, used for the plugin pages. */
  extensionRoutes: readonly string[]
}

const has = (routes: readonly string[], path: string) =>
  routes.some((route) => normalizeRoutePath(route) === path)

function catalogLinks(reservationPath = "/reservations"): MenuLink[] {
  return [
    {
      label: "products.domain",
      to: "/products",
      icon: "products",
      items: [
        { label: "collections.domain", to: "/collections" },
        { label: "categories.domain", to: "/categories" },
        { label: "productOptions.domain", to: "/product-options" },
      ],
    },
    {
      label: "inventory.domain",
      to: "/inventory",
      icon: "inventory",
      items: [{ label: "reservations.domain", to: reservationPath }],
    },
  ]
}

function b2cLinks(routes: readonly string[]): MenuLink[] {
  return [
    {
      label: "orders.domain",
      to: "/orders",
      icon: "orders",
      items: has(routes, "/draft-orders")
        ? [{ label: "b2b.menu.drafts", to: "/draft-orders" }]
        : [],
    },
    {
      label: "customers.domain",
      to: "/customers",
      icon: "customers",
      items: [{ label: "customerGroups.domain", to: "/customer-groups" }],
    },
    { label: "priceLists.domain", to: "/price-lists", icon: "priceLists" },
    {
      label: "promotions.domain",
      to: "/promotions",
      icon: "promotions",
      items: [{ label: "campaigns.domain", to: "/campaigns" }],
    },
  ]
}

export const hasSalesDesk = (routes: readonly string[]) =>
  has(routes, B2B_PLUGIN_PAGES.salesProposals)

function b2bLinks(routes: readonly string[], desk?: SalesDeskSettings): MenuLink[] {
  const link = (label: string, to: string): MenuLink => ({ label, to })
  // Promote registered children when a composition omits their usual parent.
  const group = (parent: MenuLink, children: MenuLink[]): MenuLink[] =>
    has(routes, parent.to) ? [{ ...parent, items: children }] : children
  const available = (label: string, to: string): MenuLink[] =>
    has(routes, to.split("?")[0]) ? [link(label, to)] : []

  const sales: MenuLink[] = [
    ...available("b2b.menu.drafts", B2B_PLUGIN_PAGES.drafts),
    ...available("b2b.menu.carts", B2B_PLUGIN_PAGES.carts),
    ...(desk?.merchant_initiated || desk?.merchant_cart ? available("b2b.menu.salesProposals", B2B_PLUGIN_PAGES.salesProposals + "?intent=prepared_order") : []),
    ...(desk?.customer_initiated ? available("b2b.menu.deskQuotes", B2B_PLUGIN_PAGES.salesProposals + "?intent=quote") : []),
    ...(desk?.assistance ? available("b2b.menu.deskAssistance", B2B_PLUGIN_PAGES.salesProposals + "?intent=assistance") : []),
  ]

  return [
    // Stable layout key only. Sales expands in place, even without Sales Desk.
    ...(sales.length ? [{
      ...link("b2b.menu.sales", B2B_PATH + "/sales"),
      containerOnly: true,
      icon: "salesProposals" as const,
      items: sales,
    }] : []),
    ...group({ ...link("orders.domain", B2B_PLUGIN_PAGES.orders), icon: "orders" }, []),
    ...group({ ...link("b2b.menu.companies", B2B_PLUGIN_PAGES.companies), icon: "companies" }, [
      ...available("b2b.menu.accessRequests", B2B_PLUGIN_PAGES.admissionRequests),
      ...available("b2b.menu.companyGroups", B2B_PLUGIN_PAGES.companyGroups),
      ...available("b2b.menu.companyCredit", B2B_PLUGIN_PAGES.companyCredit),
      ...available("b2b.menu.companyLists", B2B_PLUGIN_PAGES.companyWishlists),
    ]),
    ...group({ ...link("b2b.menu.buyers", B2B_PLUGIN_PAGES.buyers), icon: "customers" },
      available("b2b.menu.teamInvitations", B2B_PLUGIN_PAGES.invitations)),
    ...group({...link("b2b.menu.payments", B2B_PLUGIN_PAGES.payments), icon: "payments"},
      available("b2b.menu.bankTransfer", B2B_PLUGIN_PAGES.bankTransfer)),
    ...(has(routes, B2B_PLUGIN_PAGES.productLists) ? [{label: "b2b.menu.productLists", to: B2B_PLUGIN_PAGES.productLists, icon: "lists" as const}] : []),
    ...(has(routes, B2B_PLUGIN_PAGES.priceLists) ? [{
      label: "priceLists.domain",
      to: B2B_PLUGIN_PAGES.priceLists,
      icon: "priceLists" as const,
    }] : []),
    ...(has(routes, B2B_PLUGIN_PAGES.promotions) ? [{
      label: "promotions.domain",
      to: B2B_PLUGIN_PAGES.promotions,
      icon: "promotions" as const,
      items: has(routes, B2B_PLUGIN_PAGES.campaigns)
        ? [{ label: "campaigns.domain", to: B2B_PLUGIN_PAGES.campaigns }]
        : [],
    }] : []),
    ...(has(routes,B2B_PLUGIN_PAGES.approvals)?[{label:"b2b.menu.approvals",to:B2B_PLUGIN_PAGES.approvals,icon:"approvals" as const}]:[]),
    ...(has(routes,B2B_PLUGIN_PAGES.documents)?[{label:"b2b.menu.documents",to:B2B_PLUGIN_PAGES.documents,icon:"documents" as const}]:[]),
  ]
}

/**
 * The main menu. Without the Manta Core plugin it is the native menu. In mixed
 * mode the shared catalog comes first, then a B2C and a B2B section. A
 * B2B-only store has the catalog and the B2B entries, without headings.
 */
export function buildCommerceMenu(
  mode: CommerceMode,
  availability: MenuAvailability
): MenuSection[] {
  const routes = availability.extensionRoutes
  const reservationPath = availability.b2b && mode === "b2b_only" && has(routes, B2B_PLUGIN_PAGES.reservations)
    ? B2B_PLUGIN_PAGES.reservations
    : "/reservations"
  const catalog: MenuSection = { id: "catalog", links: catalogLinks(reservationPath) }

  if (!availability.b2b) {
    const [orders, customers, priceLists, promotions] = b2cLinks(routes)
    const [products, inventory] = catalog.links
    return [
      {
        id: "native",
        links: [orders, products, inventory, customers, promotions, priceLists],
      },
    ]
  }

  if (mode === "b2b_only") {
    return [catalog, { id: "b2b", links: b2bLinks(routes, availability.salesDesk) }]
  }

  return [
    catalog,
    { id: "b2c", heading: "b2b.menu.b2cHeading", links: b2cLinks(routes) },
    {
      id: "b2b",
      heading: "b2b.menu.b2bHeading",
      links: b2bLinks(routes, availability.salesDesk),
    },
  ]
}

export type CommerceSettingsResult = {
  status: "pending" | "success" | "error"
  mode?: CommerceMode
  /** HTTP status of the failed settings request */
  errorStatus?: number
}

export type CommerceMenuState =
  | { ready: false }
  | { ready: true; b2b: boolean; mode: CommerceMode }

/** Redirect only when Manta Core is available; generic Medusa plugins stay native. */
export function commercePageRedirect(state: CommerceMenuState, pathname: string, routes: readonly string[]): string | null | undefined {
  const pluginTarget = b2bPluginRedirect(pathname, routes)
  const target = pluginTarget ?? b2bOnlyRedirect(pathname)
  if (!target) return null
  if (!state.ready) return undefined
  if (!state.b2b || state.mode !== "b2b_only") return null
  return target
}

/**
 * What the menu shows from the commerce settings request. A 403 comes from
 * a user without access to the settings: the Manta Core answers, so both
 * spaces stay in the menu. Any other failure, such as the 404 of a store
 * without the plugin, leaves the native menu.
 */
export function commerceMenuState(
  result: CommerceSettingsResult
): CommerceMenuState {
  if (result.status === "pending") {
    return { ready: false }
  }
  if (result.status === "success") {
    return { ready: true, b2b: true, mode: result.mode ?? "mixed" }
  }
  return { ready: true, b2b: result.errorStatus === 403, mode: "mixed" }
}

/**
 * The space the global search queries. A B2B-only store searches its B2B
 * data from every page, shared catalog pages included. A mixed store
 * searches the space of the current route: B2B under /b2b, native elsewhere.
 * Without the Manta Core the search stays native.
 */
export function searchSpace(
  state: CommerceMenuState,
  pathname: string
): CommerceSpace {
  if (!state.ready || !state.b2b) {
    return "b2c"
  }
  return state.mode === "b2b_only" ? "b2b" : spaceOfPath(pathname)
}
