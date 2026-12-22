import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { BigNumber, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { cartsCollection, cartDetail } from "../src/lib/admin-carts";

function harness(size: number, query: Record<string, unknown> = {}) {
  const contexts = Array.from({ length: size }, (_, i) => ({
    cart_id: `cart_${i}`,
    company_id: `company_${i % 3}`,
  }));
  const companies = Array.from({ length: Math.min(size, 3) }, (_, i) => ({
    id: `company_${i}`,
    name: `Company ${i}`,
    currency_code: "eur",
  }));
  const carts = contexts.map((ctx, i) => ({
    id: ctx.cart_id,
    email: i % 3 === 0 ? "cart@example.test" : null,
    customer: i % 3 === 1 ? { id: `cus_${i}`, email: "buyer@example.test", first_name: `Buyer ${i}`, last_name: "Contact" } : null,
    total: new BigNumber("123.45"),
    subtotal: 100,
    shipping_total: 20,
    tax_total: 3.45,
    currency_code: "eur",
    items: [
      {
        id: `item_${i}`,
        unit_price: 12.345,
        variant: { id: "var", product: { id: "prod", title: "Product" } },
      },
    ],
    shipping_address: { city: "Paris" },
    billing_address: null,
  }));
  const holds = contexts.flatMap((ctx, i) =>
    i % 4 === 3
      ? []
      : [
          {
            ...ctx,
            state: (["pending", "committed", "released"] as const)[i % 4],
            holder_module: "quotes",
            holder_ref: `quote_${i}`,
          },
        ],
  );
  const calls = {
    graph: [] as any[],
    companies: [] as any[],
    holds: [] as any[],
    contexts: [] as any[],
    retrieve: 0,
    state: 0,
  };
  function purchaseState(id: string) {
    const hold = holds.find((h) => h.cart_id === id);
    const state =
      hold?.state === "pending"
        ? "held"
        : hold?.state === "committed"
          ? "transferred"
          : "open";
    return {
      cart_id: id,
      state,
      company_id: state === "open" ? null : hold!.company_id,
      holder_module: state === "open" ? null : hold!.holder_module,
      holder_ref: state === "open" ? null : hold!.holder_ref,
    };
  }
  const svc = {
    async listCartActivities() { return []; },
    async listAndCountCartContexts(...args: any[]) {
      calls.contexts.push(args);
      return [contexts, 137];
    },
    async listCartContexts() {
      return contexts;
    },
    async listCompanies(...args: any[]) {
      calls.companies.push(args);
      return companies;
    },
    async listCartHolds(...args: any[]) {
      calls.holds.push(args);
      return holds;
    },
    async retrieveCompany(id: string) {
      calls.retrieve++;
      const company = companies.find((c) => c.id === id);
      if (!company)
        throw Object.assign(new Error("not found"), { type: "not_found" });
      return company;
    },
    async getPurchaseState(id: string) {
      calls.state++;
      return purchaseState(id);
    },
  };
  const graph = {
    async graph(args: any) {
      calls.graph.push(args);
      const ids = Array.isArray(args.filters.id)
        ? args.filters.id
        : [args.filters.id];
      return {
        data: carts
          .filter((c) => ids.includes(c.id))
          .reverse()
          .slice(0, args.pagination?.take ?? 20),
      };
    },
  };
  let body: any;
  const req: any = {
    query,
    params: { id: "cart_0" },
    scope: {
      resolve(key: string) {
        if (key === ContainerRegistrationKeys.PG_CONNECTION) return (table: string) => {
          assert.equal(table, "b2b_cart_activity");
          return {
            whereIn(keys: string[], ids: string[][]) {
              assert.deepEqual(keys, ["cart_id", "company_id"]);
              assert.deepEqual(ids, contexts.map(ctx => [ctx.cart_id, ctx.company_id]));
              return this;
            },
            whereNull() { return this; }, select() { return this; }, max() { return this; },
            async groupBy() { return [{ cart_id: "cart_0", at: "2026-12-17T10:00:00Z" }]; },
          };
        };
        if (key === "b2b_core") return svc;
        if (key === "query") return graph;
        throw new Error(key);
      },
    },
  };
  const res: any = {
    json(value: any) {
      body = value;
      return value;
    },
  };
  return {
    req,
    res,
    calls,
    svc,
    graph,
    carts,
    companies,
    contexts,
    holds,
    purchaseState,
    body: () => body,
  };
}

for (const size of [1, 20, 100])
  test(`collection batches ${size} carts without changing projections or units`, async () => {
    const h = harness(size, { offset: 7, limit: size });
    await cartsCollection(h.req, h.res);
    assert.equal(h.calls.graph.length, 1);
    assert.equal(h.calls.companies.length, 1);
    assert.equal(h.calls.holds.length, 1);
    assert.equal(h.calls.retrieve, 0);
    assert.equal(h.calls.state, 0);
    assert.deepEqual(h.calls.graph[0].filters, {
      id: h.contexts.map((c) => c.cart_id),
    });
    assert.equal(h.calls.graph[0].pagination.take, size);
    assert.deepEqual(h.calls.companies[0], [
      { id: h.companies.map((c) => c.id) },
      { take: h.companies.length },
    ]);
    assert.deepEqual(h.calls.holds[0], [
      { cart_id: h.contexts.map((c) => c.cart_id) },
      { take: size },
    ]);
    assert.deepEqual(h.body(), {
      carts: h.carts.map((cart, i) => ({
        ...cart,
        company: h.companies[i % 3],
        company_id: h.contexts[i].company_id,
        last_activity_at: i === 0 ? "2026-12-17T10:00:00.000Z" : null,
        purchase_state: h.purchaseState(cart.id),
        contact: cart.email ?? cart.customer?.email ?? null,
      })),
      count: 137,
      offset: 7,
      limit: size,
    });
    assert.equal(h.body().carts[0].total, h.carts[0].total);
    assert.equal(h.body().carts[0].items, h.carts[0].items);
    for (const field of [
      "total",
      "item_subtotal",
      "shipping_subtotal",
      "discount_total",
      "customer.id",
      "customer.email",
      "customer.first_name",
      "customer.last_name",
      "items.*",
      "items.variant.*",
      "items.variant.product.*",
      "shipping_address.*",
      "billing_address.*",
    ])
      assert.ok(h.calls.graph[0].fields.includes(field));
  });

test("empty page preserves count and avoids projection batches", async () => {
  const h = harness(0, { offset: 100 });
  await cartsCollection(h.req, h.res);
  assert.deepEqual(h.body(), { carts: [], count: 137, offset: 100, limit: 20 });
  assert.equal(
    h.calls.graph.length + h.calls.companies.length + h.calls.holds.length,
    0,
  );
});

for (const missing of ["cart", "company"])
  test(`missing ${missing} rejects entire page`, async () => {
    const h = harness(3);
    if (missing === "cart") h.carts.pop();
    else h.companies.pop();
    await assert.rejects(
      () => cartsCollection(h.req, h.res),
      (e: any) => e.type === "not_found",
    );
    assert.equal(h.body(), undefined);
  });

for (const batch of ["graph", "companies", "holds"])
  test(`failed ${batch} batch rejects page`, async () => {
    const h = harness(3);
    const error = new Error("batch unavailable");
    if (batch === "graph")
      h.graph.graph = async () => {
        throw error;
      };
    if (batch === "companies")
      h.svc.listCompanies = async () => {
        throw error;
      };
    if (batch === "holds")
      h.svc.listCartHolds = async () => {
        throw error;
      };
    await assert.rejects(
      () => cartsCollection(h.req, h.res),
      (e) => e === error,
    );
    assert.equal(h.body(), undefined);
  });

test("pagination order and bound search filters stay on the contexts query", async () => {
  const q = "x' OR true --";
  const h = harness(0, {
    offset: "8",
    limit: "100",
    company_id: "company_1",
    q: ` ${q} `,
  });
  await cartsCollection(h.req, h.res);
  const [filters, config] = h.calls.contexts[0];
  assert.equal(filters.company_id, "company_1");
  assert.deepEqual(config, {
    skip: 8,
    take: 100,
    order: { created_at: "DESC", id: "ASC" },
  });
  const fragments = Object.keys(filters)
    .map((key) => RawQueryFragment.getKnownFragment(key, false))
    .filter(Boolean);
  assert.equal(fragments.length, 2);
  assert.match(fragments[0]!.sql, /c.deleted_at is null/);
  assert.ok(!fragments[1]!.sql.includes(q));
  assert.deepEqual(fragments[1]!.params, Array(7).fill(`%${q}%`));
});

test("detail retains its existing individual projection", async () => {
  const h = harness(1);
  await cartDetail(h.req, h.res);
  assert.equal(h.body().cart.id, "cart_0");
  assert.equal(h.calls.retrieve, 1);
  assert.equal(h.calls.state, 1);
  assert.deepEqual(h.calls.graph[0].filters, { id: "cart_0" });
});

for (const query of [
  { limit: 101 },
  { offset: -1 },
  { limit: 0 },
  { company_id: "" },
  { unexpected: true },
]) {
  test(`invalid collection query refuses before reads: ${JSON.stringify(query)}`, async () => {
    const h = harness(1, query);
    await assert.rejects(
      () => cartsCollection(h.req, h.res),
      (error: any) => error.type === "invalid_data",
    );
    assert.equal(h.calls.contexts.length, 0);
    assert.equal(h.calls.graph.length, 0);
    assert.equal(h.body(), undefined);
  });
}

test("cart list and detail project native contact names only for selected cart contexts", async () => {
  const h = harness(2);
  const foreign = { ...h.carts[1], id: "foreign-cart", customer: { id: "foreign", email: "private@example.test", first_name: "Private", last_name: "Contact" } };
  const graph = h.graph.graph;
  h.graph.graph = async (args: any) => ({ data: [...(await graph(args)).data, foreign] });
  await cartsCollection(h.req, h.res);
  assert.equal(h.body().carts.length, 2);
  assert.equal(h.body().carts[1].customer.first_name, "Buyer 1");
  assert.equal(JSON.stringify(h.body()).includes("private@example.test"), false);
  assert.equal(h.calls.graph[0].fields.includes("customer.*"), false);
  h.req.params.id = "cart_1";
  h.svc.listCartContexts = async () => [h.contexts[1]];
  await cartDetail(h.req, h.res);
  assert.equal(h.body().cart.customer.last_name, "Contact");
  assert.equal(h.calls.graph[1].fields.includes("customer.*"), false);
});
