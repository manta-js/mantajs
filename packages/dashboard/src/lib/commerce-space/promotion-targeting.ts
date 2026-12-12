/** Campaigns in the business space require promotions that cannot apply to a
 * personal purchase. A shared legacy promotion must first be retargeted. */
export function isBusinessOnlyPromotion(promotion: { rules?: { attribute?: string; values?: { value?: string }[] }[] | null }) {
  const rules = promotion.rules ?? []
  if (rules.some((rule) => ["company_id", "company_group_ids", "company_audience"].includes(rule.attribute || ""))) return true
  const types = rules.filter((rule) => rule.attribute === "commerce_type").flatMap((rule) => rule.values?.map((value) => value.value) ?? [])
  return types.includes("b2b") && !types.includes("b2c")
}
