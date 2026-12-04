import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

/** Import-only fixture: native APIs create independent rules, so real pivot rows
 * reproduce historical/imported sharing. No request interception or fake data. */
export async function seedSharedPromotionRules({
  container, companyId, productId, regionId,
}: { container: any; companyId: string; productId: string; regionId: string }) {
  const promotion = container.resolve(Modules.PROMOTION);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const sql = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const suffix = Date.now().toString(36);
  const base = {
    type: "buyget", status: "active", is_automatic: false,
    application_method: {
      value: 100, type: "percentage", target_type: "items", allocation: "each",
      apply_to_quantity: 1, buy_rules_min_quantity: 1, max_quantity: 1,
      target_rules: [{ attribute: "items.product.id", operator: "eq", values: [productId] }],
      buy_rules: [{ attribute: "items.product.id", operator: "eq", values: [productId] }],
    },
  };
  const businessCode = `SHARED-BUSINESS-${suffix}`;
  const personalCode = `SHARED-PERSONAL-${suffix}`;
  const created = await promotion.createPromotions([
    { ...structuredClone(base), code: businessCode, rules: [
      { attribute: "commerce_type", operator: "in", values: ["b2b"] },
      { attribute: "company_id", operator: "in", values: [companyId] },
      { attribute: "region.id", operator: "eq", values: [regionId] },
    ] },
    { ...structuredClone(base), code: personalCode, rules: [
      { attribute: "commerce_type", operator: "in", values: ["b2c"] },
      { attribute: "region.id", operator: "eq", values: [regionId] },
    ] },
  ]);
  // Native createPromotions re-reads through listPromotions without ordering.
  // Match exact unique codes, then verify the persisted channel before importing.
  const exact = (code: string) => {
    const matches = created.filter((row: any) => row.code === code);
    if (matches.length !== 1 || !matches[0].id) throw new Error(`Shared rule fixture requires one promotion for ${code}`);
    return matches[0];
  };
  if (created.length !== 2) throw new Error("Shared rule fixture requires exactly two created promotions");
  const business = exact(businessCode);
  const personal = exact(personalCode);
  if (business.id === personal.id) throw new Error("Shared rule fixture requires distinct promotion IDs");
  const { data } = await query.graph({ entity: "promotion", filters: { id: [business.id, personal.id] },
    fields: ["id", "code", "rules.id", "rules.attribute", "rules.values.value", "application_method.id", "application_method.target_rules.id", "application_method.buy_rules.id"],
  });
  const verified = (id: string, code: string, channel: string, company: string | undefined) => {
    const rows = data.filter((row: any) => row.id === id);
    if (rows.length !== 1 || rows[0].code !== code) throw new Error("Shared rule fixture persisted code mismatch");
    const row = rows[0];
    const values = (attribute: string) => row.rules.filter((rule: any) => rule.attribute === attribute)
      .flatMap((rule: any) => rule.values.map((value: any) => value.value));
    if (JSON.stringify(values("commerce_type")) !== JSON.stringify([channel]) ||
      JSON.stringify(values("company_id")) !== JSON.stringify(company ? [company] : []) ||
      values("company_group_ids").length || values("company_group_id").length) {
      throw new Error("Shared rule fixture persisted segmentation mismatch");
    }
    return row;
  };
  if (data.length !== 2) throw new Error("Shared rule fixture requires exactly two persisted promotions");
  const source = verified(business.id, businessCode, "b2b", companyId);
  const recipient = verified(personal.id, personalCode, "b2c", undefined);
  const ruleIds = {
    rules: source.rules.find((rule: any) => rule.attribute === "region.id")?.id,
    "target-rules": source.application_method.target_rules[0]?.id,
    "buy-rules": source.application_method.buy_rules[0]?.id,
  };
  if (Object.values(ruleIds).some((id) => !id)) throw new Error("Shared rule import requires three real rule IDs");
  await sql.transaction(async (trx: any) => {
    await trx("promotion_promotion_rule").insert({ promotion_id: personal.id, promotion_rule_id: ruleIds.rules });
    for (const [type, table] of [["target-rules", "application_method_target_rules"], ["buy-rules", "application_method_buy_rules"]] as const)
      await trx(table).insert({ application_method_id: recipient.application_method.id, promotion_rule_id: ruleIds[type] });
  });
  return { shared_rule_fixture: { business_promotion_id: business.id, personal_promotion_id: personal.id,
    personal_cart_rule_id: recipient.rules.find((rule: any) => rule.attribute === "region.id")?.id, rules: ruleIds } };
}
