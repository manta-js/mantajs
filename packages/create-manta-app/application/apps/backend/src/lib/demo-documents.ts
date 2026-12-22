import { storeCompanyId } from "@mantajs/core/extensions"
import { createHash } from "node:crypto"
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IFileModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { authorizeCompanyCatalog, requireCompanyCatalogContext, listCompanyProducts } from "@mantajs/core/lib/company-catalog"
import { requireCompany, readCompanyOrder } from "@mantajs/core/steps/company-resources"
import { assertGlobalAdminContext } from "@mantajs/core/lib/authorize-admin"
import { documentRequester, submitDocumentJob, type DocumentJob } from "@mantajs/documents"
import { demoLineSheetPdf, demoLineSheetXlsx, type LineSheetSnapshot } from "../documents/demo-line-sheet"
import { packingSlipSnapshot, packingSlipTemplate, type PackingOrder, type PackingFulfillment } from "../documents/demo-packing-slip"

type Request = AuthenticatedMedusaRequest
function invalid(message: string): never { throw new MedusaError(MedusaError.Types.INVALID_DATA, message) }
function missing(): never { throw new MedusaError(MedusaError.Types.NOT_FOUND, "Document or source not found") }
export function assertDemoDocumentsAvailable(req: Pick<Request, "scope">) {
  if (!req.scope.hasRegistration("manta_documents"))
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Documents is not enabled")
}
const service = (req: Request): any => {
  assertDemoDocumentsAvailable(req)
  return req.scope.resolve("manta_documents")
}
const companyScope = (id: string) => `demo:company:${id}`
const orderScope = (id: string) => `demo:order:${id}`
const identity = (parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex")

// Deliberate application projection: no provider input, File ID, storage URL or scope.
function documentView(job: DocumentJob) {
  return {
    id: job.id, filename: job.filename, format: job.format, status: job.status,
    created_at: job.created_at, requested_at: job.requested_at, progress: job.progress ?? null,
    error_code: job.error_code ?? null, metadata: Object.fromEntries(
      ["company_id", "order_id", "fulfillment_id"]
        .filter(key => typeof job.metadata?.[key] === "string")
        .map(key => [key, job.metadata![key]]),
    ),
  }
}
function pagination(req: Request) {
  const number = (value: unknown, fallback: number, min: number, max: number) => {
    if (value === undefined) return fallback
    if (typeof value !== "string" || !/^\d+$/.test(value)) invalid("Invalid document pagination")
    const parsed = Number(value)
    if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) invalid("Invalid document pagination")
    return parsed
  }
  return { limit: number(req.query.limit, 20, 1, 100), offset: number(req.query.offset, 0, 0, Number.MAX_SAFE_INTEGER) }
}
function merchant(req: Request) {
  assertDemoDocumentsAvailable(req)
  assertGlobalAdminContext(req)
}
async function company(req: Request, res: MedusaResponse) {
  assertDemoDocumentsAvailable(req)
  if (!req.auth_context?.actor_id || req.auth_context.actor_type !== "customer")
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required")
  // Re-run the actual Core boundary on every read, download and generation.
  // owner_scope is an idempotency namespace, never the authorization decision.
  await authorizeCompanyCatalog(req, res, () => undefined)
  return requireCompanyCatalogContext(req)
}
async function existing(req: Request, owner_scope: string, idempotency_key: string): Promise<DocumentJob | undefined> {
  const rows = await service(req).listDocumentJobs({ owner_scope, idempotency_key }, { take: 1 })
  return rows[0]
}
function assertCompanyDocument(job: DocumentJob, id: string) {
  if (job.owner_scope !== companyScope(id) || job.source_ref !== `company:${id}` || job.metadata?.company_id !== id || job.metadata?.kind !== "company-line-sheet" || job.access !== "private") missing()
}
function assertOrderDocument(job: DocumentJob, id: string) {
  if (job.owner_scope !== orderScope(id) || job.source_ref !== `order:${id}` || job.metadata?.order_id !== id || job.access !== "private") missing()
}
async function companyDocument(req: Request, res: MedusaResponse) {
  await company(req, res)
  const job = await service(req).retrieveDocumentJob(req.params.document_id) as DocumentJob
  const id = storeCompanyId(req)
  assertCompanyDocument(job, id)
  return job
}

