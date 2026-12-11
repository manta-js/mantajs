import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { companyAudienceTokens, readCompanyAudience } from "../src/lib/company-offer-audience";
import { cartPricingHook, cartPromotionHook } from "../src/lib/commercial-hooks";
import { getCreateCompanyRules } from "../src/lib/audiences";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { Migration20261211120000 } from "../src/modules/b2b-core/migrations/Migration20261211120000";

// Evaluate the actual pinned native engine: a test implementation of OR would
// hide an attribute/array incompatibility in Medusa's promotion evaluator.
const nativeRequire = createRequire(join(process.cwd(), "package.json"));
const { areRulesValidForContext } = nativeRequire(join(dirname(nativeRequire.resolve("@medusajs/promotion")), "utils/validations/promotion-rule.js"));
const rule = (attribute: string, values: string[]) => ({ attribute, operator: "in", values: values.map(value => ({ value })) });

function scope() {
  const memberships: Record<string, string[]> = { A: ["resellers"], B: ["resellers"], C: [], D: [] };
  const cart = { id: "A", currency_code: "eur", sales_channel_id: "channel", metadata: {}, customer: { id: "person", groups: [{ id: "vip" }] } };
  return { memberships, cart, container: { resolve: (key: string) => {
    if (key === "b2b_core") return {
      listCartContexts: async ({ cart_id }: any) => cart_id === "personal" ? [] : [{ company_id: cart_id }],
      getCompanyGroupIds: async (id: string) => memberships[id],
      retrieveCompany: async (id: string) => ({ id, status: "active", currency_code: "eur" }),
    };
    if (key === "query") return { graph: async ({ filters }: any) => ({ data: [{ ...cart, id: filters.id }] }) };
    throw new Error(`Unexpected dependency ${key}`);
  } } };
}

for (const [label, companies, groups, eligible] of [
  ["direct only", ["C"], [], ["C"]],
  ["group only", [], ["resellers"], ["A", "B"]],
  ["mixed", ["C"], ["resellers"], ["A", "B", "C"]],
  ["overlap", ["A"], ["resellers"], ["A", "B"]],
] as const) test(`native promotion ${label}: direct OR current group, unrelated Company excluded`, async () => {
  const f = scope();
  const rules = [rule("company_audience", companyAudienceTokens(companies, groups)), rule("commerce_type", ["b2b"]), rule("country", ["fr"])];
  for (const id of ["A", "B", "C", "D"]) {
    const result = await cartPromotionHook({ cart: { ...f.cart, id } }, { container: f.container });
    const context = { ...result.output, country: "fr" };
    assert.equal(areRulesValidForContext(rules, context), eligible.includes(id as never), id);
    assert.equal(areRulesValidForContext(rules, { ...context, country: "de" }), false, "native country remains cumulative");
    assert.equal(areRulesValidForContext(rules, { ...context, commerce_type: "b2c" }), false);
  }
  assert.equal(rules.filter(r => r.attribute === "company_audience").length, 1, "one rule, not duplicated promotions or discounts");
});

test("cart pricing and promotion recompute group tokens after membership changes; client metadata cannot supply them", async () => {
  const f = scope();
  const cart = { ...f.cart, company_audience: ["company:forged"], metadata: { company_audience: ["company:forged"] } };
  for (const hook of [cartPricingHook, cartPromotionHook]) {
    const context = (await hook({ cart }, { container: f.container })).output;
    assert.ok("company_audience" in context, "B2B hook must return its server-owned union context");
    assert.deepEqual(context.company_audience, ["company:A", "group:resellers"]);
  }
  f.memberships.A = [];
  for (const hook of [cartPricingHook, cartPromotionHook]) {
    const context = (await hook({ cart }, { container: f.container })).output;
    assert.ok("company_audience" in context, "B2B hook must keep Company targeting after the last group is removed");
    assert.deepEqual(context.company_audience, ["company:A"]);
    assert.equal(areRulesValidForContext([rule("company_audience", ["group:resellers"])], context), false);
  }
  const personal = (await cartPromotionHook({ cart: { ...cart, id: "personal" } }, { container: f.container })).output;
  assert.deepEqual(personal, { commerce_type: "b2c" });
  assert.equal(areRulesValidForContext([rule("company_audience", ["company:A"])], personal), false);
  assert.equal(areRulesValidForContext([rule("commerce_type", ["b2c", "b2b"])], personal), true);
});

test("new audiences emit one disjoint token namespace; duplicates and overlap remain legal", async () => {
  const req = { body: { additional_data: { b2b_audience: { company_ids: ["same", "same"], company_group_ids: ["same"] } } }, scope: { resolve: () => ({ listCompanies: async () => [{ id: "same" }], listCompanyGroups: async () => [{ id: "same" }] }) } } as any;
  assert.deepEqual(await getCreateCompanyRules(req), { company_audience: ["company:same", "group:same"] });
  assert.deepEqual(readCompanyAudience({ company_audience: ["company:same", "group:same", "company:same"] }), { company_ids: ["same"], company_group_ids: ["same"] });
  assert.deepEqual(readCompanyAudience({ company_id: ["legacy"], company_group_ids: ["old"] }), { company_ids: ["legacy"], company_group_ids: ["old"] });
});

test("extensions cannot declare the server-owned union context", () => {
  assert.throws(() => new B2BExtensionRegistry().register({ id: "forgery", commercial_keys: ["company_audience"], commercialContext: () => ({ company_audience: ["company:other"] }) }), /reserved/i);
});

test("union migration preserves a checked rollback and recalculates native pricing count", async () => {
  const up: string[] = [], down: string[] = [];
  await Migration20261211120000.prototype.up.call({ addSql: (sql: string) => up.push(sql) } as any);
  await Migration20261211120000.prototype.down.call({ addSql: (sql: string) => down.push(sql) } as any);
  assert.match(up.join("\n"), /set rules_count=/);
  assert.match(up.join("\n"), /r.attribute='company_id' and r.operator='eq'/);
  assert.ok(up.join("\n").indexOf("before_state) values") < up.join("\n").indexOf("insert into price_list_rule"));
  assert.ok(down.join("\n").indexOf("rollback refused") < down.join("\n").indexOf("delete from"));
  assert.match(up.join("\n"), /native_schema_absent/);
  assert.match(up.join("\n"), /partial native Pricing\/Promotion schema/);
  assert.doesNotMatch(up.join("\n"), /delete from promotion_rule(?:\s|;)/, "shared legacy rule objects and method ownership remain intact");
});

test("legacy EQ is equivalent to IN for scalar Company, not for current group arrays", () => {
  const eq = (attribute: string, values: string[]) => ({ ...rule(attribute, values), operator: "eq" });
  for (const id of ["A", "B"]) assert.equal(
    areRulesValidForContext([eq("company_id", ["A"])], { company_id: id }),
    areRulesValidForContext([rule("company_id", ["A"])], { company_id: id }),
  );
  const context = { company_group_ids: ["resellers", "other-group"] };
  assert.equal(areRulesValidForContext([eq("company_group_ids", ["resellers"])], context), false);
  assert.equal(areRulesValidForContext([rule("company_group_ids", ["resellers"])], context), true);
});

test("audience creation cannot accept client-owned union context tokens", async () => {
  const req = { body: { additional_data: { b2b_audience: { company_audience: ["company:forged"] } } }, scope: { resolve: () => { throw new Error("must reject before target lookup"); } } } as any;
  await assert.rejects(getCreateCompanyRules(req), /Invalid company or company group selection/);
});
