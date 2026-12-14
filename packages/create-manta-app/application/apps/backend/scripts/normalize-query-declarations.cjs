// Only the five exact adjacent pairs reproduced in Medusa 2.23.1 output.
// Unknown shapes remain for the strict declaration gate to diagnose.
const knownLines = [
  ["translation_settings", "    translation_settings: TranslationSettings"],
  ["b2b_quote_settings", "    b2b_quote_settings: B2bQuoteSettings"],
  ["purchase_rules_settings", "    purchase_rules_settings: PurchaseRulesSettings"],
  ["lists_settings", "    lists_settings: ListsSettings"],
  ["approval_settings", "    approval_settings: ApprovalSettings"],
]

function normalizeQueryDeclarations(text, medusaVersion) {
  if (medusaVersion !== "2.23.1")
    throw new Error("Review generated-type compatibility for Medusa " + medusaVersion)
  const lines = text.split("\n")
  const properties = []
  for (const [property, line] of knownLines) {
    const indices = lines.flatMap((value, index) => value === line ? [index] : [])
    if (indices.length > 2)
      throw new Error(`Unexpected multiple ${property} declarations; generated file was preserved`)
    if (indices.length === 2 && indices[1] === indices[0] + 1) {
      lines.splice(indices[0], 1)
      properties.push(property)
    }
  }
  return { text: lines.join("\n"), properties }
}

module.exports = { normalizeQueryDeclarations }
