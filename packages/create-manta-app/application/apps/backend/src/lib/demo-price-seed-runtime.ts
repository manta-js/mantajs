import type { IPricingModuleService, MedusaContainer, PricingTypes } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, PriceListStatus, PriceListType } from "@medusajs/framework/utils"
import catalog from "./catalog-seed.json"
import { assertDemoCommerceSeedAllowed } from "./demo-commerce-seed"
import { FIXTURE_OWNER } from "./starter-seed"
import { DEMO_PRICE_OWNER, seedDemoPrices, type DemoPriceSeedInput } from "./demo-price-seed"

export async function seedDemoPricesRuntime(container: MedusaContainer, companies: DemoPriceSeedInput["companies"]) {
  assertDemoCommerceSeedAllowed(process.env)
  const core = container.resolve<{ retrieveCompany(id: string): Promise<{ metadata?: Record<string, unknown> | null }> }>("b2b_core")
  for (const company of companies) {
    const stored = await core.retrieveCompany(company.id)
    if (stored.metadata?.starter_fixture !== FIXTURE_OWNER) throw new Error("Demo pricing Company ownership collision")
  }
  return container.resolve(Modules.LOCKING).execute(DEMO_PRICE_OWNER, async () => {
    const { data: products } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product", fields: ["id", "handle", "metadata", "variants.id"],
      filters: { handle: catalog.products.map((product) => product.id) },
    })
    const variantIds = products.flatMap((product) => (product.variants ?? [])
      .map((variant) => variant?.id).filter((id): id is string => typeof id === "string"))
    // Resolve the native links used by validateVariantPriceLinksStep. The public
    // pricing module accepts price_set_id and explicitly declares type=override;
    // the 2.25.1 workflow input declaration omits type.
    const links = await container.resolve(ContainerRegistrationKeys.REMOTE_QUERY)({
      entryPoint: "product_variant_price_set", fields: ["variant_id", "price_set_id"],
      variables: { variant_id: variantIds },
    })
    const priceSets = new Map<string, string>()
    for (const link of links) {
      if (typeof link.variant_id !== "string" || typeof link.price_set_id !== "string" || !link.price_set_id ||
        !variantIds.includes(link.variant_id) || priceSets.has(link.variant_id))
        throw new Error("Ambiguous native demo variant price-set link")
      priceSets.set(link.variant_id, link.price_set_id)
    }
    if (variantIds.some((id) => !priceSets.has(id)))
      throw new Error("Missing native demo variant price-set link")
    const pricing = container.resolve<IPricingModuleService>(Modules.PRICING)
    return seedDemoPrices({
      // Metadata identifies the same list after merchant renames; the reserved
      // titles are checked too. No default page limit may hide a collision.
      listPriceLists: () => pricing.listPriceLists({}, { take: null, select: ["id", "title", "metadata"] }),
      createNativePriceList: async (data) => {
        const nativeInput: PricingTypes.CreatePriceListDTO = {
          ...data, status: PriceListStatus.ACTIVE, type: PriceListType.OVERRIDE,
          prices: data.prices.map((price) => ({
            currency_code: price.currency_code, amount: price.amount,
            price_set_id: priceSets.get(price.variant_id)!,
          })),
        }
        const [created] = await pricing.createPriceLists([nativeInput])
        return created
      },
    }, { companies, products, catalog })
  })
}
