import test from "node:test";
import assert from "node:assert/strict";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  evaluateQuantities,
  validateCartQuantities,
  writeRule,
  writeRuleSchema,
} from "../src/lib/lists-runtime";
import { purchaseRulesExtension } from "../src/extensions";
import { evaluateCartMinimum } from "../src/lib/runtime";
function fixture() {
  const rows: any[] = [];
  const state = {
    targetDeleted: false,
    createError: undefined as Error | undefined,
  };
  const minima: any[] = [];
  const svc = {
    listCurrentRules: async () => {
      const latest = new Map();
      for (const r of rows)
        if (
          !latest.has(r.rule_key) ||
          latest.get(r.rule_key).version < r.version
        )
          latest.set(r.rule_key, r);
      return [...latest.values()];
    },
    listPurchaseRulesSettings: async () => [],
    listPurchaseRuleVersions: async (filters: any = {}, config: any = {}) =>
      rows
        .filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v))
        .sort((a, b) => b.version - a.version)
        .slice(
          config.skip ?? 0,
          (config.skip ?? 0) + (config.take ?? rows.length),
        ),
    createPurchaseRuleVersions: async (row: any) => {
      if (state.createError) throw state.createError;
      if (
        rows.some(
          (r) =>
            r.request_key === row.request_key ||
            (r.rule_key === row.rule_key && r.version === row.version),
        )
      )
        throw Object.assign(new Error("unique constraint"), { code: "23505" });
      const r = { ...row, id: `prulv_${rows.length + 1}` };
      rows.push(r);
      return r;
    },
    listPurchaseMinimumVersions: async ({ policy_key }: any) =>
      minima.filter((r) => r.policy_key === policy_key),
  };
  const scope = {
    resolve(key: string) {
      if (key === "purchase_rules") return svc;
      if (key === "b2b_core")
        return {
          getCompanyGroupIds: async () => ["group_large", "group_small"],
          retrieveCompany: async (id: string) => ({
            id,
            status: "active",
            currency_code: "eur",
          }),
          retrieveCompanyGroup: async (id: string) => ({ id }),
          listCartContexts: async () => [
            { company_id: "co_a", cart_id: "cart_a" },
          ],
        };
      if (key === "user")
        return {
          retrieveUser: async (id: string) => {
            if (id !== "user_a") throw new Error("not merchant");
            return { id };
          },
        };
      if (key === "query") {
        if (state.targetDeleted) throw new Error("Product deleted");
        return {
          graph: async ({ entity, filters }: any) => ({
            data:
              entity === "product_variant"
                ? (Array.isArray(filters.id) ? filters.id : [filters.id]).map((id: string) => ({
                    id,
                    product_id: id === "variant_other" ? "prod_b" : "prod_a",
                  }))
                : entity === "product"
                  ? [{ id: filters.id }]
                  : [
                      {
                        id: "cart_a",
                        currency_code: "eur",
                        item_total: "100",
                        item_tax_total: "0",
                      },
                    ],
          }),
        };
      }
      throw new Error(key);
    },
  } as unknown as MedusaContainer;
  return { scope, rows, minima, state };
}
const input = {
  rule_key: "list_a",
  name: "Wholesale",
  kind: "quantity" as const,
  product_id: "prod_a",
  currency_code: null,
  audience: "groups" as const,
  audience_ids: ["group_large"],
  value: "6",
  expected_version: 0,
  reason: "Pack handling",
  request_key: "request_a",
  actor_id: "user_a",
};
test("audited list write is idempotent and rejects stale versions, spoofing and dimension changes", async () => {
  const { scope, rows } = fixture();
  const first = await writeRule(scope, input);
  assert.equal(first.actor_id, "user_a");
  assert.equal(first.version, 1);
  assert.equal((await writeRule(scope, input)).id, first.id);
  assert.equal(rows.length, 1);
  await assert.rejects(
    () => writeRule(scope, { ...input, actor_id: "customer_a" }),
    /merchant/,
  );
  await assert.rejects(
    () => writeRule(scope, { ...input, value: "2" }),
    /different input/,
  );
  await assert.rejects(
    () => writeRule(scope, { ...input, request_key: "request_stale" }),
    /changed/,
  );
  await assert.rejects(
    () =>
      writeRule(scope, {
        ...input,
        request_key: "request_other",
        expected_version: 1,
        product_id: "prod_b",
      }),
    /another list/,
  );
  const second = await writeRule(scope, {
    ...input,
    request_key: "request_second",
    expected_version: 1,
    value: null,
  });
  assert.equal(second.version, 2);
  assert.equal(
    (
      await evaluateQuantities(scope, "co_a", [
        { variant_id: "va", quantity: 1 },
      ])
    )[0].minimum_quantity,
    1,
  );
});
test("concurrent list writes commit once, default keys are canonical per product", async () => {
  const { scope, rows } = fixture();
  const both = await Promise.allSettled([
    writeRule(scope, input),
    writeRule(scope, { ...input, request_key: "competing", value: "3" }),
  ]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(rows.length, 1);
  const a = await writeRule(scope, {
    ...input,
    rule_key: "random_a",
    audience: "default",
    audience_ids: [],
    request_key: "def_a",
  });
  assert.match(a.rule_key, /^default_/);
  await assert.rejects(
    () =>
      writeRule(scope, {
        ...input,
        rule_key: "random_b",
        audience: "default",
        audience_ids: [],
        request_key: "def_b",
      }),
    /changed/,
  );
});
test("validate each variant independently through the public extension", async () => {
  const { scope } = fixture();
  await writeRule(scope, input);
  await validateCartQuantities(scope, "co_a", [
    { variant_id: "va", quantity: 6 },
    { variant_id: "vb", quantity: 6 },
  ]);
  await assert.rejects(
    () =>
      validateCartQuantities(scope, "co_a", [
        { variant_id: "va", quantity: 5 },
      ]),
    /multiple of 6/,
  );
  const extension = purchaseRulesExtension();
  await assert.rejects(
    () =>
      Promise.resolve(
        extension.validatePurchase!(
          {
            operation: "cart.items.update",
            commerce_type: "b2b",
            company_id: "co_a",
            items: [{ variant_id: "va", quantity: 5 }],
            proposed_items: [{ variant_id: "va", quantity: 1 }],
          } as any,
          { container: scope },
        ),
      ),
    /received 5/,
  );
  await extension.validatePurchase!(
    {
      operation: "cart.items.update",
      commerce_type: "b2b",
      company_id: "co_a",
      items: [{ variant_id: "va", quantity: 6 }],
      proposed_items: [{ variant_id: "va", quantity: 2 }],
    } as any,
    { container: scope },
  );
  await extension.validatePurchase!(
    { operation: "cart.items.update", commerce_type: "b2c" } as any,
    {
      container: {
        resolve() {
          throw new Error("B2C must not load policies");
        },
      } as any,
    },
  );
  assert.equal(
    (
      await evaluateQuantities(scope, "co_a", [
        { variant_id: "va", quantity: 6 },
      ])
    )[0].aggregation,
    "variant",
  );
});
test("lowest overlapping company/group list wins and defaults stay fallback", async () => {
  const { scope } = fixture();
  await writeRule(scope, {
    ...input,
    audience: "default",
    audience_ids: [],
    value: "1",
  });
  await writeRule(scope, { ...input, request_key: "group" });
  await writeRule(scope, {
    ...input,
    rule_key: "company",
    audience: "companies",
    audience_ids: ["co_a"],
    value: "3",
    request_key: "company",
  });
  const [rule] = await evaluateQuantities(scope, "co_a", [
    { variant_id: "va", quantity: 3 },
  ]);
  assert.equal(rule.allowed, true);
  assert.equal(rule.minimum_quantity, 3);
  assert.equal(rule.source, "list");
});
test("new amount lists compare with old company policy; defaults do not lower targeted minima", async () => {
  const { scope, minima } = fixture();
  minima.push(
    { policy_key: "shop:default:eur", amount: "1", version: 1 },
    { policy_key: "company:co_a:eur", amount: "150", version: 2 },
  );
  await writeRule(scope, {
    ...input,
    kind: "amount",
    product_id: null,
    currency_code: "eur",
    audience: "all_b2b",
    audience_ids: [],
    value: "120",
  });
  const result = await evaluateCartMinimum(scope, "cart_a", "co_a");
  assert.equal(result.minimum_amount, "120");
  assert.equal(result.missing_amount, "20");
  assert.equal(result.source, "list");
  await writeRule(scope, {
    ...input,
    kind: "amount",
    product_id: null,
    currency_code: "eur",
    audience: "all_b2b",
    audience_ids: [],
    value: "0",
    expected_version: 1,
    request_key: "zero",
  });
  assert.equal(
    (await evaluateCartMinimum(scope, "cart_a", "co_a")).allowed,
    true,
  );
});
test("schema forbids audience mistakes and mismatched dimensions", () => {
  assert.equal(
    writeRuleSchema.safeParse({ ...input, actor_id: undefined }).success,
    false,
  );
  const { actor_id, ...body } = input;
  assert.equal(
    writeRuleSchema.safeParse({ ...body, audience: "groups", audience_ids: [] })
      .success,
    false,
  );
  assert.equal(
    writeRuleSchema.safeParse({ ...body, kind: "amount", currency_code: "eur" })
      .success,
    false,
  );
  assert.equal(
    writeRuleSchema.safeParse({ ...body, value: null }).success,
    true,
  );
});

test("reserved default keys cannot be occupied by targeted rules", async () => {
  const { scope } = fixture();
  await assert.rejects(
    () => writeRule(scope, { ...input, rule_key: "default_malicious" }),
    /reserved/,
  );
});
test("identical replay survives removed target, while unrelated creation errors retain cause", async () => {
  const { scope, state } = fixture();
  const first = await writeRule(scope, input);
  state.targetDeleted = true;
  assert.equal((await writeRule(scope, input)).id, first.id);
  state.targetDeleted = false;
  state.createError = new Error("storage unavailable");
  await assert.rejects(
    () =>
      writeRule(scope, { ...input, request_key: "next", expected_version: 1 }),
    /storage unavailable/,
  );
});


test("lot 2 refuses one variant quantity 3 through the public validator", async () => {
  const { scope } = fixture();
  await writeRule(scope, { ...input, value: "2" });
  await assert.rejects(() => validateCartQuantities(scope, "co_a", [
    { variant_id: "va", quantity: 3 },
  ]), /multiple|lot/i);
});


test("per-variant lot 2 accepts 2/4/6; lot 32 accepts 32/64, no rounding",async()=>{
  const {scope}=fixture();
  await writeRule(scope,{...input,value:"2"});
  for(const quantity of [2,4,6]) {
    const [result]=await validateCartQuantities(scope,"co_a",[{variant_id:"va",quantity}]);
    assert.equal(result.quantity,quantity);assert.equal(result.quantity_multiple,2);assert.equal(result.variant_id,"va");
  }
  await assert.rejects(()=>validateCartQuantities(scope,"co_a",[{variant_id:"va",quantity:2},{variant_id:"vb",quantity:1}]),/Variant vb.*multiple of 2/);
  const [split]=await validateCartQuantities(scope,"co_a",[{variant_id:"va",quantity:1},{variant_id:"va",quantity:1}]);
  assert.equal(split.quantity,2);
  await writeRule(scope,{...input,value:"32",expected_version:1,request_key:"lot32"});
  for(const quantity of [32,64]) await validateCartQuantities(scope,"co_a",[{variant_id:"va",quantity}]);
  await assert.rejects(()=>validateCartQuantities(scope,"co_a",[{variant_id:"va",quantity:33}]),/multiple of 32/);
});
test("variant targeting verifies product association and keeps dimension immutable",async()=>{
  const {scope}=fixture();
  await assert.rejects(()=>writeRule(scope,{...input,variant_id:"variant_other"}),/belong/);
  const first=await writeRule(scope,{...input,variant_id:"va",value:"2"});
  assert.equal(first.variant_id,"va");
  const results=await evaluateQuantities(scope,"co_a",[{variant_id:"va",quantity:3},{variant_id:"vb",quantity:3}]);
  assert.equal(results[0].allowed,false);assert.equal(results[1].allowed,true);assert.equal(results[1].quantity_multiple,1);
  await assert.rejects(()=>writeRule(scope,{...input,variant_id:"vb",expected_version:1,request_key:"move"}),/another list/);
});
test("product lot is inherited, variant default can differ, targeted lists still use lowest applicable",async()=>{
  const {scope}=fixture();
  await writeRule(scope,{...input,audience:"default",audience_ids:[],value:"4",request_key:"default_product"});
  await writeRule(scope,{...input,audience:"default",audience_ids:[],variant_id:"va",value:"2",request_key:"default_variant"});
  let results=await evaluateQuantities(scope,"co_a",[{variant_id:"va",quantity:2},{variant_id:"vb",quantity:4}]);
  assert.deepEqual(results.map(r=>r.quantity_multiple),[2,4]);
  await writeRule(scope,{...input,rule_key:"group",value:"6",request_key:"group_target"});
  await writeRule(scope,{...input,rule_key:"variant_company",audience:"companies",audience_ids:["co_a"],variant_id:"va",value:"8",request_key:"variant_target"});
  results=await evaluateQuantities(scope,"co_a",[{variant_id:"va",quantity:6},{variant_id:"vb",quantity:6}]);
  assert.deepEqual(results.map(r=>r.quantity_multiple),[6,6]);assert(results.every(r=>r.allowed));
});
test("amount rules reject a variant dimension without changing amount semantics",()=>{
  const {actor_id,...body}=input;
  assert.equal(writeRuleSchema.safeParse({...body,kind:"amount",product_id:null,currency_code:"eur",variant_id:"va"}).success,false);
});


test("public mutation and checkout hooks both refuse a nonmultiple final quantity",async()=>{
  const {scope}=fixture();await writeRule(scope,{...input,value:"2"});
  for(const operation of ["cart.items.update","cart.complete"]) {
    await assert.rejects(async()=>purchaseRulesExtension().validatePurchase!({operation,commerce_type:"b2b",company_id:"co_a",cart_id:"cart_a",items:[{variant_id:"va",quantity:3}],proposed_items:[{variant_id:"va",quantity:2}]} as any,{container:scope}),/multiple of 2/);
  }
});
test("legacy product request keys replay after nullable variant migration",async()=>{
  const {scope,rows,state}=fixture();const first=await writeRule(scope,input);
  // Represents an old persisted row after ADD COLUMN: variant_id is null.
  rows[0].variant_id=null;state.targetDeleted=true;
  const replay=await writeRule(scope,{...input,variant_id:null});
  assert.equal(replay.id,first.id);assert.equal(replay.fingerprint,first.fingerprint);assert.equal(rows.length,1);
});
