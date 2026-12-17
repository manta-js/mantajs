import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  b2bPriceListFilter,
  b2bPriceListRules,
  b2bPromotionFilter,
  b2bPromotionRules,
  b2cPriceListFilter,
  b2cPromotionFilter,
  guardB2BPriceList,
  guardB2BPromotion,
  guardNativePriceList,
  guardNativePromotion,
  guardPromotionRuleBatch,
  nativePriceListRules,
  nativePromotionRules,
  restrictB2BPriceListList,
  restrictB2BPromotionList,
  restrictNativePriceListList,
  restrictNativePromotionList,
} from "../src/lib/commercial-segmentation";
import { GET as nativePriceLists } from "@medusajs/medusa/api/admin/price-lists/route";
import * as nativePromotionRoute from "@medusajs/medusa/api/admin/promotions/route";
import * as nativePriceListRoute from "@medusajs/medusa/api/admin/price-lists/route";
import * as nativePriceList from "@medusajs/medusa/api/admin/price-lists/[id]/route";
import * as nativePromotion from "@medusajs/medusa/api/admin/promotions/[id]/route";
import * as nativeRuleBatch from "@medusajs/medusa/api/admin/promotions/[id]/rules/batch/route";
import * as b2bPriceList from "../src/api/admin/b2b/price-lists/[id]/route";
import * as b2bPromotion from "../src/api/admin/b2b/promotions/[id]/route";
import * as b2bRuleBatch from "../src/api/admin/b2b/promotions/[id]/rules/batch/route";
import * as b2bPriceListRoute from "../src/api/admin/b2b/price-lists/route";
import * as b2bPromotionRoute from "../src/api/admin/b2b/promotions/route";
import middlewares from "../src/api/middlewares";
import { adminPriceListsRoutesMiddlewares } from "@medusajs/medusa/api/admin/price-lists/middlewares";
import { adminPromotionRoutesMiddlewares } from "@medusajs/medusa/api/admin/promotions/middlewares";

const response = { setHeader() {} } as any;
const fragment = (filters: Record<string, unknown>) => {
  const keys = Object.keys(filters).filter((key) =>
    RawQueryFragment.getKnownFragment(key, false),
  );
  assert.equal(keys.length, 1);
  return RawQueryFragment.getKnownFragment(keys[0], false)!.sql;
};
const run = async (fn: any, req: any) => {
  let continued = false;
  await fn(req, response, () => (continued = true));
  return continued;
};

