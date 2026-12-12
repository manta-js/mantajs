export const DEMO_PRICE_OWNER = "manta-demo-pricing-v1"
type Metadata = Record<string, unknown> | null
export type DemoNativePriceList = { id: string; title?: string; metadata?: Metadata }
export type DemoNativePriceListInput = {
  title: string; description: string; type: "override"; status: "active";
  metadata: Record<string, unknown>;
  rules: Record<string, string[]>;
  prices: { variant_id: string; currency_code: "eur"; amount: number }[];
}
export type DemoPriceSeedAdapter = {
  listPriceLists(): Promise<DemoNativePriceList[]>
  createNativePriceList(input: DemoNativePriceListInput): Promise<DemoNativePriceList>
}
export type DemoPriceSeedInput = {
  companies: { key: string; id: string; name: string }[]
  products: { id: string; handle?: string | null; metadata?: Metadata; variants?: ({ id?: string | null } | null)[] | null }[]
  catalog: { version: number; products: { id: string; tradePrice: number }[] }
}

/** This seed creates native prices once. It never rewrites an existing list's
 * status, audience, name or prices, even when a merchant changes the demo terms. */
export async function seedDemoPrices(adapter: DemoPriceSeedAdapter, input: DemoPriceSeedInput) {
  const terms = [{ key: "atelier", factor: 1 }, { key: "studio", factor: 0.8 }]
  if (input.companies.length !== 2 || new Set(input.companies.map((company) => company.id)).size !== 2 ||
    terms.some((term) => input.companies.filter((company) => company.key === term.key).length !== 1))
    throw new Error("Ambiguous demo company price coverage")
  if (input.products.length !== input.catalog.products.length || !input.products.length)
    throw new Error("Incomplete demo product price coverage")
  const variants = new Set<string>()
  const priceRows = input.catalog.products.flatMap((product) => {
    const matching = input.products.filter((row) => row.handle === product.id)
    if (matching.length !== 1 || matching[0].metadata?.manta_seed !== input.catalog.version)
      throw new Error(`Demo pricing catalog ownership collision: ${product.id}`)
    if (!Number.isFinite(product.tradePrice) || product.tradePrice <= 0)
      throw new Error(`Invalid demo price: ${product.id}`)
    const rows = matching[0].variants
    if (!rows?.length) throw new Error(`Missing demo variant price coverage: ${product.id}`)
    return rows.map((variant) => {
      if (!variant?.id || variants.has(variant.id)) throw new Error("Missing or duplicate demo variant price coverage")
      variants.add(variant.id)
      return { variant_id: variant.id, currency_code: "eur" as const, amount: product.tradePrice }
    })
  })
  const lists = await adapter.listPriceLists()
  const plans = terms.map((term) => {
    const company = input.companies.find((row) => row.key === term.key)!
    const title = `Manta demo company terms: ${term.key}`
    const owned = lists.filter((list) => list.metadata?.starter_fixture === DEMO_PRICE_OWNER && list.metadata.starter_company_id === company.id)
    if (owned.length > 1) throw new Error(`Ambiguous owned demo price list: ${company.id}`)
    const reserved = lists.filter((list) => list.title === title)
    if (reserved.some((list) => list.id !== owned[0]?.id))
      throw new Error(`Demo price list ownership collision: ${title}`)
    if (owned[0] && owned[0].metadata?.starter_company_key !== undefined && owned[0].metadata.starter_company_key !== company.key)
      throw new Error(`Demo price list company ownership collision: ${company.id}`)
    return { company, title, existing: owned[0], prices: priceRows.map((price) => ({ ...price, amount: Math.round(price.amount * term.factor * 100) / 100 })), factor: term.factor }
  })
  const price_lists = [] as { id: string; company_id: string; company_key: string; preserved: boolean; initial_trade_factor: number; initial_prices: typeof priceRows }[]
  // Every ownership/coverage check above precedes the first creation.
  for (const plan of plans) {
    const list = plan.existing || await adapter.createNativePriceList({
      title: plan.title,
      description: `Synthetic Manta demonstration terms for ${plan.company.name}; not a commercial offer.`,
      type: "override", status: "active",
      metadata: { starter_fixture: DEMO_PRICE_OWNER, starter_company_id: plan.company.id, starter_company_key: plan.company.key },
      rules: { commerce_type: ["b2b"], company_audience: [`company:${plan.company.id}`] },
      prices: plan.prices,
    })
    price_lists.push({ id: list.id, company_id: plan.company.id, company_key: plan.company.key, preserved: !!plan.existing, initial_trade_factor: plan.factor, initial_prices: plan.prices })
  }
  return { schema_version: 1, fixture: DEMO_PRICE_OWNER, currency_code: "eur", price_lists,
    note: "Native Company-scoped B2B lists. Initial seed amounts are recorded for reproducibility; preserved merchant terms may differ. B2C uses native base prices." }
}
