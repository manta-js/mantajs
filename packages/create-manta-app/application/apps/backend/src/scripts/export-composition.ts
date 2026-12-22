import type { ExecArgs } from "@medusajs/framework/types"

type LegacyRow = Record<string, unknown>
type LegacyService = Record<string, unknown>
type Scope = {
  hasRegistration(name: string): boolean
  resolve<T>(name: string): T
}

/** Read historical rows directly: current settings helpers may already report
 * static configuration. Nothing is applied to source files or persisted state. */
export async function exportComposition(scope: Scope) {
  const plugins: string[] = []
  const options: Record<string, unknown> = {}
  if (!scope.hasRegistration("b2b_core")) return { mode: "b2c", plugins, options }
  async function row(module: string, method: string, filter: Record<string, string>) {
    const service = scope.resolve<LegacyService>(module)
    const list = service[method]
    if (typeof list !== "function") throw new Error(`Legacy reader unavailable: ${module}.${method}`)
    const rows: LegacyRow[] = await list.call(service, filter, { take: 2 })
    if (!Array.isArray(rows) || rows.length > 1) throw new Error(`Ambiguous legacy settings: ${module}`)
    return rows[0]
  }
  function flag(value: unknown, fallback = true) {
    if (value === undefined || value === null) return fallback
    if (typeof value !== "boolean") throw new Error("Invalid legacy composition flag")
    return value
  }
  const commerce = await row("b2b_core", "listCommerceSettings", { scope: "store" })
  const mode = commerce?.mode ?? "mixed"
  if (mode !== "mixed" && mode !== "b2b_only") throw new Error("Invalid legacy commerce mode")
  if (scope.hasRegistration("b2b_draft_owner") && scope.resolve<{id:string}>("b2b_draft_owner").id === "sales_proposals") {
    const owner = scope.resolve<{capabilities(scope: Scope): LegacyRow}>("b2b_draft_owner")
    const flags = owner.capabilities(scope)
    plugins.push("sales-proposals")
    options["sales-proposals"] = {
      merchant: flag(flags.merchant, false),
      quote: flag(flags.canInitiate, false),
      assistance: flag(flags.assistance, false),
      messages: flag(flags.messages, false),
      changes: flag(flags.changes, false),
    }
  } else if (scope.hasRegistration("b2b_proposition_management")) {
    const engine = scope.resolve<LegacyService>("b2b_proposition_management")
    const features = engine.negotiationFeatures
    if (!(features instanceof Set)) throw new Error("Legacy negotiation features unavailable")
    const quote = await row("b2b_proposition_management", "listQuoteSettings", { id: "default" })
    const customer = features.has("quotation") && flag(quote?.customer_initiated)
    const merchant = features.has("sales-proposals") && flag(quote?.merchant_initiated)
    if (customer || merchant) {
      plugins.push("sales-proposals")
      options["sales-proposals"] = { merchant, quote: customer }
    }
  }
  if (scope.hasRegistration("lists")) {
    const lists = await row("lists", "listListsSettings", { id: "lists_settings" })
    if (flag(lists?.enabled)) {
      plugins.push("lists")
      options.lists = {
        personal_enabled: flag(lists?.personal_enabled),
        company_enabled: flag(lists?.company_enabled),
        templates_enabled: flag(lists?.templates_enabled),
      }
    }
  }
  if (scope.hasRegistration("companyCredit")) {
    const credit = await row("companyCredit", "listCompanyCreditSettings", { key: "company-credit" })
    if (flag(credit?.enabled)) plugins.push("company-credit")
  }
  if (scope.hasRegistration("purchase_rules")) {
    const purchase = await row("purchase_rules", "listPurchaseRulesSettings", { id: "default" })
    if (flag(purchase?.enabled)) plugins.push("purchase-rules")
  }
  return { mode, plugins, options }
}

export default async function exportLegacyComposition({ container }: ExecArgs) {
  console.log(JSON.stringify(await exportComposition(container), null, 2))
}
