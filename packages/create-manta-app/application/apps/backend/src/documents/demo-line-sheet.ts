import { defineDocumentTemplate } from "@mantajs/documents"
import type { JsonValue, TDocumentDefinitions } from "@mantajs/documents/providers/pdfmake"

export type LineSheetRow = { sku: string; product: string; variant: string; price: number; currency: string }
export type LineSheetSnapshot = {
  [key: string]: JsonValue
  company_id: string; region_id: string; sales_channel_id: string; currency: string
  lines: LineSheetRow[]
}

export const demoLineSheetPdfV1 = defineDocumentTemplate({
  id: "demo-company-line-sheet-pdf", version: "1", engine: "pdfmake", format: "pdf",
  metadata: { name: "Company line sheet (PDF)", description: "Current company catalogue and native calculated prices." },
  layout(data): TDocumentDefinitions {
    const snapshot = data as LineSheetSnapshot
    return {
      pageSize: "A4", pageMargins: [35, 40, 35, 40], defaultStyle: { font: "Helvetica", fontSize: 9 },
      content: [
        { text: "COMPANY LINE SHEET", fontSize: 22, bold: true, margin: [0, 0, 0, 12] },
        { text: `Company: ${snapshot.company_id}\nCurrency: ${snapshot.currency.toUpperCase()}\nRegion: ${snapshot.region_id}\nSales channel: ${snapshot.sales_channel_id}`, margin: [0, 0, 0, 20] },
        { table: { headerRows: 1, widths: [78, "*", 100, 75], body: [
          ["SKU", "Product", "Variant", `Price (${snapshot.currency.toUpperCase()})`].map(text => ({ text, bold: true })),
          ...snapshot.lines.map(line => [line.sku, line.product, line.variant, { text: new Intl.NumberFormat("en", { style: "currency", currency: line.currency }).format(line.price), alignment: "right" as const }]),
        ] }, layout: "lightHorizontalLines" },
        { text: "Catalogue snapshot. Final cart pricing and purchase rules apply at checkout.", margin: [0, 15, 0, 0], color: "#555555" },
      ],
    }
  },
})

export const demoLineSheetXlsx = defineDocumentTemplate({
  id: "demo-company-line-sheet-xlsx", version: "1", engine: "excel", format: "xlsx",
  metadata: { name: "Company line sheet (XLSX)", description: "Company variants with native calculated prices and currency." },
  layout: { sheets: [{ name: "Company catalogue", source: "lines", columns: [
    { key: "sku", header: "SKU", width: 24 }, { key: "product", header: "Product", width: 36 },
    { key: "variant", header: "Variant", width: 30 }, { key: "price", header: "Price", width: 18, numFmt: "0.00" },
    { key: "currency", header: "Currency", width: 12 },
  ] }] },
})

// Keep revision 1 available for persisted jobs. New admissions use revision 2 so
// an old idempotency key cannot silently return a differently rendered document.
export const demoLineSheetPdf = defineDocumentTemplate({
  ...demoLineSheetPdfV1,
  version: "2",
  layout(data: Record<string, JsonValue>): TDocumentDefinitions {
    const definition = demoLineSheetPdfV1.layout(data)
    // Revision 1 creates fresh nodes on every call; only this new document is adjusted.
    const content = Array.isArray(definition.content) ? definition.content : [definition.content]
    for (const node of content) {
      if (typeof node === "object" && node !== null && "table" in node && node.table)
        node.table.dontBreakRows = true
    }
    return definition
  },
})
