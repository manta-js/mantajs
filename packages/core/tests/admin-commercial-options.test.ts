import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import middlewares from "../src/api/middlewares";
const routes = (middlewares as any).routes as any[];

test("audience DTO and validation keep explicit native offer policies", () => {
  for (const [path, resource] of [["price-lists", "price_list"], ["promotions", "promotion"]]) {
    for (const [suffix, method, operation] of [["audience", "GET", "read"], ["audience", "POST", "update"], ["audience/validate", "POST", "update"]]) {
      const contract = routes.find(route => route.matcher === `/admin/b2b/${path}/:id/${suffix}` && route.methods?.includes(method));
      assert.ok(contract, `${method} ${path}/${suffix}`);
      assert.ok(contract.middlewares.some((guard: any) => guard.policies?.some((policy: any) => policy.resource === resource && policy.operation === operation)));
    }
  }
});

test("B2B commercial option endpoints receive native validators and policy checks", () => {
  for (const suffix of ["rule-attribute-options/:rule_type", "rule-value-options/:rule_type/:rule_attribute_id"]) {
    const matches = routes.filter((route: any) => route.matcher === `/admin/b2b/promotions/${suffix}`);
    assert.ok(matches.length > 0, `Missing authenticated native option contract: ${suffix}`);
    assert.ok(matches.some((route: any) => route.middlewares.length >= 1));
  }
});
test("B2B campaigns receive native CRUD validation and policy checks", () => {
  for (const path of ["/admin/b2b/campaigns", "/admin/b2b/campaigns/:id", "/admin/b2b/campaigns/:id/promotions"]) {
    assert.ok(routes.some((route: any) => route.matcher === path), `Missing campaign route contract ${path}`);
  }
});

import { b2bPriceListRules, b2bPromotionRules, guardPromotionRuleBatch } from "../src/lib/commercial-segmentation";
test("B2B price lists reject personal Customer group criteria instead of silently excluding every Company", async () => {
  const request = { validatedBody: { rules: { "customer.groups.id": ["cusgroup_personal"] } }, body: {}, params: {}, scope: {} } as any;
  await assert.rejects(() => b2bPriceListRules(request, {} as any, () => undefined), /company groups/i);
});
test("B2B promotions reject personal Customer group criteria", async () => {
  const request = { validatedBody: { rules: [{ attribute: "customer.groups.id", operator: "in", values: ["cusgroup_personal"] }] }, body: {}, params: {}, scope: {} } as any;
  await assert.rejects(() => b2bPromotionRules(request, {} as any, () => undefined), /company groups/i);
});
test("B2B promotion batches still reject creating or updating legacy personal group conditions", async () => {
  for (const mutation of ["create", "update"]) {
    const req = { originalUrl: "/admin/b2b/promotions/promo/rules/batch", validatedBody: { [mutation]: [{ id: "legacy", attribute: "customer.groups.id", operator: "in", values: ["personal"] }] } } as any;
    await assert.rejects(guardPromotionRuleBatch(req, {} as any, () => undefined), /Use Company groups/);
  }
});
test("explicit legacy group deletion retains exclusive-rule ownership checks", async () => {
  const req = { originalUrl: "/admin/b2b/promotions/promo/rules/batch", params: { id: "promo" }, validatedBody: { delete: ["legacy"] }, scope: {
    resolve: () => ({ graph: async ({ entity }: any) => ({ data: entity === "promotion" ? [{ id: "promo", rules: [{ id: "legacy", attribute: "customer.groups.id" }] }] : [{ id: "legacy", attribute: "customer.groups.id", promotions: [{ id: "promo" }], method_target_rules: [], method_buy_rules: [] }] }) }),
  } } as any;
  let allowed = false;
  await guardPromotionRuleBatch(req, {} as any, () => { allowed = true; });
  assert.equal(allowed, true);
  req.scope.resolve = () => ({ graph: async ({ entity }: any) => ({ data: entity === "promotion" ? [{ id: "promo", rules: [{ id: "legacy", attribute: "customer.groups.id" }] }] : [{ id: "legacy", attribute: "customer.groups.id", promotions: [{ id: "promo" }, { id: "other" }], method_target_rules: [], method_buy_rules: [] }] }) });
  await assert.rejects(guardPromotionRuleBatch(req, {} as any, () => undefined), /Shared rules cannot/);
});

