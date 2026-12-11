export type CapabilityScope = { resolve<T>(name: string): T; hasRegistration?(name:string):boolean }
type CommerceMode = "mixed" | "b2b_only"
type CapabilityReader = {
  addons?(scope:CapabilityScope):Promise<Record<string,unknown>>
  features(scope: CapabilityScope): { customer: boolean; merchant: boolean }
  settings(scope: CapabilityScope): Promise<{
    customer_initiated: boolean
    merchant_initiated: boolean
  }>
}

/** Installation and initiation are separate: disabling creation keeps history.
 * These installation-wide flags grant no actor or Company permission.
 * Runtime failures deliberately propagate; an outage is not plugin absence.
 */
export async function starterCapabilities(
  scope: CapabilityScope,
  mode: CommerceMode,
  reader: CapabilityReader
) {
  const features = reader.features(scope)
  const settings = await reader.settings(scope)
  if ([features.customer, features.merchant, settings.customer_initiated, settings.merchant_initiated]
    .some(value => typeof value !== "boolean"))
    throw new Error("Invalid runtime negotiation capabilities")
  const capability = (installed: boolean, initiate: boolean) => ({
    installed,
    read: installed,
    canInitiate: installed && initiate,
  })
  return {
    version: 1 as const,
    mode,
    core: true as const,
    quotation: capability(features.customer, settings.customer_initiated),
    salesProposals: capability(features.merchant, settings.merchant_initiated),
    ...(reader.addons?await reader.addons(scope):{}),
  }
}
