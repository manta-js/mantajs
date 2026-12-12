import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, PriceListStatus, PriceListType } from "@medusajs/framework/utils"
import { createPriceListsWorkflow } from "@medusajs/medusa/core-flows"
import catalog from "./catalog-seed.json"
import { assertDemoCommerceSeedAllowed } from "./demo-commerce-seed"
import { FIXTURE_OWNER } from "./starter-seed"
import { DEMO_PRICE_OWNER, seedDemoPrices, type DemoNativePriceList, type DemoPriceSeedInput } from "./demo-price-seed"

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
    return seedDemoPrices({
      // Metadata identifies the same list after merchant renames; the reserved
      // titles are checked too. No default page limit may hide a collision.
      listPriceLists: () => container.resolve<{
        listPriceLists(filter: Record<string, never>, config: { take: null; select: string[] }): Promise<DemoNativePriceList[]>
      }>(Modules.PRICING).listPriceLists({}, { take: null, select: ["id", "title", "metadata"] }),
      createNativePriceList: async (data) => {
        const { result } = await createPriceListsWorkflow(container).run({ input: {
          price_lists_data: [{ ...data, status: PriceListStatus.ACTIVE, type: PriceListType.OVERRIDE }],
        } })
        return result[0]
      },
    }, { companies, products, catalog })
  })
}