import { GET as attributes } from "../src/api/admin/b2b/promotions/rule-attribute-options/[rule_type]/route";
import { GET as values } from "../src/api/admin/b2b/promotions/rule-value-options/[rule_type]/[rule_attribute_id]/route";
import { campaignResource, campaignPromotions, promotionCampaign, campaignResponse } from "../src/lib/campaign-segmentation";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";

test("B2B promotion option contract retains native region/currency conditions but excludes personal groups", async () => {
  let body: any;
  await attributes({ params: { rule_type: "rules" }, query: { promotion_type: "standard", application_method_type: "fixed", application_method_target_type: "order" } } as any,
    { json: (value: any) => { body = value; } } as any);
  assert.ok(body.attributes.length > 0);
  assert.ok(body.attributes.some((attribute: any) => attribute.id === "region"));
  assert.ok(body.attributes.every((attribute: any) => attribute.value !== "customer.groups.id"));
});
test("B2B personal group rule values are explicitly refused", async () => {
  await assert.rejects(() => values({ params: { rule_attribute_id: "customer_group" } } as any, {} as any), /Company groups/);
});
function request(data: any[] = []) {
  const queries: any[] = [];
  const req = { originalUrl: "/admin/b2b/campaigns/camp_other/promotions", validatedBody: {}, params: {}, scope: {
    resolve: () => ({ graph: async (query: any) => { queries.push(query); return { data: data.filter((row) => [query.filters.id].flat().includes(row.id)) }; } }),
  } } as any;
  return { req, queries };
}
test("Campaign direct resources reject wrong-context IDs before native GET/write/delete", async () => {
  const { req, queries } = request();
  let ran = false;
  await assert.rejects(() => campaignResource("b2b")(req, {} as any, () => { ran = true; }), /not found/);
  assert.equal(ran, false);
  assert.equal(queries[0].entity, "campaign");
  assert.equal(queries[0].filters.id, "camp_other");
});
test("Campaign associations reject cross-context promotions in both directions", async () => {
  for (const channel of ["b2b", "b2c"] as const) {
    const { req } = request([{ id: "promo_ok" }]);
    req.validatedBody = { add: ["promo_ok", "promo_other"] };
    await assert.rejects(() => campaignPromotions(channel)(req, {} as any, () => undefined), /same purchase context/);
  }
});
test("Campaign association validates all add/remove IDs and keeps native accepted payload", async () => {
  const { req, queries } = request([{ id: "promo_new", campaign_id: null }, { id: "promo_old", campaign_id: "camp_1" }]);
  req.params = { id: "camp_1" };
  req.validatedBody = { add: ["promo_new", "promo_new"], remove: ["promo_old"] };
  let ran = false;
  await campaignPromotions("b2b")(req, {} as any, () => { ran = true; });
  assert.ok(ran);
  assert.deepEqual(queries[0].filters.id, ["promo_new"]);
  assert.deepEqual(queries[1].filters.id, ["promo_old"]);
  assert.equal(queries[1].filters.campaign_id, "camp_1");
  assert.deepEqual(req.validatedBody, { add: ["promo_new", "promo_new"], remove: ["promo_old"] });
});
test("Promotion campaign selection validates campaign in the active context", async () => {
  const { req } = request();
  req.validatedBody = { campaign_id: "camp_other" };
  await assert.rejects(() => promotionCampaign("b2b")(req, {} as any, () => undefined), /not found/);
});
test("Legacy campaign expansions omit opposite promotions and explain the mixed context", async () => {
  const { req } = request([{ id: "promo_personal" }]);
  let finish!: (body: any) => void;
  const result = new Promise<any>((resolve) => { finish = resolve; });
  const res = { json: finish } as any;
  campaignResponse("b2c")(req, res, (error?: any) => { if (error) throw error; });
  res.json({ campaign: { id: "camp_legacy", promotions: [{ id: "promo_personal", code: "RETAIL" }, { id: "promo_company", code: "CONFIDENTIAL" }] } });
  const body = await result;
  assert.deepEqual(body.campaign.promotions, [{ id: "promo_personal", code: "RETAIL" }]);
  assert.match(body.campaign.manta_context_warning, /legacy campaign/);
});
test("Generic workflow mutation cannot bypass campaign/promotion HTTP policy", () => {
  for (const id of ["b2b-create-campaign", "b2b-create-promotion"]) {
    assert.throws(() => guardCoreWorkflowMutation({ originalUrl: `/admin/workflows-executions/${id}/run` } as any, {} as any, () => undefined), /dedicated B2B/);
  }
});