export async function listCompanyDocuments(req: Request, res: MedusaResponse) {
  await company(req, res)
  const { limit, offset } = pagination(req)
  const id = storeCompanyId(req)
  const [rows, count] = await service(req).listAndCountDocumentJobs(
    { owner_scope: companyScope(id), source_ref: `company:${id}`, access: "private", metadata: { $contains: { kind: "company-line-sheet" } } },
    { take: limit, skip: offset, order: { created_at: "DESC", id: "DESC" } },
  )
  res.setHeader("Cache-Control", "private, no-store")
  rows.forEach((job: DocumentJob) => assertCompanyDocument(job, id))
  res.json({ documents: rows.map(documentView), count, limit, offset })
}
export async function retrieveCompanyDocument(req: Request, res: MedusaResponse) {
  const job = await companyDocument(req, res)
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ document: documentView(job) })
}
export async function downloadCompanyDocument(req: Request, res: MedusaResponse) {
  await streamDocument(req, res, await companyDocument(req, res))
}

export async function createLineSheet(req: Request, res: MedusaResponse) {
  const context = await company(req, res)
  const body = req.body as Record<string, unknown> | undefined
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !["format", "idempotency_key"].includes(key))) invalid("Expected format and idempotency_key")
  if (body.format !== "pdf" && body.format !== "xlsx") invalid("Choose PDF or XLSX")
  if (typeof body.idempotency_key !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.idempotency_key)) invalid("A stable idempotency_key is required")
  const companyId = storeCompanyId(req)
  const regionId = req.query.region_id as string
  const template = body.format === "pdf" ? demoLineSheetPdf : demoLineSheetXlsx
  const key = identity([template.id, template.version, companyId, regionId, context.salesChannelId, body.idempotency_key])
  const owner = companyScope(companyId)
  const previous = await existing(req, owner, key)
  if (previous) { assertCompanyDocument(previous, companyId); res.status(202).json({ document: documentView(previous) }); return }

  const snapshot: LineSheetSnapshot = { company_id: companyId, region_id: regionId, sales_channel_id: context.salesChannelId, currency: context.currencyCode, lines: [] }
  // Native middleware has already normalized the fields and full pricing context.
  // Read every page; fail explicitly at the renderer's documented 10k-row bound.
  const originalConfig = req.queryConfig
  const seenProducts = new Set<string>()
  let offset = 0
  let count = 0
  try {
    do {
      req.queryConfig = { ...originalConfig, pagination: { ...originalConfig?.pagination, skip: offset, take: originalConfig?.pagination?.take ?? 100 } }
      let page: any
      await listCompanyProducts(req as any, { json(value: unknown) { page = value } } as MedusaResponse)
      if (!page || !Array.isArray(page.products) || !Number.isSafeInteger(page.count) || page.count < 0) invalid("Invalid native company catalogue response")
      count = page.count
      if (!page.products.length && offset < count) invalid("Company catalogue changed during generation; retry with a new request")
      for (const product of page.products) {
        if (typeof product.id !== "string" || seenProducts.has(product.id)) invalid("Company catalogue changed during generation; retry with a new request")
        seenProducts.add(product.id)
        for (const variant of product.variants ?? []) {
          const price = variant.calculated_price
          if (!price || typeof price.calculated_amount !== "number" || !Number.isFinite(price.calculated_amount) || price.currency_code !== context.currencyCode) invalid("A native Company price is required for every exported variant")
          snapshot.lines.push({ sku: variant.sku || variant.id, product: product.title, variant: variant.title || "", price: price.calculated_amount, currency: price.currency_code })
          if (snapshot.lines.length > 10_000) invalid("Company catalogue exceeds the 10000 variant document limit; no partial document was generated")
        }
      }
      offset += page.products.length
    } while (offset < count)
  } finally { req.queryConfig = originalConfig }
  if (!snapshot.lines.length) invalid("Company catalogue has no priced variants")
  let job: DocumentJob
  try {
    job = await submitDocumentJob(req.scope, {
      template, data: body.format === "xlsx" ? { lines: snapshot.lines } : snapshot, owner_scope: owner, idempotency_key: key,
      access: "private", source_ref: `company:${companyId}`, source_revision: template.version,
      filename: `company-line-sheet-${key.slice(0, 16)}.${body.format}`,
      metadata: { kind: "company-line-sheet", company_id: companyId, region_id: regionId, sales_channel_id: context.salesChannelId, currency_code: context.currencyCode, requested_by_customer_id: req.auth_context.actor_id },
      // documentRequester is deliberately Admin-only. This authenticated Buyer
      // invokes the application's export workflow; keep the Customer identity
      // in trusted private audit metadata, never label it as a merchant User.
      requested_by: { type: "workflow", name: "Company line sheet" },
    })
  } catch (error) {
    // Native admission is serialized in PostgreSQL. A simultaneous request may
    // win with its own immutable snapshot; its canonical job is the replay.
    if (!(error instanceof MedusaError) || error.type !== MedusaError.Types.CONFLICT) throw error
    const canonical = await existing(req, owner, key)
    if (!canonical) throw error
    assertCompanyDocument(canonical, companyId)
    job = canonical
  }
  res.status(202).json({ document: documentView(job) })
}