test("price list audiences: Company rules are B2B only, shared lists serve both", () => {
  const b2c = fragment(b2cPriceListFilter());
  assert.match(b2c, /not exists \(\s*select 1 from price_list_rule/);
  assert.match(b2c, /'company_id', 'company_group_ids'/);
  assert.match(b2c, /"b2c"/);
  const b2b = fragment(b2bPriceListFilter());
  assert.match(b2b, /exists \(\s*select 1 from price_list_rule/);
  assert.match(b2b, /"b2b"/);
  for (const sql of [b2c, b2b]) assert.match(sql, /deleted_at is null/);
});

test("promotion audiences read the promotion rules, never metadata", () => {
  const b2c = fragment(b2cPromotionFilter());
  assert.match(b2c, /promotion_promotion_rule/);
  assert.match(b2c, /promotion_rule_value/);
  assert.match(b2c, /'company_id', 'company_group_ids'/);
  const b2b = fragment(b2bPromotionFilter());
  assert.match(b2b, /'b2b'/);
  for (const sql of [b2c, b2b]) assert.doesNotMatch(sql, /metadata/);
});

test("list restrictions keep native filters and stay in SQL", async () => {
  for (const [restrict, sqlMark] of [
    [restrictNativePriceListList, /"b2c"/],
    [restrictB2BPriceListList, /"b2b"/],
    [restrictNativePromotionList, /'b2c'/],
    [restrictB2BPromotionList, /'b2b'/],
  ] as const) {
    const req: any = {
      method: "GET",
      filterableFields: { q: "spring", status: ["active"] },
      scope: {
        resolve() {
          throw Error("Segmentation must stay in SQL");
        },
      },
    };
    assert.equal(await run(restrict, req), true);
    assert.equal(req.filterableFields.q, "spring");
    assert.deepEqual(req.filterableFields.status, ["active"]);
    assert.match(fragment(req.filterableFields), sqlMark);
  }
});

test("the B2B prefix reuses the native price list and promotion handlers", () => {
  assert.equal(b2bPriceListRoute.GET, nativePriceLists);
  assert.equal(b2bPriceListRoute.POST, nativePriceListRoute.POST);
  assert.equal(b2bPromotionRoute.GET, nativePromotionRoute.GET);
  assert.equal(typeof b2bPromotionRoute.POST, "function"); // Composes compensating native campaign/promotion workflows.
  for (const method of ["GET", "POST", "DELETE"] as const) {
    assert.equal((b2bPriceList as any)[method], (nativePriceList as any)[method]);
    assert.equal((b2bPromotion as any)[method], (nativePromotion as any)[method]);
  }
  assert.equal(b2bRuleBatch.POST, nativeRuleBatch.POST);
});

test("lists are segmented after native validation on both prefixes", () => {
  const routes = (middlewares as any).routes as any[];
  const chain = (path: string) =>
    routes
      .filter(
        // defineMiddlewares() normalizes `method` into `methods`.
        (route) =>
          (!route.methods || route.methods.includes("GET")) &&
          route.matcher === path,
      )
      .flatMap((route) => route.middlewares);
  for (const [path, restrict] of [
    ["/admin/price-lists", restrictNativePriceListList],
    ["/admin/promotions", restrictNativePromotionList],
    ["/admin/b2b/price-lists", restrictB2BPriceListList],
    ["/admin/b2b/promotions", restrictB2BPromotionList],
  ] as const) {
    const list = chain(path);
    assert.ok(list.includes(restrict), path);
    if (path.startsWith("/admin/b2b/"))
      // The mirrored native validator must run before the restriction.
      assert.ok(list.indexOf(restrict) > 0, path);
  }
});

/** Query fake: the raw fragment decides which segment answers. */
function commercialScope({
  b2c = [] as string[],
  b2b = [] as string[],
  priceListRules = [] as any[],
  promotionRules = [] as any[],
} = {}) {
  const graphs: any[] = [];
  return {
    graphs,
    scope: {
      resolve: (key: string) =>
        key === "pricing"
          ? {
              retrievePriceList: async () => ({
                price_list_rules: priceListRules,
              }),
            }
          : {
              graph: async (input: any) => {
                graphs.push(input);
                if (input.entity === "promotion_rule")
                  return { data: promotionRules.filter((rule) => input.filters.id.includes(rule.id)).map((rule) => ({
                    ...rule, promotions: [{ id: "promo_1" }], method_target_rules: [], method_buy_rules: [],
                  })) };
                if (input.fields.includes("rules.id"))
                  return { data: [{ id: input.filters.id, rules: promotionRules.map(({ id, attribute }) => ({ id, attribute })) }] };
                const sql = fragment(input.filters);
                const ids = /["']b2b["']/.test(sql) ? b2b : b2c;
                return {
                  data: ids
                    .filter((id) => [input.filters.id].flat().includes(id))
                    .map((id) => ({ id })),
                };
              },
            },
    },
  };
}

test("native price list and promotion IDs outside the B2C segment answer 404", async () => {
  const { scope, graphs } = commercialScope({
    b2c: ["plist_shared", "promo_shared"],
    b2b: ["plist_shared", "plist_company", "promo_shared", "promo_company"],
  });
  for (const url of [
    "/admin/price-lists/plist_shared",
    "/admin/price-lists/plist_shared/prices/batch",
    "/admin/promotions/promo_shared/rules",
  ]) {
    const guard = url.includes("price") ? guardNativePriceList : guardNativePromotion;
    assert.equal(await run(guard, { originalUrl: url, scope }), true, url);
  }
  for (const url of [
    "/admin/price-lists/plist_company",
    "/admin/PRICE-LISTS/plist_company/products",
    "/admin/promotions/promo_company/rules/batch?fields=*rules",
  ]) {
    const guard = /price/i.test(url) ? guardNativePriceList : guardNativePromotion;
    await assert.rejects(run(guard, { originalUrl: url, scope }), /not found/i, url);
  }
  assert.equal(graphs.length, 6);
  assert.match(fragment(graphs[0].filters), /"b2c"/);
  assert.match(fragment(graphs.at(-1).filters), /'b2c'/);
});

test("promotion option collections are not resource IDs", async () => {
  const { scope, graphs } = commercialScope();
  for (const url of [
    "/admin/promotions/rule-attribute-options/rules",
    "/admin/promotions/Rule-Value-Options/rules/currency_code",
  ])
    assert.equal(await run(guardNativePromotion, { originalUrl: url, scope }), true);
  assert.equal(graphs.length, 0);
});

test("the B2B prefix only reaches B2B audiences; the audience sub-route stays open", async () => {
  const { scope, graphs } = commercialScope({
    b2c: ["plist_b2c", "plist_shared", "promo_b2c"],
    b2b: ["plist_shared", "plist_company", "promo_company"],
  });
  for (const [guard, url] of [
    [guardB2BPriceList, "/admin/b2b/price-lists/plist_company"],
    [guardB2BPriceList, "/admin/b2b/price-lists/plist_shared/prices"],
    [guardB2BPromotion, "/admin/b2b/promotions/promo_company/buy-rules/batch"],
  ] as const)
    assert.equal(await run(guard, { originalUrl: url, scope }), true, url);
  for (const [guard, url] of [
    [guardB2BPriceList, "/admin/b2b/price-lists/plist_b2c"],
    [guardB2BPromotion, "/admin/B2B/promotions/promo_b2c"],
  ] as const)
    await assert.rejects(run(guard, { originalUrl: url, scope }), /not found/i, url);
  const before = graphs.length;
  for (const [guard, url] of [
    [guardB2BPriceList, "/admin/b2b/price-lists/plist_b2c/audience"],
    [guardB2BPromotion, "/admin/b2b/promotions/promo_b2c/Audience"],
  ] as const)
    assert.equal(await run(guard, { originalUrl: url, scope }), true, url);
  assert.equal(graphs.length, before);
});

test("price list writes refuse managed audience rules and keep them on update", async () => {
  const managed = [
    { attribute: "company_id", value: ["comp_1"] },
    { attribute: "commerce_type", value: ["b2b"] },
    { attribute: "customer.groups.id", value: ["cusgroup_old"] },
  ];
  for (const attribute of ["company_id", "company_group_ids", "company_audience", "commerce_type"])
    for (const boundary of [nativePriceListRules, b2bPriceListRules])
      await assert.rejects(
        run(boundary, {
          params: {},
          validatedBody: { title: "Spring", rules: { [attribute]: ["x"] } },
          scope: commercialScope().scope,
        }),
        /audience API/,
        attribute,
      );
  const update: any = {
    params: { id: "plist_1" },
    validatedBody: { rules: { "customer.groups.id": ["cusgroup_new"] } },
    scope: commercialScope({ priceListRules: managed }).scope,
  };
  assert.equal(await run(nativePriceListRules, update), true);
  assert.deepEqual(update.validatedBody.rules, {
    "customer.groups.id": ["cusgroup_new"],
    company_id: ["comp_1"],
    commerce_type: ["b2b"],
  });
  const untouched: any = {
    params: { id: "plist_1" },
    validatedBody: { title: "Renamed" },
    scope: commercialScope({ priceListRules: managed }).scope,
  };
  assert.equal(await run(nativePriceListRules, untouched), true);
  assert.equal("rules" in untouched.validatedBody, false);
});

test("price lists created on each prefix target that prefix's channel", async () => {
  const b2b: any = { params: {}, validatedBody: { title: "Trade" } };
  assert.equal(await run(b2bPriceListRules, b2b), true);
  assert.deepEqual(b2b.validatedBody.rules, { commerce_type: ["b2b"] });
  const native: any = {
    params: {},
    validatedBody: { title: "Retail", rules: { "customer.groups.id": ["cusgroup_1"] } },
  };
  assert.equal(await run(nativePriceListRules, native), true);
  assert.deepEqual(native.validatedBody.rules, {
    "customer.groups.id": ["cusgroup_1"],
    commerce_type: ["b2c"],
  });
  // A native update never retargets a shared legacy list.
  const legacy: any = {
    params: { id: "plist_legacy" },
    validatedBody: { rules: { "customer.groups.id": ["cusgroup_2"] } },
    scope: commercialScope({ priceListRules: [] }).scope,
  };
  assert.equal(await run(nativePriceListRules, legacy), true);
  assert.deepEqual(legacy.validatedBody.rules, { "customer.groups.id": ["cusgroup_2"] });
});

test("promotion writes refuse managed rules; creations target their prefix channel", async () => {
  for (const boundary of [nativePromotionRules, b2bPromotionRules])
    await assert.rejects(
      run(boundary, {
        params: {},
        validatedBody: {
          code: "X",
          rules: [{ attribute: "company_group_ids", operator: "in", values: ["g"] }],
        },
      }),
      /audience API/,
    );
  const created: any = {
    params: {},
    validatedBody: {
      code: "TRADE",
      rules: [{ attribute: "currency_code", operator: "eq", values: ["eur"] }],
    },
  };
  assert.equal(await run(b2bPromotionRules, created), true);
  assert.deepEqual(created.validatedBody.rules, [
    { attribute: "currency_code", operator: "eq", values: ["eur"] },
    { attribute: "commerce_type", operator: "in", values: ["b2b"] },
  ]);
  const native: any = { params: {}, validatedBody: { code: "RETAIL" } };
  assert.equal(await run(nativePromotionRules, native), true);
  assert.deepEqual(native.validatedBody.rules, [
    { attribute: "commerce_type", operator: "in", values: ["b2c"] },
  ]);
  // Updates never add a channel: shared legacy promotions stay shared.
  for (const boundary of [nativePromotionRules, b2bPromotionRules]) {
    const update: any = { params: { id: "promo_1" }, validatedBody: { code: "T2" } };
    assert.equal(await run(boundary, update), true);
    assert.equal("rules" in update.validatedBody, false);
  }
});

test("promotion rule batches cannot create, update or delete managed rules", async () => {
  const promotionRules = [
    { id: "prorul_company", attribute: "company_id" },
    { id: "prorul_currency", attribute: "currency_code" },
  ];
  const req = (validatedBody: any) => ({
    originalUrl: "/admin/promotions/promo_1/rules/batch",
    params: { id: "promo_1" },
    validatedBody,
    scope: commercialScope({ promotionRules }).scope,
  });
  for (const body of [
    { create: [{ attribute: "commerce_type", operator: "in", values: ["b2c"] }] },
    { update: [{ id: "prorul_company", values: ["comp_2"] }] },
    { update: [{ id: "prorul_currency", attribute: "company_id", values: ["c"] }] },
    { delete: ["prorul_company"] },
  ])
    await assert.rejects(run(guardPromotionRuleBatch, req(body)), /audience API/);
  assert.equal(
    await run(
      guardPromotionRuleBatch,
      req({
        create: [{ attribute: "currency_code", operator: "eq", values: ["usd"] }],
        update: [{ id: "prorul_currency", values: ["gbp"] }],
        delete: [],
      }),
    ),
    true,
  );
});

test("price list and promotion routes keep native policies on the B2B prefix", () => {
  const routes = (middlewares as any).routes as any[];
  const native = [
    ...adminPriceListsRoutesMiddlewares,
    ...adminPromotionRoutesMiddlewares,
  ] as any[];
  // Exercise Medusa's matcher, including its named splats, rather than an
  // approximate regular expression that drops native 2.23 RBAC middleware.
  const require = createRequire(__filename);
  const { RoutesFinder } = require(
    join(dirname(require.resolve("@medusajs/framework/http")), "routes-finder.js"),
  );
  const policies = (method: string, url: string) =>
    (url.startsWith("/admin/b2b/") ? routes : native)
      .filter(
        (route) =>
          ((x) => !x.length || x.includes(method))(
            [route.methods ?? route.method ?? []].flat(),
          ) &&
          Boolean(
            new RoutesFinder([{ matcher: route.matcher, methods: [method] }]).find(
              url,
              method,
            ),
          ),
      )
      .flatMap((route) => route.middlewares)
      .flatMap((m: any) => m.policies ?? [])
      .map((p: any) => `${p.resource}:${p.operation}`)
      .sort();
  for (const [kind, resource] of [
    ["price-lists", "price_list"],
    ["promotions", "promotion"],
  ]) {
    assert.deepEqual(
      policies("DELETE", `/admin/b2b/${kind}/id_1`),
      policies("DELETE", `/admin/${kind}/id_1`),
    );
    assert.ok(policies("DELETE", `/admin/b2b/${kind}/id_1`).includes(`${resource}:delete`));
    assert.ok(!policies("DELETE", `/admin/b2b/${kind}/id_1`).includes(`${resource}:update`));
    assert.deepEqual(
      policies("POST", `/admin/b2b/${kind}`),
      policies("POST", `/admin/${kind}`),
    );
    assert.deepEqual(policies("POST", `/admin/b2b/${kind}/id_1/audience`), [
      `${resource}:read`,
      `${resource}:update`,
    ]);
    assert.deepEqual([...new Set(policies("GET", `/admin/b2b/${kind}/id_1/audience`))], [
      `${resource}:read`,
    ]);
  }
  const chain = (method: string, path: string) =>
    routes
      .filter((r) => r.matcher === path && (r.methods ?? []).includes(method))
      .flatMap((r) => r.middlewares);
  for (const [method, path, boundary] of [
    ["POST", "/admin/price-lists", nativePriceListRules],
    ["POST", "/admin/price-lists/:id", nativePriceListRules],
    ["POST", "/admin/b2b/price-lists", b2bPriceListRules],
    ["POST", "/admin/b2b/price-lists/:id", b2bPriceListRules],
    ["POST", "/admin/promotions", nativePromotionRules],
    ["POST", "/admin/promotions/:id", nativePromotionRules],
    ["POST", "/admin/b2b/promotions", b2bPromotionRules],
    ["POST", "/admin/b2b/promotions/:id", b2bPromotionRules],
    ["POST", "/admin/promotions/:id/rules/batch", guardPromotionRuleBatch],
    ["POST", "/admin/b2b/promotions/:id/rules/batch", guardPromotionRuleBatch],
  ] as const)
    assert.ok(chain(method, path).includes(boundary), `${method} ${path}`);
  const matches = (url: string) =>
    routes.filter((r) => r.matcher instanceof RegExp && r.matcher.test(url));
  for (const [url, guard] of [
    ["/admin/price-lists/plist_1/prices", guardNativePriceList],
    ["/admin/promotions/promo_1", guardNativePromotion],
    ["/admin/b2b/price-lists/plist_1", guardB2BPriceList],
    ["/admin/b2b/promotions/promo_1/rules/batch", guardB2BPromotion],
  ] as const)
    assert.ok(matches(url).some((r) => r.middlewares.includes(guard)), url);
});

test("B2B creation validates company targets and adds them to native price and promotion rules", async () => {
  const input = { company_ids: ["company_1", "company_1"], company_group_ids: ["group_1"] };
  const scope = { resolve: (key: string) => {
    assert.equal(key, "b2b_core");
    return {
      listCompanies: async ({ id }: { id: string[] }) => id.filter((value) => value === "company_1").map((id) => ({ id })),
      listCompanyGroups: async ({ id }: { id: string[] }) => id.filter((value) => value === "group_1").map((id) => ({ id })),
    };
  }};
  const request = { params: {}, scope, body: { additional_data: { b2b_audience: input } } };
  const price = {
    ...request,
    validatedBody: { rules: { "region_id": ["region_1"] } },
  };
  assert.equal(await run(b2bPriceListRules, price), true);
  assert.deepEqual(price.validatedBody.rules, {
    "region_id": ["region_1"],
    company_audience: ["company:company_1", "group:group_1"],
    commerce_type: ["b2b"],
  });

  const region = { attribute: "region_id", operator: "in", values: ["region_1"] };
  const promotion = {
    ...request,
    validatedBody: { rules: [region], additional_data: { b2b_audience: input, external: true } },
  };
  assert.equal(await run(b2bPromotionRules, promotion), true);
  assert.deepEqual(promotion.validatedBody.rules, [
    region,
    { attribute: "company_audience", operator: "in", values: ["company:company_1", "group:group_1"] },
    { attribute: "commerce_type", operator: "in", values: ["b2b"] },
  ]);
  assert.deepEqual(promotion.validatedBody.additional_data, { external: true });

  for (const boundary of [b2bPriceListRules, b2bPromotionRules]) {
    await assert.rejects(run(boundary, {
      ...request,
      body: { additional_data: { b2b_audience: { company_ids: ["unknown"] } } },
      validatedBody: {},
    }), /Choose existing companies and company groups/);
    await assert.rejects(run(boundary, {
      ...request,
      body: { additional_data: { b2b_audience: { commerce_types: ["b2c"] } } },
      validatedBody: {},
    }), /Invalid company or company group selection/);
  }
});

test("native and B2B creation can load promotion rule defaults without exposing promotion records", async () => {
  for (const [prefix, guard] of [
    ["/admin/promotions", guardNativePromotion],
    ["/admin/b2b/promotions", guardB2BPromotion],
  ] as const) {
    const { scope } = commercialScope({});
    for (const type of ["rules", "buy-rules", "target-rules"]) {
      assert.equal(await run(guard, {
        method: "GET", originalUrl: prefix+"/null/"+type+"?promotion_type=standard", scope,
      }), true);
    }
    for (const [method, suffix] of [["POST", "/null/rules"], ["GET", "/null"], ["GET", "/null/rules/batch"]]) {
      await assert.rejects(run(guard, { method, originalUrl: prefix+suffix, scope }), /not found/i);
    }
  }
});

test("Price list edit roundtrips unchanged server criteria while rejecting injected or changed targets", async () => {
  for (const [boundary, channel] of [[nativePriceListRules, "b2c"], [b2bPriceListRules, "b2b"]] as const) {
    const stored = [
      { attribute: "commerce_type", value: [channel] },
      ...(channel === "b2b" ? [{ attribute: "company_id", value: ["comp_1"] }] : []),
    ];
    const ownRules = Object.fromEntries(stored.map((rule) => [rule.attribute, rule.value]));
    const request = (rules: any) => ({ params: { id: "plist_1" }, validatedBody: { title: "Edit", rules }, scope: commercialScope({ priceListRules: stored }).scope });
    const req = request({ ...ownRules, "region_id": ["reg_1"] });
    assert.equal(await run(boundary, req), true);
    assert.equal(await run(boundary, req), true, "Re-running the guard on a preserved native body must be idempotent");
    assert.deepEqual(req.validatedBody.rules, { ...ownRules, region_id: ["reg_1"] });
    const duplicateEcho = request({ ...ownRules, commerce_type: [channel, channel] });
    assert.equal(await run(boundary, duplicateEcho), true);
    assert.deepEqual(duplicateEcho.validatedBody.rules.commerce_type, [channel]);
    for (const rules of [
      { ...ownRules, commerce_type: [channel === "b2c" ? "b2b" : "b2c"] },
      { ...ownRules, company_id: ["comp_injected"] },
      { ...ownRules, company_group_ids: ["group_injected"] },
      { ...ownRules, commerce_type: [] },
    ]) await assert.rejects(run(boundary, request(rules)), /audience API/);
  }
});

test("cleared company selectors keep a shared business price without a directory rule", async () => {
  const additional_data = { b2b_audience: { company_ids: [], company_group_ids: [] } };
  const request = {
    params: {},
    scope: commercialScope({}).scope,
    body: { additional_data },
    validatedBody: { additional_data, rules: {} },
  };
  assert.equal(await run(b2bPriceListRules, request), true);
  assert.deepEqual(request.validatedBody.rules, { commerce_type: ["b2b"] });
});