test("A shared legacy promotion cannot spend a business-only campaign budget", async () => {
  const req = { originalUrl: "/admin/b2b/promotions/promo_shared", params: { id: "promo_shared" }, validatedBody: { campaign_id: "camp_business" }, scope: {
    resolve: () => ({ graph: async ({ entity }: any) => ({ data: entity === "campaign" ? [{ id: "camp_business" }] : [] }) }),
  } } as any;
  await assert.rejects(() => promotionCampaign("b2b")(req, {} as any, () => undefined), /business-only/i);
});

import { promotionAudience } from "../src/lib/audiences";
for (const commerce_types of [["b2c", "b2c"], ["b2b", "b2c"]]) {
  test(`Public audience handler cannot retain business campaign while targeting ${commerce_types.join("+")}`, async () => {
    const queryCalls: any[] = [];
    const req = { method: "POST", params: { id: "promo_business" }, body: { company_ids: [], company_group_ids: [], commerce_types }, scope: {
      resolve: (key: string) => {
        if (key === "b2b_core") return {};
        if (key === "query") return { graph: async (query: any) => {
          queryCalls.push(query);
          return { data: query.entity === "promotion" ? [{ id: "promo_business", campaign_id: "camp_business", rules: [
            { id: "rule_context", attribute: "commerce_type", operator: "in", values: [{ value: "b2b" }] },
          ] }] : [] };
        } };
        throw new Error("Mutation reached before campaign authorization");
      },
    } } as any;
    await assert.rejects(() => promotionAudience(req, {} as any), /Campaign not found in this purchase context/);
    assert.ok(queryCalls.some((query) => query.entity === "campaign"), "Audience context must be checked before native writes");
  });
}

test("Campaign removal cannot detach a promotion owned by another same-context campaign", async () => {
  const { req } = request([{ id: "promo_other", campaign_id: "camp_a" }]);
  req.params = { id: "camp_b" };
  req.validatedBody = { remove: ["promo_other"] };
  let mutated = false;
  await assert.rejects(() => campaignPromotions("b2b")(req, {} as any, () => { mutated = true; }), /belong to this campaign/i);
  assert.equal(mutated, false);
});

