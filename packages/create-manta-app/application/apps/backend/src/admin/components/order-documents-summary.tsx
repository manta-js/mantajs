import { ArrowDownTray, DocumentText } from "@medusajs/icons"
import { Badge, Container, Heading, IconButton, Text } from "@medusajs/ui"

export type OrderDocument = {
  id: string
  filename: string
  format?: string
  status: string
  created_at?: string
  metadata?: { fulfillment_id?: string }
}

export type OrderDocumentsSummaryProps = {
  documents: OrderDocument[]
  loading?: boolean
  error?: string
  busy?: string | null
  onDownload: (document: OrderDocument) => void
}

function description(document: OrderDocument) {
  const format = (document.format || document.filename.split(".").pop() || "").toUpperCase()
  const date = document.created_at ? new Date(document.created_at) : null
  const created = date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : ""
  return [format, created].filter(Boolean).join(" · ")
}

export const OrderDocumentsSummary = ({ documents, loading, error, busy, onDownload }: OrderDocumentsSummaryProps) => (
  <Container className="p-0">
    <div className="flex items-center justify-between gap-3 px-6 py-4">
      <Heading level="h2">Documents</Heading>
      {!!documents.length && <Text size="small" className="text-ui-fg-muted">{documents.length}</Text>}
    </div>
    {error ? <Text size="small" className="border-t px-6 py-4 text-ui-fg-error" role="alert">Couldn't load documents.</Text>
      : loading && !documents.length ? <Text size="small" className="border-t px-6 py-4 text-ui-fg-subtle" role="status">Loading documents…</Text>
      : !documents.length ? <Text size="small" className="border-t px-6 py-4 text-ui-fg-subtle">No documents</Text>
      : <ul className="divide-y border-t">
        {documents.map(document => {
          const ready = document.status === "ready"
          const pending = ["queued", "running", "uploading"].includes(document.status)
          const failed = document.status === "failed"
          const cancelled = ["cancelled", "canceled"].includes(document.status)
          const name = document.metadata?.fulfillment_id && document.filename.startsWith("packing-slip-") ? "Packing slip" : document.filename
          return <li key={document.id} className="flex items-start gap-3 px-6 py-3">
            <DocumentText className="mt-0.5 shrink-0 text-ui-fg-subtle" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <Text size="small" weight="plus" className="truncate" title={document.filename}>{name}</Text>
              <Text size="xsmall" className="text-ui-fg-subtle">{description(document)}</Text>
              {!ready && <Badge size="2xsmall" color={failed ? "red" : "grey"}>
                {pending ? "Generating…" : failed ? "Failed" : cancelled ? "Cancelled" : "Unavailable"}
              </Badge>}
            </div>
            {ready && <IconButton size="small" variant="transparent" title={`Download ${document.filename}`}
              aria-label={`Download ${document.filename}`} disabled={!!busy} isLoading={busy === document.id}
              onClick={() => onDownload(document)}><ArrowDownTray /></IconButton>}
          </li>
        })}
      </ul>}
  </Container>
)
