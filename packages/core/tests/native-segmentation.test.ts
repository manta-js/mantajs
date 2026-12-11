import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  b2bCustomerFilter,
  buyerCustomerFilter,
  customerGroupFields,
  guardB2BOrderResource,
  guardB2CCustomerGroupMembers,
  guardBuyerResource,
  guardNativeCustomerResource,
  guardNativeOrderResource,
  restrictNativeCustomerExport,
  restrictNativeCustomerList,
  restrictNativeDraftOrderList,
  segmentedResourceId,
  withB2CMembers,
} from "../src/lib/native-segmentation";
import middlewares from "../src/api/middlewares";

const response = { setHeader() {} } as any;
const fragment = (filters: Record<string, unknown>) => {
  const keys = Object.keys(filters).filter((key) =>
    RawQueryFragment.getKnownFragment(key, false),
  );
  assert.equal(keys.length, 1);
  return RawQueryFragment.getKnownFragment(keys[0], false)!;
};
/** `pending`: Company orders whose live placement precedes their attribution. */
function scope({
  contexts = [] as any[],
  customers = [] as any[],
  orders = [] as any[],
  pending = [] as string[],
} = {}) {
  const graphs: any[] = [];
  const sql: { query: string; bindings: unknown[] }[] = [];
  return {
    graphs,
    sql,
    scope: {
      resolve: (key: string) =>
        key === "b2b_core"
          ? {
              listOrderContexts: async ({ order_id }: any) =>
                contexts.filter((c) => c.order_id === order_id),
            }
          : {
              raw: async (query: string, bindings: string[]) => {
                sql.push({ query, bindings });
                const id = bindings[0];
                const origin =
                  contexts.some((c) => c.order_id === id) || pending.includes(id);
                return { rows: origin ? [{ id }] : [] };
              },
              graph: async (input: any) => {
                graphs.push(input);
                return {
                  data: input.entity === "order" ? orders : customers,
                };
              },
            },
    },
  };
}
async function run(middleware: any, req: any) {
  let continued = false;
  await middleware(req, response, (error?: unknown) => {
    if (error) throw error;
    continued = true;
  });
  return continued;
}

test("resource IDs come from the requested path, never from query or headers", () => {
  const prefix = /^\/admin\/orders\//;
  assert.equal(
    segmentedResourceId("/admin/orders/order_1/fulfillments?id=x", prefix),
    "order_1",
  );
  assert.equal(segmentedResourceId("/admin/orders/export", prefix), undefined);
  assert.equal(segmentedResourceId("/admin/orders", prefix), undefined);
  assert.equal(
    segmentedResourceId("/admin/orders/order%5F2/preview", prefix),
    "order_2",
  );
});

test("native order and draft resources answer 404 for a Company attribution", async () => {
  const { scope: s } = scope({
    contexts: [{ order_id: "order_company", company_id: "company_A" }],
  });
  for (const originalUrl of [
    "/admin/orders/order_company",
    "/admin/orders/order_company/fulfillments",
    "/admin/orders/order_company/preview?b2b=1",
    "/admin/draft-orders/order_company/convert-to-order",
    "/admin/draft-orders/order_company/edit/items",
  ])
    await assert.rejects(
      run(guardNativeOrderResource, {
        originalUrl,
        method: "POST",
        headers: { "x-b2b-scope": "company" },
        query: { company_id: "company_A" },
        scope: s,
      }),
      (error: any) => error.type === "not_found",
    );
  assert.equal(
    await run(guardNativeOrderResource, {
      originalUrl: "/admin/orders/order_personal/cancel",
      method: "POST",
      scope: s,
    }),
    true,
  );
  const pending = scope({ pending: ["order_pending"] });
  for (const originalUrl of [
    "/admin/orders/order_pending",
    "/admin/order-edits/order_pending",
  ])
    await assert.rejects(
      run(guardNativeOrderResource, { originalUrl, method: "GET", scope: pending.scope }),
      (error: any) => error.type === "not_found",
    );
  assert.match(pending.sql[0].query, /from "order" o where o\.id = \?/);
  assert.match(pending.sql[0].query, /b2b_order_context ctx/);
  assert.match(pending.sql[0].query, /b2b_order_placement placement/);
  assert.equal(
    await run(guardNativeOrderResource, {
      originalUrl: "/admin/orders/export",
      method: "POST",
      scope: {
        resolve() {
          throw Error("export is a collection route");
        },
      },
    }),
    true,
  );
});

