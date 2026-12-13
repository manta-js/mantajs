import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import Medusa from "@medusajs/js-sdk"
import { Badge, Button, Container, Heading, Table, Text, toast } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState } from "react"
import { adminOrderDocumentsBase } from "../../lib/admin-order-documents"

declare const __BACKEND_URL__: string | undefined
declare const __AUTH_TYPE__: "session" | "jwt" | undefined
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined
// Same native Admin transport settings as Documents' own Admin client, including JWT.
const sdk = new Medusa({
  baseUrl: (typeof __BACKEND_URL__ === "undefined" ? undefined : __BACKEND_URL__) ?? "/",
  auth: {
    type: (typeof __AUTH_TYPE__ === "undefined" ? undefined : __AUTH_TYPE__) ?? "session",
    jwtTokenStorageKey: (typeof __JWT_TOKEN_STORAGE_KEY__ === "undefined" ? undefined : __JWT_TOKEN_STORAGE_KEY__) || undefined,
  },
})
type Document = { id: string; filename: string; status: string; created_at?: string; error_code?: string | null; metadata: { fulfillment_id?: string } }
type Fulfillment = { id: string; created_at: string; canceled_at: string | null }
type Result = { documents: Document[]; count: number; fulfillments: Fulfillment[] }
const pending = (status: string) => ["queued", "running", "uploading"].includes(status)

function OrderDocuments({ order }: { order: AdminOrder }) {
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<Result | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const alive = useRef(true)
  const revision = useRef(0)
  const limit = 10
  const base = adminOrderDocumentsBase(order)
  useEffect(() => { alive.current = true; return () => { alive.current = false; revision.current++ } }, [])
  const reload = useCallback(async () => {
    const request = ++revision.current
    try {
      const result = await sdk.client.fetch<Result>(`${base}/documents?limit=${limit}&offset=${offset}`)
      if (alive.current && request === revision.current) { setData(result); setError(""); setUnavailable(false) }
    } catch (reason) {
      if (alive.current && request === revision.current) {
        if ((reason as { status?: number })?.status === 404) { setUnavailable(true); setData(null); setError("") }
        else setError(reason instanceof Error ? reason.message : "Unable to load documents")
      }
    } finally { if (alive.current && request === revision.current) setLoading(false) }
  }, [base, offset])
  useEffect(() => { setLoading(true); void reload(); return () => { revision.current++ } }, [reload])
  useEffect(() => {
    // Poll while on this Order to track both external fulfillment changes and jobs.
    if (unavailable) return
    const timer = setInterval(() => { void reload() }, data?.documents.some(item => pending(item.status)) ? 2000 : 10000)
    return () => clearInterval(timer)
  }, [reload, data, unavailable])
  async function generate(fulfillment: Fulfillment) {
    setBusy(fulfillment.id)
    try {
      const result = await sdk.client.fetch<{ document: Document; source_cancelled: boolean }>(`${base}/fulfillments/${encodeURIComponent(fulfillment.id)}/packing-slip`, { method: "POST", body: {} })
      if (!alive.current) return
      toast.success(result.source_cancelled ? "Existing packing slip found; fulfillment is cancelled" : pending(result.document.status) ? "Packing slip generation requested" : "Existing packing slip found")
      if (offset) setOffset(0)
      else await reload()
    } catch (reason) { if (alive.current) toast.error(reason instanceof Error ? reason.message : "Unable to generate packing slip") }
    finally { if (alive.current) setBusy(null) }
  }
  async function download(item: Document) {
    setBusy(item.id)
    try {
      const response = await sdk.client.fetch<Response>(`${base}/documents/${encodeURIComponent(item.id)}/download`, { headers: { accept: "application/octet-stream" } })
      const blob = await response.blob()
      if (!alive.current) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url; link.download = item.filename; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) { if (alive.current) toast.error(reason instanceof Error ? reason.message : "Unable to download packing slip") }
    finally { if (alive.current) setBusy(null) }
  }
  if (unavailable) return null
  return <Container className="p-0">
    <div className="flex items-center justify-between gap-4 px-6 py-4">
      <div><Heading level="h2">Order documents</Heading><Text size="small" className="text-ui-fg-subtle">Packing slips use the items in each actual fulfillment. Reprints keep the original snapshot.</Text></div>
      <Button size="small" variant="secondary" onClick={() => void reload()}>Refresh</Button>
    </div>
    {loading && !data ? <Text className="px-6 pb-4" role="status">Loading documents…</Text> : error ? <Text className="px-6 pb-4" role="alert">{error}</Text> : <>
      <div className="flex flex-col gap-3 border-t px-6 py-4">
        {!data?.fulfillments.length && <Text size="small">Create a fulfillment to generate a packing slip.</Text>}
        {data?.fulfillments.map(fulfillment => {
          const cancelled = !!fulfillment.canceled_at
          return <div key={fulfillment.id} className="flex flex-wrap items-center justify-between gap-2">
            <div><Text size="small">{fulfillment.id}</Text><Text size="xsmall" className="text-ui-fg-subtle">{new Date(fulfillment.created_at).toLocaleString()}{cancelled ? " · Cancelled source" : ""}</Text></div>
            <Button size="small" variant="secondary" disabled={!!busy || cancelled} isLoading={busy === fulfillment.id} onClick={() => void generate(fulfillment)}>Generate / reprint packing slip</Button>
          </div>
        })}
      </div>
      <div className="overflow-x-auto border-t">
        <Table><Table.Header><Table.Row><Table.HeaderCell>Document</Table.HeaderCell><Table.HeaderCell>Fulfillment</Table.HeaderCell><Table.HeaderCell>Status</Table.HeaderCell><Table.HeaderCell>Action</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>{data?.documents.map(item => {
            const cancelled = data.fulfillments.some(fulfillment => fulfillment.id === item.metadata.fulfillment_id && !!fulfillment.canceled_at)
            return <Table.Row key={item.id}><Table.Cell><Text size="small">{item.filename}</Text>{cancelled && <Text size="xsmall">Source fulfillment cancelled; original snapshot retained.</Text>}</Table.Cell><Table.Cell>{item.metadata.fulfillment_id || "—"}</Table.Cell><Table.Cell><Badge color={item.status === "ready" ? "green" : item.status === "failed" ? "red" : "grey"}>{item.status}</Badge>{item.error_code && <Text size="xsmall">{item.error_code}</Text>}</Table.Cell><Table.Cell><Button size="small" variant="secondary" disabled={item.status !== "ready" || !!busy} isLoading={busy === item.id} onClick={() => void download(item)}>Download</Button></Table.Cell></Table.Row>
          })}</Table.Body>
        </Table>
        {!data?.documents.length && <Text size="small" className="px-6 py-4">No documents generated for this order.</Text>}
      </div>
      <div className="flex items-center justify-between border-t px-6 py-3"><Text size="small">{data?.count ?? 0} documents</Text><div className="flex gap-2"><Button size="small" variant="secondary" disabled={!offset || loading} onClick={() => setOffset(value => Math.max(0, value - limit))}>Previous</Button><Button size="small" variant="secondary" disabled={offset + limit >= (data?.count ?? 0) || loading} onClick={() => setOffset(value => value + limit)}>Next</Button></div></div>
    </>}
  </Container>
}
const Widget = ({ data }: DetailWidgetProps<AdminOrder>) => <OrderDocuments key={data.id} order={data} />
export default Widget
export const config = defineWidgetConfig({ zone: "order.details.after" })