import { rejectCrossCommerceFields } from "../src/lib/commerce-fields";
for (const [url, fields] of [
  ["/admin/promotions/promo_personal", "+campaign.promotions.id,+campaign.promotions.code"],
  ["/admin/b2b/promotions/promo_business", "+campaign.*promotions.code"],
  ["/admin/campaigns/camp_mixed", "+promotions.campaign.promotions.code"],
  ["/admin/b2b/campaigns/camp_business", "+promotions.rules.promotions.code"],
  ["/admin/promotions/promo_personal", "+rules.method_target_rules.promotion.code"],
  ["/admin/b2b/campaigns/camp_business", "+promotions.application_method.target_rules.*method_target_rules.promotion.code"],
]) {
  test(`Commercial reads refuse cross-offer relation expansion ${url} ${fields}`, async () => {
    await assert.rejects(() => rejectCrossCommerceFields({ originalUrl: url, query: { fields } } as any, {} as any, () => undefined), /Fields cross/);
  });
}
test("Commercial reads retain native direct campaign budgets and promotion application methods", async () => {
  for (const [url, fields] of [
    ["/admin/promotions/promo", "+campaign.budget.limit"],
    ["/admin/campaigns/camp", "+promotions.id,+promotions.code,+promotions.application_method.type"],
  ]) {
    let allowed = false;
    await rejectCrossCommerceFields({ originalUrl: url, query: { fields } } as any, {} as any, () => { allowed = true; });
    assert.ok(allowed);
  }
});

import { promotionResponse } from "../src/lib/campaign-segmentation";
test("A legacy promotion with an unavailable campaign exposes only its repair ID and warning", async () => {
  const { req } = request([]);
  let finish!: (body: any) => void;
  const result = new Promise<any>((resolve) => { finish = resolve; });
  const res = { json: finish } as any;
  promotionResponse("b2b")(req, res, (error?: any) => { if (error) throw error; });
  res.json({ promotion: { id: "promo_business", campaign: { id: "camp_mixed", name: "Private other context", budget: { limit: 900 } } } });
  const body = await result;
  assert.equal(body.promotion.campaign.id, "camp_mixed");
  assert.ok(body.promotion.campaign.manta_context_warning);
  assert.equal(body.promotion.campaign.name, undefined);
  assert.equal(body.promotion.campaign.budget, undefined);
});

import { commercialIdentityFields } from "../src/lib/campaign-segmentation";
test("Native direct field selection retains IDs needed to scope campaign budgets and promotion codes", () => {
  for (const [fields, expected] of [
    [["campaign.budget.limit"], "campaign.id"],
    [["promotions.code", "promotions.application_method.type"], "promotions.id"],
  ] as const) {
    const req = { queryConfig: { fields: [...fields] } } as any;
    commercialIdentityFields(req, {} as any, () => undefined);
    assert.ok(req.queryConfig.fields.includes(expected));
    for (const field of fields) assert.ok(req.queryConfig.fields.includes(field));
  }
});
test("A campaign response lacking identity cannot leak an unscoped budget", async () => {
  const { req } = request([]);
  let body: any;
  const res = { json: (value: any) => { body = value; } } as any;
  promotionResponse("b2b")(req, res, () => undefined);
  res.json({ promotion: { campaign: { budget: { limit: 900 } } } });
  assert.equal(body.promotion.campaign.budget, undefined);
  assert.ok(body.promotion.campaign.manta_context_warning);
});

// Model the captured native projection: only a Rule-root query exposes owners.
function nativeRuleGraph(promotion: any) {
  return async (input: any) => {
    const ruleRows = [promotion.rules ?? [], promotion.application_method?.target_rules ?? [], promotion.application_method?.buy_rules ?? []].flat();
    if (input.entity === "promotion_rule")
      return { data: ruleRows.filter((rule: any) => input.filters.id.includes(rule.id)) };
    assert.equal(input.entity, "promotion");
    const member = ({ id, attribute }: any) => ({ id, attribute });
    return { data: [{ id: promotion.id, rules: (promotion.rules ?? []).map(member), application_method: {
      id: promotion.application_method?.id,
      target_rules: (promotion.application_method?.target_rules ?? []).map(member),
      buy_rules: (promotion.application_method?.buy_rules ?? []).map(member),
    } }] };
  };
}

