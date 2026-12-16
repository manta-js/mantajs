import "reflect-metadata";
import { negotiationMiddlewares } from "../src/negotiation/middlewares";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  companyDraftListInput,
  companyDraftOrderMiddlewares,
} from "../src/lib/drafts";
import {
  nativeOrderPage,
  orderContextCompany,
  withCompanyAttribution,
} from "../src/steps/company-resources";

/** Module service mock recording each call of the page enrichment. */
function companyScope(
  contexts: any[],
  companies: any[],
  calls: { method: string; args: any[] }[] = [],
) {
  const service = {
    listOrderContexts: async (...args: any[]) => {
      calls.push({ method: "listOrderContexts", args });
      return contexts.filter((context) =>
        args[0].order_id.includes(context.order_id),
      );
    },
    listCompanies: async (...args: any[]) => {
      calls.push({ method: "listCompanies", args });
      return companies.filter((company) => args[0].id.includes(company.id));
    },
    retrieveCompany: async (id: string) => {
      calls.push({ method: "retrieveCompany", args: [id] });
      return companies.find((company) => company.id === id);
    },
  };
  return {
    resolve: (name: string) => {
      assert.equal(name, "b2b_core");
      return service;
    },
  } as any;
}

async function draftListRequest(query: Record<string, unknown>) {
  const req: any = {
    method: "GET",
    path: "/admin/b2b/draft-orders",
    query,
    params: {},
    allowed: [],
  };
  const route = companyDraftOrderMiddlewares.find(
    (route) => route.matcher === "/admin/b2b/draft-orders",
  );
  assert.ok(route, "Draft list middleware is registered");
  for (const middleware of route.middlewares as any[])
    await new Promise<void>((resolve, reject) => {
      Promise.resolve(
        middleware(req, {} as any, (error?: unknown) =>
          error ? reject(error) : resolve(),
        ),
      ).catch(reject);
    });
  return req;
}

test("Draft list input keeps native fields, page and sort, scoped to Company drafts in SQL", async () => {
  const req = await draftListRequest({
    fields: "display_id,total,*customer",
    company_id: "bcomp_A",
    limit: "5",
    offset: "10",
    order: "-created_at",
  });
  const input = companyDraftListInput(req);
  // Rows are matched to their attribution by id, even when not requested.
  assert.ok(input.fields.includes("id"), "Missing attribution field id");
  for (const field of ["display_id", "total", "customer.*"])
    assert.ok(input.fields.includes(field), `Missing requested field ${field}`);
  const { filters, skip, take, order } = input.variables as any;
  assert.deepEqual({ skip, take, order }, {
    skip: 10,
    take: 5,
    order: { created_at: "DESC" },
  });
  assert.equal("company_id" in filters, false);
  assert.ok(
    filters.$and.some((part: any) => part.is_draft_order === true),
    "Only drafts are listed",
  );
  const sql = filters.$and
    .flatMap((part: any) => Object.keys(part))
    .map((key: string) => RawQueryFragment.getKnownFragment(key, false))
    .find(Boolean);
  assert.ok(sql, "Company attribution must be a raw SQL predicate");
  assert.match(sql.sql, /b2b_order_context[\s\S]*ctx\.company_id = \?/);
  assert.deepEqual(sql.params, ["bcomp_A"]);
});

test("Draft list middleware keeps Company scope out of native Order filters", async () => {
  const route = negotiationMiddlewares.routes.find(
    (entry) => entry.matcher === "/admin/b2b/draft-orders",
  );
  assert.ok(route, "Negotiation exclusions are registered after native validation");
  for (const companyId of ["bcomp_A", "bcomp_B", undefined]) {
    const req = await draftListRequest({
      ...(companyId ? { company_id: companyId } : {}),
      q: "contact", limit: "5", offset: "10", order: "-created_at",
    });
    for (const middleware of route.middlewares as any[])
      await new Promise<void>((resolve, reject) => {
        Promise.resolve(middleware(req, {}, (error?: unknown) =>
          error ? reject(error) : resolve(),
        )).catch(reject);
      });
    const { filters, skip, take, order } = companyDraftListInput(req).variables as any;
    assert.deepEqual({ skip, take, order, q: filters.q }, {
      skip: 10, take: 5, order: { created_at: "DESC" }, q: "contact",
    });
    const keys = (value: any): string[] => [
      ...Object.keys(value), ...(value.$and ?? []).flatMap(keys),
    ];
    const names = keys(filters);
    assert.ok(!names.includes("company_id"), "company_id is not an Order field");
    assert.equal(names.filter((key) => key === "q").length, 1);
    assert.ok(filters.$and.some((part: any) => part.is_draft_order === true));
    const fragments = names.map((key) => RawQueryFragment.getKnownFragment(key, false));
    const exclusion = fragments.find((part) => part?.sql.includes("b2b_proposition"));
    assert.ok(exclusion);
    assert.match(exclusion.sql, /stage <> 'preparation'/);
    assert.match(exclusion.sql, /b2b_cart_transfer.*hold_committed_at is null/);
    const attribution = fragments.find((part) => part?.sql.includes("b2b_order_context"));
    assert.ok(attribution);
    assert.equal(attribution.sql.includes("ctx.company_id = ?"), !!companyId);
    assert.deepEqual(attribution.params, companyId ? [companyId] : []);
  }
});