test("B2B order prefix reads Company orders and drafts, writes confirmed orders only", async () => {
  const company = scope({
    contexts: [{ order_id: "order_company", company_id: "company_A" }],
    orders: [{ id: "order_company", is_draft_order: false }],
  });
  for (const [originalUrl, method] of [
    ["/admin/b2b/orders/order_company", "GET"],
    ["/admin/b2b/orders/order_company", "POST"],
    ["/admin/b2b/orders/order_company/fulfillments", "POST"],
  ])
    assert.equal(
      await run(guardB2BOrderResource, { originalUrl, method, scope: company.scope }),
      true,
      `${method} ${originalUrl}`,
    );
  const personal = scope();
  await assert.rejects(
    run(guardB2BOrderResource, {
      originalUrl: "/admin/b2b/orders/order_personal/cancel",
      method: "POST",
      query: { company_id: "company_A" },
      scope: personal.scope,
    }),
    (error: any) => error.type === "not_found",
  );
  // Native SDK draft detail reads the order and its preview through this prefix.
  const draft = scope({
    contexts: [{ order_id: "draft_company", company_id: "company_A" }],
    orders: [{ id: "draft_company", is_draft_order: true }],
  });
  for (const [originalUrl, method] of [
    ["/admin/b2b/orders/draft_company", "GET"],
    ["/admin/b2b/orders/draft_company", "HEAD"],
    ["/admin/b2b/orders/draft_company/preview", "GET"],
    ["/admin/b2b/orders/draft_company/changes?b2b=1", "GET"],
  ])
    assert.equal(
      await run(guardB2BOrderResource, { originalUrl, method, scope: draft.scope }),
      true,
      `${method} ${originalUrl}`,
    );
  // Draft writes stay on /admin/b2b/draft-orders and its provenance validators.
  for (const [originalUrl, method] of [
    ["/admin/b2b/orders/draft_company", "POST"],
    ["/admin/b2b/orders/draft_company", "DELETE"],
    ["/admin/b2b/orders/draft_company/cancel", "POST"],
    ["/admin/b2b/orders/draft_company/archive", "POST"],
    ["/admin/b2b/order-edits/draft_company", "POST"],
    ["/admin/b2b/order-edits/draft_company", "DELETE"],
  ])
    await assert.rejects(
      run(guardB2BOrderResource, { originalUrl, method, scope: draft.scope }),
      (error: any) => error.type === "not_found",
      `${method} ${originalUrl}`,
    );
  // Native B2C routes keep hiding the Company draft, reads included.
  for (const originalUrl of [
    "/admin/orders/draft_company",
    "/admin/orders/draft_company/preview",
    "/admin/draft-orders/draft_company",
  ])
    await assert.rejects(
      run(guardNativeOrderResource, { originalUrl, method: "GET", scope: draft.scope }),
      (error: any) => error.type === "not_found",
      originalUrl,
    );
  // Reads still need a Company attribution: personal and pending drafts answer 404.
  const unattributed = scope({
    pending: ["draft_pending"],
    orders: [{ id: "draft_personal", is_draft_order: true }],
  });
  for (const id of ["draft_personal", "draft_pending"])
    for (const method of ["GET", "HEAD", "POST"])
      await assert.rejects(
        run(guardB2BOrderResource, {
          originalUrl: `/admin/b2b/orders/${id}`,
          method,
          headers: { "x-b2b-scope": "company" },
          query: { company_id: "company_A" },
          scope: unattributed.scope,
        }),
        (error: any) => error.type === "not_found",
        `${method} ${id}`,
      );
  assert.equal(unattributed.graphs.length, 0);
  assert.equal(
    await run(guardB2BOrderResource, {
      originalUrl: "/admin/b2b/orders/export",
      method: "POST",
      scope: personal.scope,
    }),
    true,
  );
});

