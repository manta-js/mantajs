import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import Medusa from "@medusajs/js-sdk"
import { toast } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState } from "react"
import { OrderDocumentsSummary, type OrderDocument } from "../components/order-documents-summary"
import { adminOrderDocumentsBase } from "../../lib/admin-order-documents"

declare const __BACKEND_URL__: string | undefined
declare const __AUTH_TYPE__: "session" | "jwt" | undefined
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined
const sdk = new Medusa({
  baseUrl: (typeof __BACKEND_URL__ === "undefined" ? undefined : __BACKEND_URL__) ?? "/",
  auth: {
    type: (typeof __AUTH_TYPE__ === "undefined" ? undefined : __AUTH_TYPE__) ?? "session",
    jwtTokenStorageKey: (typeof __JWT_TOKEN_STORAGE_KEY__ === "undefined" ? undefined : __JWT_TOKEN_STORAGE_KEY__) || undefined,
  },
})
type Result = { documents: OrderDocument[]; count: number }

const OrderDocuments = ({ order }: { order: AdminOrder }) => {
  const [documents, setDocuments] = useState<OrderDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const alive = useRef(true)
  const revision = useRef(0)
  const base = adminOrderDocumentsBase(order)
  useEffect(() => { alive.current = true; return () => { alive.current = false; revision.current++ } }, [])
  const reload = useCallback(async () => {
    const request = ++revision.current
    try {
      const all: OrderDocument[] = []
      let offset = 0
      let count = 0
      do {
        const page = await sdk.client.fetch<Result>(`${base}/documents?limit=100&offset=${offset}`)
        if (!alive.current || request !== revision.current) return
        if (!page.documents.length && offset < page.count) throw new Error("Document list changed")
        all.push(...page.documents)
        offset += page.documents.length
        count = page.count
      } while (offset < count)
      setDocuments([...new Map(all.map(document => [document.id, document])).values()])
      setError(""); setUnavailable(false)
    } catch (reason) {
      if (alive.current && request === revision.current) {
        if ((reason as { status?: number })?.status === 404) { setUnavailable(true); setDocuments([]); setError("") }
        else setError("Unable to load documents")
      }
    } finally { if (alive.current && request === revision.current) setLoading(false) }
  }, [base])
  useEffect(() => { setLoading(true); void reload(); return () => { revision.current++ } }, [reload])
  const generating = documents.some(document => ["queued", "running", "uploading"].includes(document.status))
  useEffect(() => {
    if (unavailable) return
    const timer = setInterval(() => { void reload() }, generating ? 2000 : 10000)
    return () => clearInterval(timer)
  }, [reload, generating, unavailable])
  async function download(document: OrderDocument) {
    setBusy(document.id)
    try {
      const response = await sdk.client.fetch<Response>(`${base}/documents/${encodeURIComponent(document.id)}/download`, { headers: { accept: "application/octet-stream" } })
      const blob = await response.blob()
      if (!alive.current) return
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement("a")
      link.href = url; link.download = document.filename; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { if (alive.current) toast.error("Unable to download document") }
    finally { if (alive.current) setBusy(null) }
  }
  if (unavailable) return null
  return <OrderDocumentsSummary documents={documents} loading={loading} error={error} busy={busy} onDownload={document => void download(document)} />
}

const Widget = ({ data }: DetailWidgetProps<AdminOrder>) => <OrderDocuments key={data.id} order={data} />
export default Widget
export const config = defineWidgetConfig({ zone: "order.details.side", id: "manta:order-documents-compact" })