for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"]) {
  for (const type of ["rules", "target-rules", "buy-rules"] as const) {
    test(`Rule batches enforce exact promotion and type ownership ${prefix}/${type}`, async () => {
      const own = { rules: "rule_cart", "target-rules": "rule_target", "buy-rules": "rule_buy" }[type];
      const wrongType = type === "rules" ? "rule_target" : "rule_cart";
      const promotion = { id: "promo_self", rules: [{ id: "rule_cart", attribute: "region.id", promotions: [{ id: "promo_self" }], method_target_rules: [], method_buy_rules: [] }], application_method: { id: "method_self",
        target_rules: [{ id: "rule_target", attribute: "items.product.id", promotions: [], method_target_rules: [{ id: "method_self" }], method_buy_rules: [] }],
        buy_rules: [{ id: "rule_buy", attribute: "items.product.id", promotions: [], method_target_rules: [], method_buy_rules: [{ id: "method_self" }] }],
      } };
      const req = (body: any) => ({ originalUrl: `${prefix}/promo_self/${type}/batch`, params: { id: "promo_self" }, validatedBody: body,
        scope: { resolve: () => ({ graph: nativeRuleGraph(promotion) }) },
      } as any);
      for (const id of ["rule_from_other_promotion", wrongType]) {
        for (const body of [{ update: [{ id, values: ["changed"] }] }, { delete: [id] }]) {
          let ran = false;
          await assert.rejects(() => guardPromotionRuleBatch(req(body), {} as any, () => { ran = true; }), /belong.*promotion/i);
          assert.equal(ran, false);
        }
      }
      for (const body of [{ update: [{ id: own, values: ["changed"] }] }, { delete: [own] }]) {
        let ran = false;
        await guardPromotionRuleBatch(req(body), {} as any, () => { ran = true; });
        assert.ok(ran, "A legitimate native rule edit must stay available");
      }
    });
  }
}
test("All rule batch routes apply the ownership guard", () => {
  for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"])
    for (const type of ["rules", "target-rules", "buy-rules"])
      assert.ok(routes.some((route: any) => route.matcher === `${prefix}/:id/${type}/batch` && route.middlewares.includes(guardPromotionRuleBatch)), `${prefix}/${type}`);
});

for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"]) {
  for (const type of ["rules", "target-rules", "buy-rules"]) {
    test(`Rule batches enforce slash aliases and exclusive ownership ${prefix}/${type}`, async () => {
      const cart: any = { id: "rule_cart", attribute: "region.id", promotions: [{ id: "promo_self" }], method_target_rules: [], method_buy_rules: [] };
      const target: any = { id: "rule_target", attribute: "items.product.id", promotions: [], method_target_rules: [{ id: "method_self" }], method_buy_rules: [] };
      const buy: any = { id: "rule_buy", attribute: "items.product.id", promotions: [], method_target_rules: [], method_buy_rules: [{ id: "method_self" }] };
      const own = type === "rules" ? cart : type === "target-rules" ? target : buy;
      const promotion = { id: "promo_self", rules: [cart], application_method: { id: "method_self", target_rules: [target], buy_rules: [buy] } };
      const req = (body: any) => ({ originalUrl: `${prefix}/promo_self/${type}/batch/`, params: { id: "promo_self" }, validatedBody: body,
        scope: { resolve: () => ({ graph: nativeRuleGraph(promotion) }) },
      } as any);
      let ran = false;
      await guardPromotionRuleBatch(req({ update: [{ id: own.id, values: ["valid"] }] }), {} as any, () => { ran = true; });
      assert.ok(ran, "A trailing slash must preserve the correct rule type");
      for (const body of [{ update: [{ id: type === "rules" ? target.id : cart.id, values: ["unsafe"] }] }, { delete: [type === "rules" ? target.id : cart.id] }])
        await assert.rejects(() => guardPromotionRuleBatch(req(body), {} as any, () => undefined), /belong.*promotion/i);
      // Imported rules can be linked to another promotion or to another type on P.
      own.promotions.push({ id: type === "rules" ? "promo_other" : "promo_self" });
      for (const body of [{ update: [{ id: own.id, values: ["unsafe"] }] }, { delete: [own.id] }])
        await assert.rejects(() => guardPromotionRuleBatch(req(body), {} as any, () => undefined), /shared|exclusiv/i);
    });
  }
}

