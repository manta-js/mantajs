import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import { EventEmitter } from "node:events"
import ts from "typescript"
const require = createRequire(import.meta.url)
const root = new URL("../src/", import.meta.url)
class MedusaError extends Error {
  static Types = { UNAUTHORIZED: "unauthorized", FORBIDDEN: "forbidden", NOT_FOUND: "not_found", CONFLICT: "conflict", INVALID_DATA: "invalid_data" }
  constructor(type, message) { super(message); this.type = type }
}
function contains(value, subset) {
  return subset && typeof subset === "object" && !Array.isArray(subset)
    ? !!value && Object.entries(subset).every(([key, expected]) => contains(value[key], expected))
    : value === subset
}
function matches(row, filters) {
  return Object.entries(filters).every(([key, value]) => {
    if (key === "$and") return value.every(filter => matches(row, filter))
    if (key === "$or") return value.some(filter => matches(row, filter))
    if (value && typeof value === "object" && "$contains" in value) return contains(row[key], value.$contains)
    return row[key] === value
  })
}
async function requireCompany(scope, companyId, actor) {
  scope.membershipChecks++
  if (!actor || actor !== "alice" || !scope.active || companyId !== "company_a")
    throw new MedusaError("forbidden", "Current Buyer membership required")
  return { id: companyId, status: "active" }
}
async function readCompanyOrder(scope, companyId, orderId, actor, fields) {
  scope.orderChecks++
  await requireCompany(scope, companyId, actor)
  const source = scope.orders.find(item => item.id === orderId && item.company_id === companyId)
  if (!source) throw new MedusaError("not_found", "Order not found in this company")
  return { id: source.id, fulfillments: source.fulfillments, b2b_context: { company_id: companyId } }
}
const mocks = {
  "@medusajs/framework/utils": { MedusaError, Modules: { FILE: "file" }, ContainerRegistrationKeys: { QUERY: "query" } },
  "@mantajs/core/steps/company-resources": { requireCompany, readCompanyOrder },
  "@mantajs/core/lib/context": { requireCompany },
  "@mantajs/core/lib/authorize-admin": { assertGlobalAdminContext() {} },
  "@mantajs/core/lib/company-catalog": { authorizeCompanyCatalog() { throw new Error("Historical Order access must not depend on current catalogue region/channel") } },
  "@mantajs/documents": { defineDocumentTemplate: declaration => ({ ...declaration, version: declaration.version ?? "1" }), submitDocumentJob() { throw new Error("Buyer must not generate documents") } },
}
function load(relative, cache = new Map()) {
  const url = new URL(relative, root)
  if (cache.has(url.pathname)) return cache.get(url.pathname).exports
  const module = { exports: {} }; cache.set(url.pathname, module)
  const code = ts.transpileModule(fs.readFileSync(url, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function("require", "exports", "module", code)(id => mocks[id] ?? (id.startsWith(".") ? load(new URL(id.endsWith(".ts") ? id : id + ".ts", url).pathname.slice(root.pathname.length), cache) : require(id)), module.exports, module)
  return module.exports
}
const api = load("lib/demo-documents.ts")
function packingJob(id = "slip", overrides = {}) {
  return {
    id, owner_scope: "demo:order:order_a", source_ref: "order:order_a", access: "private",
    provider_id: "documents-templates", format: "pdf", status: "ready", filename: `${id}.pdf`, file_id: `private-${id}.pdf`, mime_type: "application/pdf",
    metadata: { kind: "packing-slip", order_id: "order_a", fulfillment_id: "ful_a", internal_note: "NEVER-SHARE" },
    input: { templateRef: "demo-packing-slip", templateVersion: "1", data: { order_id: "order_a", fulfillment_id: "ful_a", recipient: "PRIVATE-SNAPSHOT" } },
    ...overrides,
  }
}
function fixture() {
  const scope = {
    active: true, enabled: true, membershipChecks: 0, orderChecks: 0, reads: 0, lists: 0, jobs: [],
    orders: [
      { id: "order_a", company_id: "company_a", fulfillments: [{ id: "ful_a", canceled_at: null }] },
      { id: "order_b", company_id: "company_b", fulfillments: [{ id: "ful_b", canceled_at: null }] },
      { id: "personal", company_id: null, customer_id: "alice", fulfillments: [] },
    ],
    hasRegistration(key) { return key === "manta_documents" && this.enabled },
    resolve(key) {
      if (key === "manta_documents") {
        if (!this.enabled) throw new Error("Missing service must not be resolved")
        return {
          listAndCountDocumentJobs: async (filters, config) => {
            this.lists++
            const shared = this.jobs.filter(row => matches(row, filters))
            return [shared.slice(config.skip, config.skip + config.take), shared.length]
          },
          retrieveDocumentJob: async id => { this.reads++; const found = this.jobs.find(row => row.id === id); if (!found) throw new MedusaError("not_found", "Document not found"); return found },
        }
      }
      if (key === "file") return { getDownloadStream: async id => { this.downloaded = id; const stream = new EventEmitter(); stream.pipe = res => { res.piped = true }; stream.destroy = () => {}; return stream } }
      throw new Error(`Unexpected container access ${key}`)
    },
  }
  const req = { scope, params: { company_id: "company_a", order_id: "order_a", document_id: "slip" }, query: {}, auth_context: { actor_id: "alice", actor_type: "customer" } }
  const res = new EventEmitter(); res.headers = {}; res.setHeader = (key, value) => res.headers[key] = value; res.json = body => { res.body = body; return res }; res.destroy = () => {}
  return { scope, req, res }
}
const handlers = ["listBuyerOrderDocuments", "retrieveBuyerOrderDocument", "downloadBuyerOrderDocument"]
test("Buyer sees only deliberately shared packing slips, filtered before count and pagination", async () => {
  const { scope, req, res } = fixture()
  scope.jobs.push(
    packingJob("internal", { metadata: { kind: "internal-profit", order_id: "order_a", fulfillment_id: "ful_a" } }),
    packingJob("first"), packingJob("second"),
    packingJob("other-template", { input: { templateRef: "merchant-internal", templateVersion: "1", data: { order_id: "order_a", fulfillment_id: "ful_a" } } }),
    packingJob("public", { access: "public" }),
  )
  req.query = { limit: "1", offset: "1" }
  await api.listBuyerOrderDocuments(req, res)
  assert.equal(res.body.count, 2)
  assert.equal(res.body.limit, 1); assert.equal(res.body.offset, 1)
  assert.deepEqual(res.body.documents.map(item => item.id), ["second"])
  assert.equal(res.body.documents[0].source_status, "active")
  assert.doesNotMatch(JSON.stringify(res.body), /NEVER-SHARE|PRIVATE-SNAPSHOT|file_id|owner_scope|templateRef/)
  assert.ok(scope.membershipChecks > 0 && scope.orderChecks > 0)
})
test("Buyer detail has safe metadata and historical access needs no catalogue context", async () => {
  const { scope, req, res } = fixture(); scope.jobs.push(packingJob())
  await api.retrieveBuyerOrderDocument(req, res)
  assert.equal(res.body.document.id, "slip")
  assert.deepEqual(res.body.document.metadata, { order_id: "order_a", fulfillment_id: "ful_a" })
  assert.equal(res.headers["Cache-Control"], "private, no-store")
})
test("Buyer download streams the existing private artifact without generation or a URL", async () => {
  const { scope, req, res } = fixture(); scope.jobs.push(packingJob())
  await api.downloadBuyerOrderDocument(req, res)
  assert.equal(scope.downloaded, "private-slip.pdf"); assert.equal(res.piped, true); assert.equal(res.body, undefined)
  assert.equal(res.headers["Cache-Control"], "private, no-store")
  assert.equal(res.headers["Content-Type"], "application/pdf")
})
test("every Buyer Order endpoint rechecks revoked membership before document or File access", async () => {
  for (const name of handlers) {
    const { scope, req, res } = fixture(); scope.jobs.push(packingJob()); scope.active = false
    await assert.rejects(() => api[name](req, res), error => error.type === "forbidden")
    assert.equal(scope.reads, 0); assert.equal(scope.lists, 0); assert.equal(scope.downloaded, undefined)
  }
})
test("foreign Company orders and personal orders are refused before reading jobs", async () => {
  for (const name of handlers) for (const orderId of ["order_b", "personal"]) {
    const { scope, req, res } = fixture(); scope.jobs.push(packingJob()); req.params.order_id = orderId
    await assert.rejects(() => api[name](req, res), error => error.type === "not_found")
    assert.equal(scope.reads, 0); assert.equal(scope.lists, 0); assert.equal(scope.downloaded, undefined)
  }
})
test("direct Buyer document access refuses internal, other-template and mismatched associations", async () => {
  const variants = [
    { metadata: { kind: "internal-profit", order_id: "order_a", fulfillment_id: "ful_a" } },
    { input: { templateRef: "merchant-internal", templateVersion: "1", data: { order_id: "order_a", fulfillment_id: "ful_a" } } },
    { metadata: { kind: "packing-slip", order_id: "order_b", fulfillment_id: "ful_a" } },
    { metadata: { kind: "packing-slip", order_id: "order_a", fulfillment_id: "ful_b" } },
    { input: { templateRef: "demo-packing-slip", templateVersion: "1", data: { order_id: "order_b", fulfillment_id: "ful_a" } } },
    { access: "public" }, { provider_id: "merchant-internal" },
  ]
  for (const name of handlers.slice(1)) for (const override of variants) {
    const { scope, req, res } = fixture(); scope.jobs.push(packingJob("slip", override))
    await assert.rejects(() => api[name](req, res), error => error.type === "not_found")
    assert.equal(scope.downloaded, undefined)
  }
})
test("cancelled and unavailable fulfillment sources retain the original document with explicit status", async () => {
  for (const status of ["cancelled", "unavailable"]) {
    const { scope, req, res } = fixture(); scope.jobs.push(packingJob())
    if (status === "cancelled") scope.orders[0].fulfillments[0].canceled_at = "2026-12-12T10:00:00Z"
    else scope.orders[0].fulfillments = []
    await api.retrieveBuyerOrderDocument(req, res)
    assert.equal(res.body.document.source_status, status)
    await api.downloadBuyerOrderDocument(req, res)
    assert.equal(scope.downloaded, "private-slip.pdf")
  }
})
test("all Buyer Order routes return not_found when Documents is disabled", async () => {
  for (const name of handlers) {
    const { scope, req, res } = fixture(); scope.enabled = false
    await assert.rejects(() => api[name](req, res), error => error.type === "not_found")
    assert.equal(scope.orderChecks, 0); assert.equal(scope.reads, 0); assert.equal(scope.downloaded, undefined)
  }
})
test("Buyer Order handlers reject missing or merchant authentication", async () => {
  for (const name of handlers) for (const actor of [undefined, { actor_id: "admin", actor_type: "user" }]) {
    const { req, res } = fixture(); req.auth_context = actor
    await assert.rejects(() => api[name](req, res), error => error.type === "unauthorized")
  }
})
