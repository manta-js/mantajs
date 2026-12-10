export function enabledFlag(name: string, value?: string): boolean {
  if (value === undefined || value === "false") return false
  if (value === "true") return true
  throw new Error(`${name} must be true or false`)
}

/** Package availability never enables a plugin. Registration is explicit. */
export function mantaPlugins(env: Record<string, string | undefined>) {
  const composition = env.MANTA_COMPOSITION ?? "core"
  if (!["core", "quotation", "sales", "all"].includes(composition))
    throw new Error("MANTA_COMPOSITION must be core, quotation, sales or all")
  const plugins = [{ resolve: "@mantajs/core", options: {} }]
  if (composition === "quotation" || composition === "all")
    plugins.push({ resolve: "@mantajs/quotation", options: {} })
  if (composition === "sales" || composition === "all")
    plugins.push({ resolve: "@mantajs/sales-proposals", options: {} })
  return plugins
}