type Order = PackingOrder & { fulfillments: PackingFulfillment[] }
async function order(req: Request): Promise<Order> {
  merchant(req)
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order", fields: ["id", "display_id", "shipping_address.*", "items.id", "items.title", "items.variant_title", "items.variant_sku", "items.quantity", "fulfillments.id", "fulfillments.created_at", "fulfillments.canceled_at", "fulfillments.items.*"],
    filters: { id: req.params.order_id },
  })
  const found = data?.[0] as unknown as Order
  if (!found || found.id !== req.params.order_id) missing()
  return found
}
function fulfillmentView(item: PackingFulfillment) {
  return { id: item.id, created_at: item.created_at, canceled_at: item.canceled_at ?? null }
}
export async function listOrderDocuments(req: Request, res: MedusaResponse) {
  const source = await order(req)
  const { limit, offset } = pagination(req)
  const [rows, count] = await service(req).listAndCountDocumentJobs(
    { owner_scope: orderScope(source.id), source_ref: `order:${source.id}`, access: "private" },
    { take: limit, skip: offset, order: { created_at: "DESC", id: "DESC" } },
  )
  res.setHeader("Cache-Control", "private, no-store")
  rows.forEach((job: DocumentJob) => assertOrderDocument(job, source.id))
  res.json({ documents: rows.map(documentView), count, limit, offset, fulfillments: (source.fulfillments ?? []).map(fulfillmentView) })
}
export async function createPackingSlip(req: Request, res: MedusaResponse) {
  const source = await order(req)
  if (req.body && (typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length)) invalid("Packing slip accepts no client-controlled document fields")
  const fulfillment = source.fulfillments?.find(item => item.id === req.params.fulfillment_id)
  if (!fulfillment) missing()
  const key = identity([source.id, fulfillment.id, packingSlipTemplate.id, packingSlipTemplate.version])
  const owner = orderScope(source.id)
  let job = await existing(req, owner, key)
  if (!job) {
    if (fulfillment.canceled_at) invalid("Cannot generate a packing slip for a cancelled fulfillment")
    // This immutable JSON becomes DocumentJob.input at atomic native admission.
    const snapshot = packingSlipSnapshot(source, fulfillment, { example: false })
    try {
      job = await submitDocumentJob(req.scope, {
        template: packingSlipTemplate, data: snapshot, owner_scope: owner, idempotency_key: key,
        filename: `packing-slip-${key.slice(0, 16)}.pdf`, access: "private",
        source_ref: `order:${source.id}`, source_revision: packingSlipTemplate.version,
        metadata: { kind: "packing-slip", order_id: source.id, fulfillment_id: fulfillment.id },
        requested_by: await documentRequester(req),
      })
    } catch (error) {
      if (!(error instanceof MedusaError) || error.type !== MedusaError.Types.CONFLICT) throw error
      job = await existing(req, owner, key)
      if (!job) throw error
    }
  }
  res.setHeader("Cache-Control", "private, no-store")
  assertOrderDocument(job, source.id)
  res.status(202).json({ document: documentView(job), source_cancelled: !!fulfillment.canceled_at })
}
export async function downloadOrderDocument(req: Request, res: MedusaResponse) {
  const source = await order(req)
  const job = await service(req).retrieveDocumentJob(req.params.document_id) as DocumentJob
  assertOrderDocument(job, source.id)
  await streamDocument(req, res, job)
}
async function streamDocument(req: Request, res: MedusaResponse, job: DocumentJob) {
  if (job.status !== "ready" || !job.file_id) throw new MedusaError(MedusaError.Types.CONFLICT, "Document is not ready")
  const stream = await req.scope.resolve<IFileModuleService>(Modules.FILE).getDownloadStream(job.file_id)
  const name = job.filename.replace(/[\x00-\x1f\x7f]/g, "_")
  const fallback = name.replace(/[^a-zA-Z0-9_.-]/g, "_")
  res.setHeader("Content-Type", job.mime_type || "application/octet-stream")
  res.setHeader("Content-Disposition", `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`)
  res.setHeader("Cache-Control", "private, no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  const close = () => stream.destroy()
  res.once("close", close)
  stream.once("close", () => res.off("close", close))
  stream.once("error", () => res.destroy())
  stream.pipe(res)
}

type BuyerOrderSource = {
  id: string
  fulfillments?: { id: string; canceled_at?: Date | string | null }[]
}
async function buyerOrder(req: Request): Promise<BuyerOrderSource> {
  assertDemoDocumentsAvailable(req)
  const actor = req.auth_context?.actor_id
  if (typeof actor !== "string" || !actor || req.auth_context.actor_type !== "customer")
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required")
  // Match Core's actual Store Order boundary. Neither storage namespace nor
  // historical catalogue settings grant access to the persisted Company order.
  await requireCompany(req.scope, storeCompanyId(req), actor)
  const source = await readCompanyOrder(
    req.scope, storeCompanyId(req), req.params.order_id, actor,
    ["id", "fulfillments.id", "fulfillments.canceled_at"],
  )
  if (!source || source.id !== req.params.order_id) missing()
  return source
}

/** Deliberate application sharing policy, applied by native storage before
 * count/pagination. Future document types need their own explicit admission. */
function sharedPackingSlipFilter(orderId: string) {
  return {
    owner_scope: orderScope(orderId), source_ref: `order:${orderId}`, access: "private",
    provider_id: "documents-templates", format: "pdf",
    metadata: { $contains: { kind: "packing-slip", order_id: orderId } },
    input: { $contains: {
      templateRef: packingSlipTemplate.id, templateVersion: packingSlipTemplate.version,
      data: { order_id: orderId },
    } },
  }
}
function sharedPackingSlipView(job: DocumentJob, source: BuyerOrderSource) {
  assertOrderDocument(job, source.id)
  if (job.metadata?.kind !== "packing-slip" || job.provider_id !== "documents-templates" || job.format !== "pdf" ||
      job.input.templateRef !== packingSlipTemplate.id || job.input.templateVersion !== packingSlipTemplate.version) missing()
  const snapshot = job.input.data
  const fulfillmentId = job.metadata.fulfillment_id
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) ||
      typeof fulfillmentId !== "string" || !fulfillmentId ||
      snapshot.order_id !== source.id || snapshot.fulfillment_id !== fulfillmentId) missing()
  // The immutable admitted snapshot survives source cancellation/removal. This
  // status describes the current source, not a shipping or accounting claim.
  const fulfillment = source.fulfillments?.find(item => item.id === fulfillmentId)
  const source_status = !fulfillment ? "unavailable" : fulfillment.canceled_at ? "cancelled" : "active"
  return { ...documentView(job), source_status }
}
export async function listBuyerOrderDocuments(req: Request, res: MedusaResponse) {
  const source = await buyerOrder(req)
  const { limit, offset } = pagination(req)
  const [rows, count] = await service(req).listAndCountDocumentJobs(
    sharedPackingSlipFilter(source.id),
    { take: limit, skip: offset, order: { created_at: "DESC", id: "DESC" } },
  )
  const documents = rows.map((job: DocumentJob) => sharedPackingSlipView(job, source))
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ documents, count, limit, offset })
}
export async function retrieveBuyerOrderDocument(req: Request, res: MedusaResponse) {
  const source = await buyerOrder(req)
  const job = await service(req).retrieveDocumentJob(req.params.document_id) as DocumentJob
  const document = sharedPackingSlipView(job, source)
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ document })
}
export async function downloadBuyerOrderDocument(req: Request, res: MedusaResponse) {
  const source = await buyerOrder(req)
  const job = await service(req).retrieveDocumentJob(req.params.document_id) as DocumentJob
  sharedPackingSlipView(job, source)
  await streamDocument(req, res, job)
}
