export type DraftRule = { id?: string; attribute: string; operator: string; values: unknown; disguised?: boolean }
/** Native batch projections may omit attributes/operators or value fields. Keep
 * their real type instead of asserting that an incomplete response is complete. */
export type CreatedRule = { id: string; attribute?: string; operator?: string; values?: unknown }
export type RuleCommit = { created?: CreatedRule[]; removed?: string[] }
const signature = (rule: { attribute?: string; operator?: string; values?: unknown }) => {
  if (!rule.attribute?.trim() || !rule.operator?.trim() || rule.values == null) return undefined
  const values: string[] = []
  for (const candidate of [rule.values].flat()) {
    const value = candidate && typeof candidate === "object" && "value" in candidate ? candidate.value : candidate
    // A native value projection containing only its ID is not a usable value.
    if (value == null || typeof value === "object") return undefined
    values.push(String(value))
  }
  return JSON.stringify([rule.attribute, rule.operator, values.sort()])
}
const reconciliationError = () => new Error("Created promotion rules could not be reconciled. Reload before saving again.")

/** Batch refetch order is not guaranteed. Match each new native ID once, without
 * replacing the merchant's values, labels or other unsaved form fields. */
export function reconcileCreatedRules<T extends DraftRule>(draft: T[], created: CreatedRule[]): T[] {
  const available = created.map(rule => {
    const key = signature(rule)
    if (!rule.id || key === undefined) throw reconciliationError()
    return { rule, key }
  })
  const next = draft.map(rule => {
    if (rule.id || rule.disguised) return rule
    const key = signature(rule)
    if (key === undefined) throw reconciliationError()
    const index = available.findIndex(candidate => candidate.key === key)
    if (index < 0) throw reconciliationError()
    const [persisted] = available.splice(index, 1)
    return { ...rule, id: persisted.rule.id }
  })
  if (available.length) throw reconciliationError()
  return next
}
