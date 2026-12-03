type RuleValueQueryParams = {
  id?: string | string[]
  value?: string | string[]
  q?: string
  offset?: number
  limit?: number
}

/** Combobox hydration calls selections IDs; native rule options call them values. */
export function ruleValueQuery(
  params: RuleValueQueryParams,
  attribute?: string,
  supportedCurrencies?: readonly string[]
) {
  const { id, value: requested, ...query } = params
  let value = id ?? requested
  const asArray = (input: string | string[]) => Array.isArray(input) ? input : [input]
  if (id !== undefined && requested !== undefined) {
    const selected = asArray(id).filter((entry) => asArray(requested).includes(entry))
    value = typeof id === "string" && selected.length === 1 ? selected[0] : selected
  }
  if (attribute === "currency_code" && supportedCurrencies !== undefined) {
    const selected = value === undefined
      ? [...supportedCurrencies]
      : asArray(value).filter((entry) => supportedCurrencies.includes(entry))
    value = typeof value === "string" && selected.length === 1 ? selected[0] : selected
  }
  return value === undefined ? query : { ...query, value }
}
