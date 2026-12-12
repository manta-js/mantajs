import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { DEFAULT_ADMIN_SEARCH_ENTITY_NAMES } from "@medusajs/medusa/api/admin/search/search-entities";
import { adminSearchRoutesMiddlewares } from "@medusajs/medusa/api/admin/search/middlewares";
import { GET as nativeSearchRoute } from "../src/api/admin/search/route";
import { GET as b2bSearchRoute } from "../src/api/admin/b2b/search/route";
import middlewares from "../src/api/middlewares";
import { requireGlobalAdminContext } from "../src/lib/authorize-admin";

const fragments = (filters: Record<string, unknown>) =>
  Object.keys(filters)
    .map((key) => RawQueryFragment.getKnownFragment(key, false)?.sql)
    .filter(Boolean) as string[];

function harness({
  indexes,
  query = {},
}: {
  indexes?: { name: string; entity: string }[];
  query?: Record<string, unknown>;
}) {
  const graphs: any[] = [];
  const searches: any[] = [];
  const queryService = {
    async graph(args: any) {
      graphs.push(args);
      return {
        data: [{ id: `${args.entity}_1` }],
        metadata: { count: 7, skip: args.pagination.skip, take: args.pagination.take },
      };
    },
    async search(queries: any[]) {
      searches.push(...queries);
      return queries.map((q) => ({
        data: [{ id: `${q.entity}_hit` }],
        search_result: { metadata: { count: 3, skip: q.pagination.skip, take: q.pagination.take } },
      }));
    },
  };
  const scope = {
    resolve(key: string) {
      if (key === "search")
        return indexes ? { listIndexes: async () => indexes } : undefined;
      if (key === "query") return queryService;
      throw new Error(`unexpected ${key}`);
    },
  };
  const headers: Record<string, string> = {};
  let body: any;
  const req: any = {
    scope,
    auth_context: { actor_type: "user", actor_id: "user_1" },
    validatedQuery: query,
    queryConfig: { pagination: { skip: 20, take: 10 } },
  };
  const res: any = {
    setHeader: (key: string, value: string) => (headers[key] = value),
    json: (payload: any) => (body = payload),
  };
  return { req, res, graphs, searches, headers, body: () => body };
}

const graphOf = (graphs: any[], entity: string) =>
  graphs.filter((args) => args.entity === entity);