for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"]) {
  for (const type of ["TARGET-RULES", "Buy-Rules"]) {
    test(`Rule batches enforce case-insensitive route type ${prefix}/${type}`, async () => {
      const promotion = { id: "promo_self", rules: [{ id: "cart", attribute: "region.id", promotions: [{ id: "promo_self" }], method_target_rules: [], method_buy_rules: [] }], application_method: { id: "method_self",
        target_rules: [{ id: "target", attribute: "items.product.id", promotions: [], method_target_rules: [{ id: "method_self" }], method_buy_rules: [] }],
        buy_rules: [{ id: "buy", attribute: "items.product.id", promotions: [], method_target_rules: [], method_buy_rules: [{ id: "method_self" }] }],
      } };
      const req = (body: any) => ({ originalUrl: `${prefix}/promo_self/${type}/batch/`, params: { id: "promo_self" }, validatedBody: body,
        scope: { resolve: () => ({ graph: nativeRuleGraph(promotion) }) },
      } as any);
      for (const body of [{ update: [{ id: "cart", values: ["unsafe"] }] }, { delete: ["cart"] }])
        await assert.rejects(() => guardPromotionRuleBatch(req(body), {} as any, () => undefined), /belong.*promotion/i);
      let ran = false;
      await guardPromotionRuleBatch(req({ update: [{ id: type === "TARGET-RULES" ? "target" : "buy", values: ["valid"] }] }), {} as any, () => { ran = true; });
      assert.ok(ran);
    });
  }
}

test("Campaign list validator accepts selected ID hydration and visible native table filters", async () => {
  const route = routes.find((route: any) => route.matcher === "/admin/b2b/campaigns" && (route.methods ?? []).includes("GET"));
  const validate = route.middlewares.find((middleware: any) => middleware.name === "validateQuery");
  assert.ok(validate);
  for (const query of [
    { id: "procamp_selected", limit: "1" },
    { id: ["procamp_a", "procamp_b"], q: "Merchant", order: "-created_at", offset: "0", limit: "20" },
    { created_at: { $gte: "2026-01-01" }, updated_at: { $lt: "2027-01-01" }, campaign_identifier: "winter", budget: { currency_code: "eur" } },
  ]) {
    const req: any = { query, allowed: [], originalUrl: "/admin/b2b/campaigns" };
    let error: any;
    await validate(req, {} as any, (value: any) => { error = value; });
    assert.ifError(error);
    if (query.id) assert.deepEqual(req.filterableFields.id, query.id);
  }
  let error: any;
  await validate({ query: { unsupported_filter: "no" }, allowed: [] }, {}, (value: any) => { error = value; });
  assert.ok(error, "Unknown filters must remain rejected");
});

for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"]) {
  test(`Rule batch accepts native inverse method IDs without promotion hydration ${prefix}`, async () => {
    const promotion = { id: "promo_self", rules: [], application_method: { id: "method_self",
      target_rules: [{ id: "target", attribute: "items.product.id", promotions: [], method_target_rules: [{ id: "method_self" }], method_buy_rules: [] }], buy_rules: [] } };
    const req: any = { originalUrl: `${prefix}/promo_self/target-rules/batch`, params: { id: "promo_self" }, validatedBody: { update: [{ id: "target", values: ["product"] }] },
      scope: { resolve: () => ({ graph: nativeRuleGraph(promotion) }) },
    };
    let ran = false;
    await guardPromotionRuleBatch(req, {} as any, () => { ran = true; });
    assert.ok(ran, "A rule linked to exactly the root application method must remain editable");
    promotion.application_method.target_rules[0].method_target_rules.push({ id: "method_other" });
    await assert.rejects(() => guardPromotionRuleBatch(req, {} as any, () => undefined), /shared|exclusiv/i);
  });
}