test("Company enrichment keeps page order, native fields and the recorded Company name", async () => {
  const calls: { method: string; args: any[] }[] = [];
  const scope = companyScope(
    [
      // Attributions come back in storage order, not page order.
      {
        id: "ctx_1",
        order_id: "draft_1",
        company_id: "bcomp_A",
        snapshot: { company: { name: "Acme at placement" } },
      },
      { id: "ctx_3", order_id: "draft_3", company_id: "bcomp_B", snapshot: {} },
      {
        id: "ctx_2",
        order_id: "draft_2",
        company_id: "bcomp_A",
        snapshot: { company: { name: "Acme at placement" } },
      },
    ],
    [
      { id: "bcomp_A", name: "Acme renamed" },
      { id: "bcomp_B", name: "Beta" },
    ],
    calls,
  );
  const rows = [
    { id: "draft_3", display_id: 3, total: 300, customer: { id: "cus_3" } },
    { id: "draft_1", display_id: 1, total: 100, customer: null },
    { id: "draft_2", display_id: 2, total: 200, customer: { id: "cus_2" } },
  ];
  const enriched = await withCompanyAttribution(scope, rows);
  assert.deepEqual(
    enriched.map((row) => row.id),
    ["draft_3", "draft_1", "draft_2"],
  );
  for (const [index, row] of enriched.entries()) {
    const { b2b_context, company, ...native } = row;
    assert.deepEqual(native, rows[index], "Native fields are untouched");
    assert.equal(b2b_context.order_id, row.id);
    assert.equal(company.id, b2b_context.company_id);
  }
  // The name recorded at placement wins over the current Company name.
  assert.deepEqual(
    enriched.map((row) => row.company.name),
    ["Beta", "Acme at placement", "Acme at placement"],
  );
  // One attribution read for the page; live Companies only without a recorded name.
  assert.deepEqual(calls, [
    {
      method: "listOrderContexts",
      args: [{ order_id: ["draft_3", "draft_1", "draft_2"] }, { take: 3 }],
    },
    { method: "listCompanies", args: [{ id: ["bcomp_B"] }, { take: 1 }] },
  ]);
});

test("Company enrichment reads nothing for an empty page and nulls an unattributed row", async () => {
  const calls: { method: string; args: any[] }[] = [];
  const scope = companyScope([], [], calls);
  assert.deepEqual(await withCompanyAttribution(scope, []), []);
  assert.equal(calls.length, 0);
  const [row] = await withCompanyAttribution(scope, [{ id: "draft_x" }]);
  assert.equal(row.company, null);
  assert.equal(row.b2b_context, undefined);
  assert.deepEqual(
    calls.map((call) => call.method),
    ["listOrderContexts"],
  );
});

test("the page count is the native total, not the page length", () => {
  const rows = [{ id: "draft_1" }, { id: "draft_2" }];
  assert.deepEqual(
    nativeOrderPage({ rows, metadata: { count: 37, skip: 0, take: 2 } }),
    { rows, count: 37 },
  );
  assert.deepEqual(nativeOrderPage(rows), { rows, count: 2 });
});

test("Draft detail Company keeps a recorded snapshot and completes a partial one", async () => {
  const calls: { method: string; args: any[] }[] = [];
  const scope = companyScope([], [{ id: "bcomp_A", name: "Acme renamed", currency_code: "eur" }], calls);
  assert.deepEqual(
    await orderContextCompany(scope, {
      company_id: "bcomp_A",
      snapshot: { company: { name: "Acme at placement" } },
    }),
    { name: "Acme at placement", id: "bcomp_A" },
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(
    await orderContextCompany(scope, { company_id: "bcomp_A", snapshot: {} }),
    { id: "bcomp_A", name: "Acme renamed", currency_code: "eur" },
  );
});