for (const [segment, route] of [
  ["personal", nativeSearchRoute],
  ["company", b2bSearchRoute],
] as const) {
  test(`Company-only index preserves native catalogue and scoped commerce defaults (${segment})`, async () => {
    const h = harness({
      indexes: [{ name: "b2b_company", entity: "b2b_company" }],
      query: { q: "Canvas" },
    });
    await route(h.req, h.res);
    const { results } = h.body();
    assert.ok(
      results.some((group: any) => group.entity === "product"),
      "Installing the Company index must not hide native catalogue search",
    );
    const [product] = graphOf(h.graphs, "product");
    assert.equal(product.filters.q, "Canvas");
    assert.deepEqual(fragments(product.filters), []);
    const [order] = graphOf(h.graphs, "order");
    assert.match(fragments(order.filters)[0], segment === "personal" ? /^not \(exists/ : /^exists/);
    assert.ok(results.some((group: any) => group.entity === "b2b_company"));
    assert.deepEqual(h.searches.map((query) => query.entity), ["b2b_company"]);
  });
}

test("native search scopes commerce entities in SQL and keeps the rest native", async () => {
  const h = harness({ query: { q: "#42" } });
  await nativeSearchRoute(h.req, h.res);
  const { results } = h.body();
  assert.deepEqual(
    results.map((group: any) => group.entity),
    DEFAULT_ADMIN_SEARCH_ENTITY_NAMES,
  );
  assert.equal(h.headers["Cache-Control"], "private, no-store");

  const [order] = graphOf(h.graphs, "order");
  assert.equal(order.filters.q, "42");
  assert.equal(order.filters.is_draft_order, false);
  assert.deepEqual(order.pagination, { skip: 20, take: 10 });
  assert.deepEqual(order.fields, ["id", "display_id", "email"]);
  const [orderSql] = fragments(order.filters);
  assert.match(orderSql, /^not \(exists/);
  assert.match(orderSql, /b2b_order_placement/);

  const [customer] = graphOf(h.graphs, "customer");
  assert.match(fragments(customer.filters)[0], /b2b_buyer/);
  const [priceList] = graphOf(h.graphs, "price_list");
  assert.match(fragments(priceList.filters)[0], /"b2c"/);
  const [promotion] = graphOf(h.graphs, "promotion");
  assert.match(fragments(promotion.filters)[0], /'b2c'/);

  // Shared catalog: native fallback, no segment predicate.
  for (const entity of ["product", "customer_group", "region"]) {
    const [shared] = graphOf(h.graphs, entity);
    assert.equal(shared.filters.q, "#42");
    assert.deepEqual(fragments(shared.filters), []);
  }
  const group = results.find((g: any) => g.entity === "order");
  assert.deepEqual(group, {
    entity: "order",
    data: [{ id: "order_1" }],
    count: 7,
    offset: 20,
    limit: 10,
  });
});

test("index aliases resolve through listIndexes: commerce indexes are never read", async () => {
  const h = harness({
    indexes: [
      { name: "orders_idx", entity: "order" },
      { name: "b2b_company", entity: "b2b_company" },
      { name: "product", entity: "product" },
      { name: "customer", entity: "customer" },
    ],
    query: { q: "acme" },
  });
  await nativeSearchRoute(h.req, h.res);
  const { results } = h.body();
  assert.deepEqual(
    results.map((group: any) => group.entity),
    [...DEFAULT_ADMIN_SEARCH_ENTITY_NAMES, "orders_idx", "b2b_company"],
  );
  assert.deepEqual(
    h.searches.map((search) => search.entity),
    ["product", "b2b_company"],
  );
  const [order] = graphOf(h.graphs, "order");
  assert.equal(order.filters.is_draft_order, false);
  assert.equal(fragments(order.filters).length, 1);
  assert.equal(results.find((group: any) => group.entity === "orders_idx").count, 7);
  const [customer] = graphOf(h.graphs, "customer");
  assert.match(fragments(customer.filters)[0], /b2b_buyer/);
});

test("explicit entities keep the caller order", async () => {
  const h = harness({ query: { entity: ["promotion", "product", "order"] } });
  await nativeSearchRoute(h.req, h.res);
  assert.deepEqual(
    h.body().results.map((group: any) => group.entity),
    ["promotion", "product", "order"],
  );
  assert.equal(graphOf(h.graphs, "order")[0].filters.q, undefined);
});

test("B2B search scopes commerce to Company records and keeps the common catalog", async () => {
  const h = harness({ query: { q: "acme" } });
  await b2bSearchRoute(h.req, h.res);
  const { results } = h.body();
  // Native catalogue and commerce defaults stay available.
  assert.deepEqual(
    results.map((group: any) => group.entity),
    DEFAULT_ADMIN_SEARCH_ENTITY_NAMES,
  );
  const [orderSql] = fragments(graphOf(h.graphs, "order")[0].filters);
  assert.match(orderSql, /^exists \(\s*select 1 from b2b_order_context/);
  assert.doesNotMatch(orderSql, /b2b_order_placement/);
  const customerScope = fragments(graphOf(h.graphs, "customer")[0].filters)[0];
  assert.match(customerScope, /^\(exists/);
  assert.match(customerScope, /b2b_buyer.*deleted_at is null/s);
  assert.match(customerScope, /or exists.*b2b_company_invitation.*accepted_customer_id/s);
  assert.doesNotMatch(fragments(graphOf(h.graphs, "customer")[0].filters)[0], /^not/);
  assert.match(fragments(graphOf(h.graphs, "price_list")[0].filters)[0], /"b2b"/);
  assert.doesNotMatch(fragments(graphOf(h.graphs, "price_list")[0].filters)[0], /"b2c"/);
  assert.match(fragments(graphOf(h.graphs, "promotion")[0].filters)[0], /'b2b'/);
  assert.doesNotMatch(fragments(graphOf(h.graphs, "promotion")[0].filters)[0], /'b2c'/);
  assert.equal(h.searches.length, 0);

  // Shared catalog: native fallback, no segment predicate, native group shape.
  for (const entity of ["product", "customer_group", "region"]) {
    const [shared] = graphOf(h.graphs, entity);
    assert.equal(shared.filters.q, "acme");
    assert.deepEqual(fragments(shared.filters), []);
  }
  assert.deepEqual(
    results.find((group: any) => group.entity === "product"),
    { entity: "product", data: [{ id: "product_1" }], count: 7, offset: 20, limit: 10 },
  );
});

test("B2B search with explicit product and order: shared product, Company orders", async () => {
  const h = harness({ query: { q: "acme", entity: ["product", "order"] } });
  await b2bSearchRoute(h.req, h.res);
  assert.deepEqual(
    h.body().results.map((group: any) => group.entity),
    ["product", "order"],
  );
  assert.deepEqual(
    h.graphs.map((args) => args.entity).sort(),
    ["order", "product"],
  );
  assert.deepEqual(fragments(graphOf(h.graphs, "product")[0].filters), []);
  const [orderSql] = fragments(graphOf(h.graphs, "order")[0].filters);
  assert.match(orderSql, /^exists \(\s*select 1 from b2b_order_context/);

  const only = harness({ query: { entity: ["product"] } });
  await b2bSearchRoute(only.req, only.res);
  assert.deepEqual(only.body().results.map((group: any) => group.entity), ["product"]);
  assert.deepEqual(only.graphs.map((args) => args.entity), ["product"]);
});

test("B2B search with indexes: shared indexes stay native, commerce indexes are never read", async () => {
  const h = harness({
    indexes: [
      { name: "orders_idx", entity: "order" },
      { name: "product", entity: "product" },
    ],
    query: { q: "acme" },
  });
  await b2bSearchRoute(h.req, h.res);
  assert.deepEqual(
    h.body().results.map((group: any) => group.entity),
    [...DEFAULT_ADMIN_SEARCH_ENTITY_NAMES, "orders_idx"],
  );
  assert.deepEqual(h.searches.map((search) => search.entity), ["product"]);
  const [orderSql] = fragments(graphOf(h.graphs, "order")[0].filters);
  assert.match(orderSql, /^exists \(\s*select 1 from b2b_order_context/);
});

test("B2B search reuses the native search validator and authentication", () => {
  const routes = middlewares.routes!.filter(
    (route) => route.matcher === "/admin/b2b/search",
  );
  assert.equal(routes.length, 1);
  // defineMiddlewares normalizes the native `method` into `methods`.
  assert.deepEqual(routes[0].methods, ["GET"]);
  // The global-context check precedes the unchanged native chain.
  const [native] = adminSearchRoutesMiddlewares;
  assert.equal(native.matcher, "/admin/search");
  assert.equal(routes[0].middlewares![0], requireGlobalAdminContext);
  assert.deepEqual(routes[0].middlewares!.slice(1), native.middlewares);
});
