export type DraftRule = { id?: string; attribute: string; operator: string; values: unknown; disguised?: boolean }
export type CreatedRule = { id: string; attribute: string; operator: string; values: unknown }
export type RuleCommit = { created?: CreatedRule[]; removed?: string[] }
const signature = (rule: DraftRule) => {
  const values = [rule.values].flat().map(value => value && typeof value === "object" && "value" in value ? value.value : value)
  return JSON.stringify([rule.attribute, rule.operator, values.map(String).sort()])
}

/** Batch refetch order is not guaranteed. Match each new native ID once, without
 * replacing the merchant's values, labels or other unsaved form fields. */
export function reconcileCreatedRules<T extends DraftRule>(draft: T[], created: CreatedRule[]): T[] {
  const available = [...created]
  const next = draft.map(rule => {
    if (rule.id || rule.disguised) return rule
    const index = available.findIndex(candidate => candidate.id && signature(candidate) === signature(rule))
    if (index < 0) throw new Error("Created promotion rules could not be reconciled. Reload before saving again.")
    const [persisted] = available.splice(index, 1)
    return { ...rule, id: persisted.id }
  })
  if (available.length) throw new Error("Created promotion rules could not be reconciled. Reload before saving again.")
  return next
}