test("native draft order list keeps native filters and adds the personal predicate", async () => {
  const filters = { q: "Alice", status: ["draft"] };
  const req: any = {
    method: "GET",
    filterableFields: filters,
    scope: {
      resolve() {
        throw Error("Segmentation must stay in SQL");
      },
    },
  };
  assert.equal(await run(restrictNativeDraftOrderList, req), true);
  // The module service reads q from the top level only.
  assert.equal(req.filterableFields.q, "Alice");
  assert.deepEqual(req.filterableFields.$and[0], { status: ["draft"] });
  const sql = fragment(req.filterableFields.$and[1]).sql;
  assert.match(sql, /^not \(exists \(\s*select 1 from b2b_order_context/);
  assert.match(sql, /or exists \(\s*select 1 from b2b_order_placement/);
  assert.match(sql, /b2b_order_context/);
});

test("B2C customer predicate: no active Buyer link, or at least one personal order", () => {
  const sql = fragment(b2bCustomerFilter()).sql;
  assert.match(sql, /^\(/);
  assert.match(sql, /buyer.active = true/);
  assert.match(sql, /not exists \(\s*select 1 from b2b_buyer/);
  assert.match(sql, / or exists \(\s*select 1 from "order"/);
  assert.match(sql, /is_draft_order = false/);
  assert.match(sql, /and not \(exists \(\s*select 1 from b2b_order_context ctx\s*where ctx\.order_id = personal_order\.id/);
  // A pending Company order is not a personal order of its customer.
  assert.match(sql, /placement\.id = personal_order\.metadata->>'b2b_placement'/);
  assert.match(sql, /placement\.customer_id is not distinct from personal_order\.customer_id/);
  assert.match(sql, /deleted_at is null/);
  const buyer = fragment(buyerCustomerFilter()).sql;
  assert.match(buyer, /^exists \(\s*select 1 from b2b_buyer/);
});

test("native customer list keeps search and filters at the top level", async () => {
  const filters = { q: "alice", groups: ["cusgroup_1"] };
  const req: any = {
    method: "GET",
    filterableFields: filters,
    scope: {
      resolve() {
        throw Error("Segmentation must stay in SQL");
      },
    },
  };
  assert.equal(await run(restrictNativeCustomerList, req), true);
  assert.equal(req.filterableFields.q, "alice");
  assert.deepEqual(req.filterableFields.groups, ["cusgroup_1"]);
  assert.match(fragment(req.filterableFields).sql, /b2b_buyer/);
});

test("native customer export pins the B2C customers in a durable id filter", async () => {
  const f = scope({ customers: [{ id: "cus_alice" }, { id: "cus_carol" }] });
  const req: any = {
    method: "POST",
    filterableFields: { q: "a", groups: ["cusgroup_1"] },
    scope: f.scope,
  };
  assert.equal(await run(restrictNativeCustomerExport, req), true);
  assert.deepEqual(req.filterableFields, { id: ["cus_alice", "cus_carol"] });
  assert.equal(f.graphs.length, 1);
  assert.equal(f.graphs[0].entity, "customer");
  assert.equal(f.graphs[0].filters.q, "a");
  assert.deepEqual(f.graphs[0].filters.groups, ["cusgroup_1"]);
  assert.match(fragment(f.graphs[0].filters).sql, /b2b_buyer/);

  const none = scope({ customers: [] });
  const empty: any = { method: "POST", filterableFields: {}, scope: none.scope };
  assert.equal(await run(restrictNativeCustomerExport, empty), true);
  assert.equal(empty.filterableFields.id.length, 1);
  assert.doesNotMatch(empty.filterableFields.id[0], /^cus_/);
});

test("native customer export pages the B2C ids with a fresh predicate per page", async () => {
  const all = Array.from({ length: 2345 }, (_, i) => ({
    id: "cus_" + String(i).padStart(5, "0"),
  }));
  const graphs: any[] = [];
  const req: any = {
    method: "POST",
    filterableFields: { q: "a" },
    scope: {
      resolve: () => ({
        graph: async (input: any) => {
          graphs.push(input);
          const after = input.filters.$and?.[0]?.id?.$gt;
          const { take, order } = input.pagination;
          assert.deepEqual(order, { id: "ASC" });
          const rows = all.filter((c) => !after || c.id > after).slice(0, take);
          return { data: rows };
        },
      }),
    },
  };
  assert.equal(await run(restrictNativeCustomerExport, req), true);
  assert.deepEqual(req.filterableFields, { id: all.map((c) => c.id) });
  assert.equal(graphs.length, 3);
  const sqlKeys = graphs.map((g) => {
    assert.equal(g.filters.q, "a");
    assert.match(fragment(g.filters).sql, /b2b_buyer/);
    return Object.keys(g.filters).find((k) => k !== "q" && k !== "$and");
  });
  assert.equal(new Set(sqlKeys).size, 3, "raw predicate reused across pages");
  assert.equal(graphs[0].filters.$and, undefined);
  assert.equal(graphs[1].filters.$and[0].id.$gt, "cus_00999");
});

test("native customer resources answer 404 for Buyer-only customers", async () => {
  const buyerOnly = scope({ customers: [] });
  for (const originalUrl of [
    "/admin/customers/cus_buyer",
    "/admin/customers/cus_buyer/addresses",
    "/admin/customers/cus_buyer/customer-groups",
  ])
    await assert.rejects(
      run(guardNativeCustomerResource, {
        originalUrl,
        method: "GET",
        scope: buyerOnly.scope,
      }),
      (error: any) => error.type === "not_found",
    );
  const [lookup] = buyerOnly.graphs;
  assert.equal(lookup.entity, "customer");
  assert.equal(lookup.filters.id, "cus_buyer");
  assert.match(fragment(lookup.filters).sql, /b2b_buyer/);
  const personal = scope({ customers: [{ id: "cus_personal" }] });
  assert.equal(
    await run(guardNativeCustomerResource, {
      originalUrl: "/admin/customers/cus_personal",
      method: "POST",
      scope: personal.scope,
    }),
    true,
  );
  assert.equal(
    await run(guardNativeCustomerResource, {
      originalUrl: "/admin/customers/export",
      method: "POST",
      scope: {
        resolve() {
          throw Error("export is a collection route");
        },
      },
    }),
    true,
  );
});

test("Buyer prefix only reaches customers linked to a Company", async () => {
  const linked = scope({ customers: [{ id: "cus_buyer" }] });
  assert.equal(
    await run(guardBuyerResource, {
      originalUrl: "/admin/b2b/buyers/cus_buyer/addresses",
      method: "GET",
      scope: linked.scope,
    }),
    true,
  );
  assert.match(fragment(linked.graphs[0].filters).sql, /^exists/);
  await assert.rejects(
    run(guardBuyerResource, {
      originalUrl: "/admin/b2b/buyers/cus_personal",
      method: "GET",
      scope: scope().scope,
    }),
    (error: any) => error.type === "not_found",
  );
});

test("an address answers 404 under any customer other than its own, before the handler", async () => {
  // Every parent is valid in its segment: only the address ownership differs.
  const addresses = [
    { id: "addr_alice", customer_id: "cus_alice" },
    { id: "addr_bob", customer_id: "cus_bob" },
    { id: "addr_buyer", customer_id: "cus_buyer" },
  ];
  const lookups: any[] = [];
  const s = {
    resolve: () => ({
      graph: async (input: any) => {
        if (input.entity !== "customer_address")
          return { data: [{ id: input.filters.id }] };
        lookups.push(input.filters);
        return {
          data: addresses.filter(
            (a) =>
              a.id === input.filters.id && a.customer_id === input.filters.customer_id,
          ),
        };
      },
    }),
  };
  const guarded = (middleware: any, originalUrl: string, method: string) =>
    run(middleware, { originalUrl, method, scope: s });
  for (const method of ["GET", "POST", "DELETE"]) {
    for (const [middleware, originalUrl] of [
      // Same space, wrong parent.
      [guardNativeCustomerResource, "/admin/customers/cus_alice/addresses/addr_bob"],
      [guardBuyerResource, "/admin/b2b/buyers/cus_buyer/addresses/addr_alice"],
      // Cross commerce.
      [guardNativeCustomerResource, "/admin/customers/cus_alice/addresses/addr_buyer"],
      [guardNativeCustomerResource, "/admin/customers/cus_alice/Addresses/addr%5Fbuyer?x=1"],
    ] as const)
      await assert.rejects(
        guarded(middleware, originalUrl, method),
        (error: any) => error.type === "not_found",
        `${method} ${originalUrl}`,
      );
    assert.equal(
      await guarded(guardNativeCustomerResource, "/admin/customers/cus_alice/addresses/addr_alice", method),
      true,
    );
    assert.equal(
      await guarded(guardBuyerResource, "/admin/b2b/buyers/cus_buyer/addresses/addr_buyer/", method),
      true,
    );
  }
  assert.deepEqual(lookups.at(-1), { id: "addr_buyer", customer_id: "cus_buyer" });
  // Address collections keep the native behavior.
  const before = lookups.length;
  assert.equal(
    await guarded(guardNativeCustomerResource, "/admin/customers/cus_alice/addresses", "POST"),
    true,
  );
  assert.equal(lookups.length, before);
});

test("Customer groups only accept B2C customers", async () => {
  const req = (add: string[], found: any[]) =>
    ({
      method: "POST",
      validatedBody: { add, remove: ["cus_any"] },
      scope: scope({ customers: found }).scope,
    }) as any;
  assert.equal(
    await run(
      guardB2CCustomerGroupMembers,
      req(["cus_a", "cus_a"], [{ id: "cus_a" }]),
    ),
    true,
  );
  await assert.rejects(
    run(
      guardB2CCustomerGroupMembers,
      req(["cus_a", "cus_buyer"], [{ id: "cus_a" }]),
    ),
    (error: any) => error.type === "invalid_data",
  );
  assert.equal(
    await run(guardB2CCustomerGroupMembers, {
      method: "POST",
      validatedBody: { remove: ["cus_buyer"] },
      scope: {
        resolve() {
          throw Error("removal needs no lookup");
        },
      },
    }),
    true,
  );
});

test("customer group fields keep member fields apart from group fields", () => {
  assert.deepEqual(customerGroupFields(["name", "metadata"]), {
    group: ["name", "metadata"],
    members: undefined,
  });
  assert.deepEqual(customerGroupFields(["name", "customers.*"]), {
    group: ["id", "name"],
    members: ["id", "*"],
  });
  assert.deepEqual(customerGroupFields(["id", "customers.email", "customers"]), {
    group: ["id"],
    members: ["id", "email"],
  });
});

/** Group memberships, with the B2C filter evaluated like the database would. */
function groupScope(links: Record<string, string[]>, b2c: string[]) {
  const graphs: any[] = [];
  const remote: any[] = [];
  return {
    graphs,
    remote,
    scope: {
      resolve: (key: string) =>
        key === "remoteQuery"
          ? async (query: any) => {
              remote.push(query);
              // remoteQueryObjectFromString wraps the entry point in __value.
              const args = query.__value.customer_group.__args;
              const rows = Object.keys(links)
                .filter((id) => !args.filters?.id || args.filters.id === id)
                .map((id) => ({ id, name: id }));
              // Paginated lists carry metadata; refetches return the rows.
              return args.take === undefined
                ? rows
                : { rows, metadata: { count: 7, skip: 0, take: args.take } };
            }
          : {
              graph: async (input: any) => {
                graphs.push(input);
                if (input.entity === "customer_group")
                  return {
                    data: input.filters.id.map((id: string) => ({
                      id,
                      customers: (links[id] ?? []).map((c) => ({ id: c })),
                    })),
                  };
                return {
                  data: input.filters.id
                    .filter((id: string) => b2c.includes(id))
                    .map((id: string) => ({ id, email: `${id}@x` })),
                };
              },
            },
    },
  };
}

test("customer group members are read with the B2C filter; empty groups stay", async () => {
  const g = groupScope({ g1: ["cus_b2c", "cus_buyer"], g2: ["cus_buyer"], g3: [] }, [
    "cus_b2c",
  ]);
  const groups = await withB2CMembers(
    g.scope as any,
    [{ id: "g1" }, { id: "g2" }, { id: "g3" }],
    ["id", "email"],
  );
  assert.deepEqual(groups, [
    { id: "g1", customers: [{ id: "cus_b2c", email: "cus_b2c@x" }] },
    { id: "g2", customers: [] },
    { id: "g3", customers: [] },
  ]);
  const members = g.graphs.at(-1);
  assert.equal(members.entity, "customer");
  assert.deepEqual(members.fields, ["id", "email"]);
  assert.deepEqual(members.filters.id, ["cus_b2c", "cus_buyer"]);
  assert.match(String(fragment(members.filters).sql), /b2b_buyer/);
  // Without a member expansion, no member query runs.
  const untouched = groupScope({ g1: ["cus_buyer"] }, []);
  assert.deepEqual(await withB2CMembers(untouched.scope as any, [{ id: "g1" }], undefined), [
    { id: "g1" },
  ]);
  assert.equal(untouched.graphs.length, 0);
});

test("the native customer group list keeps group count and pagination", async () => {
  const { GET } = await import("../src/api/admin/customer-groups/route.ts");
  const g = groupScope({ g1: ["cus_b2c", "cus_buyer"], g2: ["cus_buyer"] }, ["cus_b2c"]);
  let body: any;
  await GET(
    {
      scope: g.scope,
      filterableFields: { name: "x" },
      queryConfig: {
        fields: ["id", "name", "customers.*"],
        pagination: { skip: 0, take: 2 },
      },
    } as any,
    { setHeader() {}, json: (b: any) => (body = b) } as any,
  );
  assert.deepEqual(body, {
    customer_groups: [
      { id: "g1", name: "g1", customers: [{ id: "cus_b2c", email: "cus_b2c@x" }] },
      { id: "g2", name: "g2", customers: [] },
    ],
    count: 7,
    offset: 0,
    limit: 2,
  });
  // The group query itself never selects members nor filters on them.
  const sent = JSON.stringify(g.remote[0]);
  assert.doesNotMatch(sent, /customers/);
  assert.match(sent, /"name":"x"/);
});

test("customer group detail and writes refetch B2C members only", async () => {
  const detail = await import("../src/api/admin/customer-groups/[id]/route.ts");
  const members = await import("../src/api/admin/customer-groups/[id]/customers/route.ts");
  const g = groupScope({ g1: ["cus_b2c", "cus_buyer"], g2: ["cus_buyer"] }, ["cus_b2c"]);
  const read = async (id: string) => {
    let body: any;
    await detail.GET(
      {
        scope: g.scope,
        params: { id },
        queryConfig: { fields: ["id", "name", "customers.id"] },
      } as any,
      { setHeader() {}, status: () => ({ json: (b: any) => (body = b) }) } as any,
    );
    return body.customer_group;
  };
  assert.deepEqual(await read("g1"), {
    id: "g1",
    name: "g1",
    customers: [{ id: "cus_b2c", email: "cus_b2c@x" }],
  });
  assert.deepEqual(await read("g2"), { id: "g2", name: "g2", customers: [] });
  await assert.rejects(read("missing"), (error: any) => error.type === "not_found");
  for (const remote of g.remote)
    assert.doesNotMatch(JSON.stringify(remote), /customers/);
  // Update, membership change and creation answer through the same refetch.
  for (const handler of [detail.POST, members.POST])
    assert.match(handler.toString(), /refetchB2CCustomerGroup/);
  assert.equal(typeof detail.DELETE, "function");
  // Removal of a legacy Buyer member is never refused by the add guard.
  assert.equal(
    await run(guardB2CCustomerGroupMembers, {
      validatedBody: { remove: ["cus_buyer"] },
      scope: {
        resolve() {
          throw Error("removal needs no lookup");
        },
      },
    }),
    true,
  );
});

test("guards follow the case-insensitive Express router", async () => {
  // Express routes /admin/ORDERS/:id to the native handler: the guard must see it too.
  const company = scope({
    contexts: [{ order_id: "order_company", company_id: "company_A" }],
  });
  for (const originalUrl of [
    "/admin/ORDERS/order_company",
    "/Admin/Draft-Orders/order_company/convert-to-order",
  ])
    await assert.rejects(
      run(guardNativeOrderResource, { originalUrl, method: "POST", scope: company.scope }),
      (error: any) => error.type === "not_found",
    );
  await assert.rejects(
    run(guardB2BOrderResource, {
      originalUrl: "/admin/B2B/Orders/order_personal",
      method: "GET",
      scope: scope().scope,
    }),
    (error: any) => error.type === "not_found",
  );
  await assert.rejects(
    run(guardNativeCustomerResource, {
      originalUrl: "/ADMIN/CUSTOMERS/cus_buyer",
      method: "GET",
      scope: scope().scope,
    }),
    (error: any) => error.type === "not_found",
  );
  await assert.rejects(
    run(guardBuyerResource, {
      originalUrl: "/admin/b2b/BUYERS/cus_personal",
      method: "GET",
      scope: scope().scope,
    }),
    (error: any) => error.type === "not_found",
  );
  const routes = (middlewares as any).routes as any[];
  for (const [fn, path] of [
    [guardNativeOrderResource, "/admin/ORDERS/o1"],
    [guardNativeOrderResource, "/admin/Draft-Orders/o1"],
    [guardB2BOrderResource, "/admin/B2B/orders/o1"],
    [guardNativeCustomerResource, "/admin/Customers/c1"],
    [guardBuyerResource, "/admin/b2b/Buyers/c1"],
  ] as const)
    assert.ok(
      routes.some(
        (route) =>
          route.middlewares.includes(fn) &&
          route.matcher instanceof RegExp &&
          route.matcher.test(path),
      ),
      path,
    );
  // Authorization matchers on /admin/b2b are regular expressions too.
  for (const route of routes)
    if (route.matcher instanceof RegExp)
      assert.ok(route.matcher.flags.includes("i"), String(route.matcher));
});

test("segmentation guards are registered for every native and B2B resource prefix", () => {
  const routes = (middlewares as any).routes as any[];
  const has = (fn: any, path: string, method = "GET") =>
    routes.some(
      (route) =>
        route.middlewares.includes(fn) &&
        // defineMiddlewares() normalizes `method` into `methods`.
        (!route.methods || route.methods.includes(method)) &&
        (route.matcher instanceof RegExp
          ? route.matcher.test(path)
          : route.matcher === path),
    );
  for (const [path, method] of [
    ["/admin/orders/o1", "GET"],
    ["/admin/orders/o1/fulfillments/f1/shipments", "POST"],
    ["/admin/draft-orders/o1", "DELETE"],
    ["/admin/draft-orders/o1/edit/items", "POST"],
  ])
    assert.ok(has(guardNativeOrderResource, path, method), path);
  assert.ok(has(guardB2BOrderResource, "/admin/b2b/orders/o1/cancel", "POST"));
  assert.ok(has(restrictNativeDraftOrderList, "/admin/draft-orders"));
  assert.ok(has(restrictNativeCustomerList, "/admin/customers"));
  assert.ok(
    has(restrictNativeCustomerExport, "/admin/customers/export", "POST"),
  );
  assert.ok(has(guardNativeCustomerResource, "/admin/customers/c1/addresses"));
  assert.ok(has(guardBuyerResource, "/admin/b2b/buyers/c1", "POST"));
  assert.ok(
    has(
      guardB2CCustomerGroupMembers,
      "/admin/customer-groups/:id/customers",
      "POST",
    ),
  );
  // Customer group members are filtered by the route queries, not by rewriting responses.
  assert.ok(
    routes.every(
      (route) =>
        !route.middlewares.some((m: any) => /CustomerGroupMembers$/.test(m.name)) ||
        route.matcher === "/admin/customer-groups/:id/customers",
    ),
  );
});
