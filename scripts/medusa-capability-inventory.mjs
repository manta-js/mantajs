#!/usr/bin/env node
// Source inventory only: this script never calls a commerce endpoint or database.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const YAML = require("yaml");
const root = path.resolve(import.meta.dirname, "..");
const version = "2.22.5";
const out = path.join(root, "docs/b2b-guide");
const specs = path.join(root, "artifacts/b2b-guide/specs");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(specs, { recursive: true });
const verbs = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"];
const walk = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory()
            ? walk(path.join(dir, e.name))
            : [path.join(dir, e.name)],
        )
    : [];
const rel = (file) => path.relative(root, file);
const norm = (p) => p.replace(/\[[^\]]+\]|\{[^}]+\}/g, "{}");
const key = (method, p) => `${method} ${norm(p)}`;
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
const pkgDir = (name) => path.join(root, "node_modules/@medusajs", name);
const pkg = (name) =>
  JSON.parse(fs.readFileSync(path.join(pkgDir(name), "package.json"), "utf8"));
if (pkg("medusa").version !== version || pkg("draft-order").version !== version)
  throw Error("Pinned package version mismatch");
function scan(dir, compiled = true) {
  return walk(dir)
    .filter((f) => f.endsWith(compiled ? "/route.js" : "/route.ts"))
    .flatMap((file) => {
      const text = fs.readFileSync(file, "utf8");
      const route =
        "/" +
        path
          .relative(dir, path.dirname(file))
          .split(path.sep)
          .join("/")
          .replace(/\[([^\]]+)\]/g, "{$1}");
      const found = new Set();
      if (compiled)
        for (const m of text.matchAll(
          /exports\.(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*=/g,
        ))
          found.add(m[1]);
      else {
        for (const m of text.matchAll(
          /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g,
        ))
          found.add(m[1]);
        for (const m of text.matchAll(/export\s*\{([^}]+)\}/g))
          for (const item of m[1].split(",")) {
            const verb = item
              .trim()
              .split(/\s+as\s+/)
              .at(-1);
            if (verbs.includes(verb)) found.add(verb);
          }
      }
      if (!found.size) throw Error(`Unparsed route exports: ${file}`);
      return [...found].map((method) => ({
        method,
        path: route,
        sourceFile: rel(file),
      }));
    });
}
const installed = scan(path.join(pkgDir("medusa"), "dist/api"));
const draftRoutes = scan(
  path.join(pkgDir("draft-order"), ".medusa/server/src/api"),
);
const b2bRoutes = scan(path.join(root, "packages/core/src/api"), false);
const guidePath = path.join(out, "native-guide-index.json");
if (process.argv.includes("--refresh-docs") || !fs.existsSync(guidePath)) {
  const base = "https://docs.medusajs.com";
  const response = await fetch(`${base}/user-guide`);
  if (!response.ok) throw Error("User guide unavailable");
  const html = await response.text();
  const urls = [
    ...new Set(
      [...html.matchAll(/href="([^"#]*\/user-guide[^"#]*)"/g)]
        .map((m) => new URL(m[1].replaceAll("&amp;", "&"), base).href)
        .filter(
          (u) =>
            u.startsWith(base + "/user-guide") &&
            !u.includes("/_next/") &&
            !/\.(md|js|css|woff2?)(?:\?|$)/.test(u),
        ),
    ),
  ];
  if (!urls.includes(base + "/user-guide")) urls.unshift(base + "/user-guide");
  const pages = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        try {
          if (url === base + "/user-guide") {
            pages.push({
              url,
              title: "Medusa Admin User Guide",
              status: response.status,
              verified: true,
              sections: [
                ...html.matchAll(/<h[234][^>]*>(.*?)<\/h[234]>/gs),
              ].map((m) => m[1].replace(/<[^>]+>/g, "")),
              contentSha256: hash(html),
            });
            continue;
          }
          const res = await fetch(url + ".md");
          const body = await res.text();
          pages.push({
            url,
            title: body.match(/^#\s+(.+)$/m)?.[1] ?? url.split("/").at(-1),
            status: res.status,
            verified: res.ok,
            sections: [...body.matchAll(/^#{2,4}\s+(.+)$/gm)]
              .map((m) => m[1])
              .filter((t) => t !== "Submitting Feedback"),
            contentSha256: hash(body),
          });
        } catch (e) {
          pages.push({ url, verified: false, error: e.message });
        }
      }
    }),
  );
  if (pages.filter((p) => p.verified).length < 30)
    throw Error("Incomplete guide index");
  fs.writeFileSync(
    guidePath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: base + "/user-guide",
        scope:
          "Live official documentation, not version-pinned; API source is independently pinned.",
        pages: pages.sort((a, b) => a.url.localeCompare(b.url)),
      },
      null,
      2,
    ) + "\n",
  );
}
const guides = JSON.parse(fs.readFileSync(guidePath));
const guideSet = new Set(
  guides.pages.filter((x) => x.verified).map((x) => x.url),
);
const familyGuide = {
  orders: "orders",
  "draft-orders": "orders/draft-orders",
  "order-edits": "orders/edit",
  "order-changes": "orders/edit",
  returns: "orders/returns",
  claims: "orders/claims",
  exchanges: "orders/exchanges",
  payments: "orders/payments",
  "payment-collections": "orders/payments",
  fulfillments: "orders/fulfillments",
  products: "products",
  "product-variants": "products/variants",
  "product-options": "products/options",
  collections: "products/collections",
  "product-categories": "products/categories",
  "inventory-items": "inventory",
  reservations: "inventory/reservations",
  customers: "customers",
  "customer-groups": "customers/groups",
  promotions: "promotions",
  campaigns: "promotions/campaigns",
  "price-lists": "price-lists",
  "gift-cards": "loyalty/gift-cards",
  "store-credit-accounts": "loyalty/store-credits",
  locales: "settings/translations",
  translations: "settings/translations",
  stores: "settings/store",
  users: "settings/users",
  invites: "settings/users/invites",
  regions: "settings/regions",
  "tax-regions": "settings/tax-regions",
  "tax-rates": "settings/tax-regions",
  "return-reasons": "settings/return-reasons",
  "refund-reasons": "settings/refund-reasons",
  "sales-channels": "settings/sales-channels",
  "product-types": "settings/product-types",
  "product-tags": "settings/product-tags",
  "property-labels": "settings/property-labels",
  "stock-locations": "settings/locations-and-shipping/locations",
  "shipping-profiles": "settings/locations-and-shipping/shipping-profiles",
  "shipping-option-types":
    "settings/locations-and-shipping/shipping-option-types",
  "shipping-options": "settings/locations-and-shipping",
  "fulfillment-sets": "settings/locations-and-shipping",
  "fulfillment-providers": "settings/locations-and-shipping",
  "search-indexes": "settings/search",
  search: "settings/search",
  "api-keys": "settings/developer/publishable-api-keys",
  "workflows-executions": "settings/developer/workflows",
  views: "tips/table-views",
  layouts: "tips/layout-configurations",
};
const sources = [];
const specOps = [];
const authSpec = [];
for (const scope of ["admin", "store"]) {
  const url = `https://raw.githubusercontent.com/medusajs/medusa/v${version}/www/apps/api-reference/specs/${scope}/openapi.full.yaml`;
  const file = path.join(specs, `${scope}-${version}.yaml`);
  if (process.argv.includes("--refresh-specs") || !fs.existsSync(file)) {
    const r = await fetch(url);
    if (!r.ok) throw Error(`Spec unavailable ${url}`);
    fs.writeFileSync(file, await r.text());
  }
  const bytes = fs.readFileSync(file);
  sources.push({
    scope,
    url,
    file: rel(file),
    sha256: hash(bytes),
    bytes: bytes.length,
  });
  const spec = YAML.parse(bytes.toString());
  for (const [p, methods] of Object.entries(spec.paths))
    for (const [method, operation] of Object.entries(methods))
      if (verbs.includes(method.toUpperCase())) {
        const row = {
          method: method.toUpperCase(),
          path: p,
          operationId: operation.operationId,
          summary: operation.summary,
          tags: operation.tags ?? [],
          specScope: scope,
        };
        (p.startsWith("/auth/") ? authSpec : specOps).push(row);
      }
}
const installedMap = new Map(
  [...installed, ...draftRoutes].map((r) => [key(r.method, r.path), r]),
);
const merged = new Map();
for (const o of specOps)
  merged.set(key(o.method, o.path), {
    ...o,
    specDocumented: true,
    ...(installedMap.get(key(o.method, o.path)) ?? {}),
  });