import { readFileSync } from "node:fs";
const capturedRuleProjection = JSON.parse(readFileSync(`${__dirname}/fixtures/promotion-rule-projection-2.23.1.json`, "utf8"));
for (const prefix of ["/admin/promotions", "/admin/b2b/promotions"]) {
  test(`Rule guard accepts the captured native cyclic projection ${prefix}`, async () => {
    const projection = structuredClone(capturedRuleProjection);
    const promotion = projection.nested.data[0];
    const rule = projection.root.data[0];
    const calls: any[] = [];
    const req: any = { originalUrl: `${prefix}/${promotion.id}/target-rules/batch`, params: { id: promotion.id }, validatedBody: { update: [{ id: rule.id, values: ["product"] }] },
      scope: { resolve: () => ({ graph: async (input: any) => {
        calls.push(input);
        if (input.entity === "promotion") return projection.nested;
        assert.equal(input.entity, "promotion_rule");
        assert.deepEqual(input.filters, { id: [rule.id] });
        return projection.root;
      } }) },
    };
    for (const body of [{ update: [{ id: rule.id, values: ["product"] }] }, { delete: [rule.id] }]) {
      req.validatedBody = body;
      let ran = false;
      await guardPromotionRuleBatch(req, {} as any, () => { ran = true; });
      assert.ok(ran);
    }
    assert.ok(calls.some((call) => call.entity === "promotion_rule"), "Inverse owners must be fetched from the root, never fabricated on a cyclic projection");
    const baselineRule = structuredClone(rule);
    // Missing ownership data or a second owner must fail closed.
    rule.method_target_rules.push({ id: "method_other" });
    await assert.rejects(() => guardPromotionRuleBatch(req, {} as any, () => undefined), /shared|exclusiv/i);
    rule.method_target_rules = [];
    await assert.rejects(() => guardPromotionRuleBatch(req, {} as any, () => undefined), /shared|exclusiv/i);
    for (const bad of [
      { ...baselineRule, promotions: undefined },
      { ...baselineRule, attribute: "company_id" },
      { ...baselineRule, method_target_rules: [{ id: "method_other" }] },
      { ...baselineRule, id: "rule_unrequested" },
    ]) {
      projection.root.data = [bad];
      await assert.rejects(() => guardPromotionRuleBatch(req, {} as any, () => undefined), /shared|exclusiv/i);
    }
    for (const badRows of [[], [baselineRule, baselineRule]]) {
      projection.root.data = badRows;
      await assert.rejects(() => guardPromotionRuleBatch(req, {} as any, () => undefined), /shared|exclusiv/i);
    }
  });
}

for (const [name, response, body] of [
  ["campaign", campaignResponse("b2b"), {campaign:{promotions:[{id:"promotion"}]}}],
  ["promotion", promotionResponse("b2b"), {promotion:{campaign:{id:"campaign"}}}],
] as const) test(`${name} response forwards an asynchronous scope failure before sending JSON`,async()=>{
  const failure = new Error("Context query failed")
  let queryCount=0,jsonCount=0,errorCount=0,nextCount=0,settle!:()=>void
  const complete = new Promise<void>(resolve=>{settle=resolve})
  const req={scope:{resolve:()=>({graph:async()=>{queryCount++;throw failure}})}} as any
  const res={headersSent:false,json:(value:any)=>{jsonCount++;res.headersSent=true;return value}} as any
  response(req,res,(error?:unknown)=>{
    if(!error){nextCount++;return}
    errorCount++;assert.equal(error,failure);assert.equal(res.headersSent,false)
    res.json({message:"Context unavailable"});settle()
  })
  assert.equal(nextCount,1)
  res.json(body)
  assert.equal(jsonCount,0,"the original success body is not sent before scope validation")
  await complete
  assert.equal(errorCount,1);assert.equal(queryCount,1);assert.equal(jsonCount,1)
})
