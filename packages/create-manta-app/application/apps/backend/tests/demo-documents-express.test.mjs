import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import express from "express"
import ts from "typescript"

const require = createRequire(import.meta.url)
const { RestrictedFields } = require("@medusajs/framework/http")
const { storeProductRoutesMiddlewares } = require("@medusajs/medusa/api/store/products/middlewares")
const nativeProductsRoute = storeProductRoutesMiddlewares.find(route =>
  route.matcher === "/store/products" && [route.method].flat().includes("GET"))
assert.ok(nativeProductsRoute)
// This is the actual validateAndTransformQuery(StoreGetProductsParams, ...)
// exported as part of Medusa 2.23.1's public native product middleware chain.
const nativeProductValidation = nativeProductsRoute.middlewares[1]
assert.equal(typeof nativeProductValidation, "function")
const pass = (_req, _res, next) => next()
const dependencies = {
  // Authorization is outside this regression. Express' query getter, the native
  // product validator, its query schema and native query config remain real.
  "@medusajs/framework/http": { authenticate: () => pass },
  "@mantajs/core/lib/authorize-admin": { authorizeAdmin: () => pass },
  "./demo-documents": { assertDemoDocumentsAvailable(req) { assert.equal(req.scope.hasRegistration("manta_documents"), true) } },
  "@mantajs/core/lib/company-catalog": { companyCatalogMiddlewares: [{
    matcher: "/store/b2b/companies/:company_id/products", method: ["GET"], middlewares: [nativeProductValidation],
  }] },
}
const module = { exports: {} }
const source = fs.readFileSync(new URL("../src/lib/demo-documents-middleware.ts", import.meta.url), "utf8")
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
new Function("require", "module", "exports", code)(id => dependencies[id] ?? require(id), module, module.exports)
const lineSheet = module.exports.demoDocumentMiddlewares.find(route =>
  route.matcher === "/store/b2b/companies/:company_id/documents/line-sheet")
assert.ok(lineSheet)

function request() {
  const app = express()
  app.set("query parser", "extended")
  const req = Object.create(express.request)
  req.app = app
  req.url = "/store/b2b/companies/company_a/documents/line-sheet?region_id=reg_eur&sales_channel_id=sc_a"
  req.method = "POST"
  req.params = { company_id: "company_a" }
  req.auth_context = { actor_id: "buyer_a", actor_type: "customer" }
  req.scope = { hasRegistration: key => key === "manta_documents" }
  // ApiLoader.assignRestrictedFields installs these before route middleware.
  // Use Medusa's real restriction container, with the loader's default empty set.
  req.allowed = []
  req.restrictedFields = new RestrictedFields()
  req.restrictedFields.add([])
  req.storeRelationsLimit = undefined
  return req
}
async function invoke(req) {
  for (const middleware of lineSheet.middlewares) {
    await new Promise((resolve, reject) => {
      Promise.resolve(middleware(req, {}, error => error ? reject(error) : resolve())).catch(reject)
    })
  }
}

test("line sheet establishes its projection and page size through real Express and Medusa validation", async () => {
  const req = request()
  // A plain object fixture misses Express 5's fresh-object query getter.
  assert.notEqual(req.query, req.query)
  await invoke(req)
  assert.equal(req.queryConfig.pagination.take, 100)
  assert.equal(req.queryConfig.pagination.skip, 0)
  for (const field of ["id", "title", "type_id", "variants.id", "variants.title", "variants.sku", "variants.calculated_price.*"])
    assert.ok(req.queryConfig.fields.includes(field), `native query should include ${field}`)
  assert.equal(req.queryConfig.fields.includes("thumbnail"), false)
  assert.equal(req.filterableFields.region_id, "reg_eur")
  assert.equal(req.filterableFields.sales_channel_id, "sc_a")
})

test("line sheet keeps its strict query-key boundary on real Express requests", async () => {
  for (const extra of ["fields=id", "limit=1", "offset=100", "currency_code=usd"]) {
    const req = request()
    req.url += `&${extra}`
    await assert.rejects(() => invoke(req), /only region_id and sales_channel_id/)
  }
})
test("native Medusa validation still refuses malformed pricing context parameter types", async () => {
  for (const extra of ["region_id=reg_other", "sales_channel_id[unexpected]=sc_b"]) {
    const req = request()
    req.url += `&${extra}`
    await assert.rejects(() => invoke(req))
  }
})