for (const o of [...installed, ...draftRoutes].filter((o) =>
  /^\/(admin|store)\//.test(o.path),
))
  if (!merged.has(key(o.method, o.path)))
    merged.set(key(o.method, o.path), { ...o, specDocumented: false });
function adapter(o) {
  const s = o.path.split("/")[1],
    p = o.path;
  if (s === "admin" && p === "/admin/orders") return "/admin/b2b/orders";
  if (
    s === "admin" &&
    o.method === "GET" &&
    /^\/admin\/orders\/\{[^}]+\}$/.test(p)
  )
    return "/admin/b2b/orders/{order_id}";
  if (s === "admin" && p === "/admin/orders/export")
    return "/admin/b2b/orders/export";
  if (s === "admin" && p.startsWith("/admin/draft-orders"))
    return p.replace("/admin/draft-orders", "/admin/b2b/draft-orders");
  if (s === "store" && p === "/store/shipping-options")
    return "/store/b2b/companies/{company_id}/carts/{cart_id}/shipping-options";
  if (
    s === "store" &&
    /^\/store\/payment-collections\/\{[^}]+\}\/payment-sessions$/.test(p)
  )
    return "/store/b2b/companies/{company_id}/carts/{cart_id}/payment-sessions";
  if (
    s === "store" &&
    /^\/store\/payment-collections\/\{[^}]+\}\/payment-sessions\/\{[^}]+\}$/.test(
      p,
    )
  )
    return "/store/b2b/companies/{company_id}/carts/{cart_id}/payment-sessions/{session_id}";
  if (
    s === "store" &&
    [
      "products",
      "product-variants",
      "shipping-options",
      "payment-collections",
      "returns",
    ].some((f) => p.startsWith("/store/" + f))
  )
    return p.replace("/store/", "/store/b2b/companies/{company_id}/");
  if (s === "store" && p.startsWith("/store/orders"))
    return p
      .replace("/store/orders", "/store/b2b/companies/{company_id}/orders")
      .replace("{id}", "{order_id}");
  if (s === "store" && p.startsWith("/store/carts"))
    return p
      .replace("/store/carts", "/store/b2b/companies/{company_id}/carts")
      .replace("{id}", "{cart_id}")
      .replace("{line_id}", "{line_id}");
  return null;
}
const operations = [...merged.values()]
  .map((o) => {
    const scope = o.path.split("/")[1],
      family = o.path.split("/")[2];
    const candidate = adapter(o);
    const mappedMethod =
      o.method === "DELETE" &&
      o.path.endsWith("/promotions") &&
      o.scope !== "admin" &&
      o.path.startsWith("/store/carts/")
        ? "POST"
        : o.method;
    const mapped =
      candidate &&
      b2bRoutes.find(
        (r) => r.method === mappedMethod && norm(r.path) === norm(candidate),
      );
    const identity =
      (scope === "store" && ["customers"].includes(family)) ||
      ["customers", "users", "customer-groups", "invites"].includes(family);
    const guideCandidate =
      "https://docs.medusajs.com/user-guide/" + (familyGuide[family] ?? "");
    const guide = guideSet.has(guideCandidate) ? guideCandidate : null;
    return {
      ...o,
      id: `${scope}:${o.method.toLowerCase()}:${o.path}`,
      scope,
      family,
      source: {
        package: o.sourceFile ? "@medusajs/medusa" : null,
        version,
        installed: !!o.sourceFile,
        pinnedSpec: o.specDocumented,
      },
      officialDocUrl: `https://docs.medusajs.com/api/${scope}`,
      officialSourceUrl: o.sourceFile
        ? `https://github.com/medusajs/medusa/blob/v${version}/packages/medusa/src/api${o.path.replace(/\{([^}]+)\}/g, "[$1]")}/route.ts`
        : sources.find((s) => s.scope === scope)?.url,
      userguideUrl: guide,
      uiAvailability: {
        status: guide ? "FAMILY_DOCUMENTED" : "UNVERIFIED",
        operationStatus: "UNVERIFIED",
        evidence: guide,
        note:
          scope === "store"
            ? "Store API requires a storefront; native Admin documentation does not prove storefront UI coverage."
            : "Linked guide proves family documentation only; no runtime UI receipt for this operation.",
      },
      b2bStrategy: identity
        ? "identity-native"
        : candidate
          ? "company-adapter"
          : "shared-native",
      mappedB2BPath: mapped?.path ?? null,
      mappedB2BMethod: mapped?.method ?? null,
      mappedB2BBody:
        mappedMethod !== o.method
          ? { promo_codes: ["CODE"], action: "remove" }
          : null,
      mappingNote:
        o.path.includes("/payment-collections/") &&
        candidate?.includes("/carts/")
          ? "Utiliser le cart_id du panier associé à la collection ; la route vérifie l’appartenance et la session."
          : o.path === "/store/shipping-options"
            ? "Le cart_id passe dans le chemin Company plutôt que dans la query."
            : mappedMethod !== o.method
              ? "Le retrait utilise POST avec action=remove."
              : null,
      b2bCoverage: !o.sourceFile
        ? "OPTIONAL_PLUGIN_NOT_QUALIFIED"
        : candidate
          ? mapped
            ? "ADAPTER_SOURCE_PRESENT"
            : "ADAPTER_GAP"
          : "NATIVE_REUSE_REQUIRES_VERIFICATION",
      proofStatus: "UNVERIFIED",
    };
  })
  .sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
  );
