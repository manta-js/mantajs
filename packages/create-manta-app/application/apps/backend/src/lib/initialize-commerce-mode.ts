export type CommerceStore = {
 listCommerceSettings(filter: {scope: string}, config: {take: number}): Promise<{mode: string}[]>
 createCommerceSettings(...args: any[]): Promise<any>
 updateCommerceSettings(...args: any[]): Promise<any>
}
type ModeWriter = (service: CommerceStore, mode: string) => Promise<any>

/** Demo initialization only. An existing merchant choice always wins, including
 * a row created between the first read and the Core helper's upsert read.
 */
export async function initializeStarterCommerceMode(
  service: CommerceStore,
  requestedMode: string,
  write: ModeWriter
) {
  if (requestedMode !== "mixed" && requestedMode !== "b2b_only")
    throw new Error("COMMERCE_MODE must be mixed or b2b_only")
  const [existing] = await service.listCommerceSettings({ scope: "store" }, { take: 1 })
  if (existing) {
    if (existing.mode !== "mixed" && existing.mode !== "b2b_only")
      throw new Error("The persistent commerce mode is invalid and was preserved")
    return {
      initialized: false,
      mode: existing.mode,
      requestedMode,
      diverged: existing.mode !== requestedMode,
    }
  }
  // The public Core helper is an upsert. For initialization its update branch
  // must refuse a concurrently created setting rather than changing that choice.
  const initialOnly: CommerceStore = {
    listCommerceSettings: service.listCommerceSettings.bind(service),
    createCommerceSettings: service.createCommerceSettings.bind(service),
    updateCommerceSettings: async () => {
      throw new Error("A merchant commerce setting appeared during initialization and was preserved; rerun the demo seed")
    },
  }
  await write(initialOnly, requestedMode)
  return { initialized: true, mode: requestedMode, requestedMode, diverged: false }
}
