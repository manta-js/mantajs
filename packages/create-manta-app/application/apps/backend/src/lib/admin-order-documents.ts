/** Select the same Admin segment as the server's authoritative Order response. */
export function adminOrderDocumentsBase(order: { id: string; b2b_context?: unknown }): string {
  const context = order.b2b_context
  const company = typeof context === "object" && context !== null &&
    "company_id" in context && typeof context.company_id === "string" && !!context.company_id.trim()
  return `/admin/${company ? "b2b/" : ""}orders/${encodeURIComponent(order.id)}`
}