const familySummary = Object.values(Object.groupBy(operations, (o) => o.family))
  .map((rows) => ({
    family: rows[0].family,
    total: rows.length,
    installed: rows.filter((o) => o.source.installed).length,
    specOnly: rows.filter((o) => !o.source.installed).length,
    userguideUrl: rows.find((o) => o.userguideUrl)?.userguideUrl ?? null,
  }))
  .sort((a, b) => a.family.localeCompare(b.family));
const draftFiles = walk(path.join(pkgDir("draft-order"), ".medusa/server/src"));
const result = {
  schemaVersion: 1,
  version,
  generatedAt: new Date().toISOString(),
  scope:
    "All Admin/Store exported installed routes UNION version-tagged official OpenAPI operations. Auth is separate. Source presence is not runtime proof.",
  sources,
  counts: {
    total: operations.length,
    admin: operations.filter((o) => o.scope === "admin").length,
    store: operations.filter((o) => o.scope === "store").length,
    installed: operations.filter((o) => o.source.installed).length,
    specOnly: operations.filter((o) => !o.source.installed).length,
    installedOnly: operations.filter((o) => !o.specDocumented).length,
    authInstalled: installed.filter((o) => o.path.startsWith("/auth/")).length,
    b2bAdapterSourceOperations: b2bRoutes.length,
  },
  draftOrderPlugin: {
    version: pkg("draft-order").version,
    apiRoutes: draftRoutes.length,
    adminFiles: draftFiles.filter((f) => f.includes("/admin/")).map(rel),
    note: "Installed plugin contributes Admin UI; native draft APIs are inventoried from medusa/dist/api/admin/draft-orders.",
  },
  auth: {
    installed: installed.filter((o) => o.path.startsWith("/auth/")),
    spec: authSpec,
  },
  familySummary,
  operations,
  b2bAdditions: b2bRoutes.map((o) => ({
    ...o,
    id: `b2b:${o.method.toLowerCase()}:${o.path}`,
    proofStatus: "UNVERIFIED",
  })),
  comparison: {
    specOnly: operations
      .filter((o) => !o.source.installed)
      .map((o) => ({ id: o.id, path: o.path, method: o.method })),
    installedOnly: operations
      .filter((o) => !o.specDocumented)
      .map((o) => ({ id: o.id, path: o.path, method: o.method })),
  },
  limitations: [
    "Official user-guide pages are live and not version-pinned.",
    "No API operation is claimed runtime-tested by source inventory.",
    "Gift card/store credit routes documented in pinned OAS may require optional Loyalty plugin absent from this installation.",
    "B2B strategy describes intended reuse or adapter requirement; mapped route source presence does not prove full parity.",
    "No API presence is treated as proof that a corresponding native UI operation exists.",
  ],
};
fs.writeFileSync(
  path.join(out, "native-capabilities.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    {
      counts: result.counts,
      families: familySummary.length,
      guidePages: guides.pages.length,
      missingGuideFamilies: familySummary
        .filter((f) => !f.userguideUrl)
        .map((f) => f.family),
    },
    null,
    2,
  ),
);
