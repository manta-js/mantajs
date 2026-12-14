export function enabledFlag(name: string, value?: string): boolean {
  if (value === undefined || value === "false") return false
  if (value === "true") return true
  throw new Error(`${name} must be true or false`)
}

type Plugin = { resolve: string, options: Record<string, unknown> }
type Load = (id: string) => Record<string, unknown>

/** Optional extension packages. Each is omitted unless its flag is "true".
 * Purchase rules registers itself with Core at bootstrap; credit and Bank give
 * Core a structural extension object (Core never imports them). */
const optional = [
  { flag: "MANTA_LISTS", resolve: "@mantajs/lists" },
  { flag: "MANTA_APPROVALS", resolve: "@mantajs/approvals" },
  { flag: "MANTA_SALES_REPRESENTATIVE", resolve: "@mantajs/sales-representative" },
  { flag: "MANTA_PURCHASE_RULES", resolve: "@mantajs/purchase-rules" },
  { flag: "MANTA_COMPANY_CREDIT", resolve: "@mantajs/company-credit", extension: ["@mantajs/company-credit/workflows", "companyCreditExtension"] },
  { flag: "MANTA_BANK_TRANSFER", resolve: "@mantajs/bank-transfer", extension: ["@mantajs/bank-transfer/lib/extension", "bankTransferExtension"] },
] as const

/** Package availability never enables a plugin. Registration is explicit. */
export function mantaPlugins(env: Record<string, string | undefined>, load: Load = id => require(id)) {
  const composition = env.MANTA_COMPOSITION ?? "core"
  if (!["core", "quotation", "sales", "all"].includes(composition))
    throw new Error("MANTA_COMPOSITION must be core, quotation, sales or all")
  const extensions: unknown[] = []
  const plugins: Plugin[] = [{ resolve: "@mantajs/core", options: { extensions } }]
  if (composition === "quotation" || composition === "all")
    plugins.push({ resolve: "@mantajs/quotation", options: {} })
  if (composition === "sales" || composition === "all")
    plugins.push({ resolve: "@mantajs/sales-proposals", options: {} })
  for (const entry of optional) {
    if (!enabledFlag(entry.flag, env[entry.flag])) continue
    plugins.push({ resolve: entry.resolve, options: {} })
    if (!("extension" in entry)) continue
    const [id, name] = entry.extension
    const extension = load(id)[name]
    if (!extension) throw new Error(`${id} does not export ${name}`)
    extensions.push(extension)
  }
  if (enabledFlag("MANTA_DOCUMENTS", env.MANTA_DOCUMENTS))
    plugins.push({ resolve: "@mantajs/documents", options: { private_storage_verified: true, private_download_links: false } })
  return plugins
}

/** Bank transfer module and native payment provider (`pp_bank-transfer_bank`). */
export function bankTransferModules(env: Record<string, string | undefined>) {
  if (!enabledFlag("MANTA_BANK_TRANSFER", env.MANTA_BANK_TRANSFER)) return []
  return [
    { resolve: "@mantajs/bank-transfer/modules/bank-transfer" },
    {
      resolve: "@medusajs/medusa/payment",
      options: { providers: [{
        resolve: "@mantajs/bank-transfer/providers/bank-transfer",
        id: "bank",
        options: { instructions: env.BANK_TRANSFER_INSTRUCTIONS },
      }] },
    },
  ]
}
