import { authenticate } from "@medusajs/framework/http"
import type { MiddlewareRoute, MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin"
import { assertDemoDocumentsAvailable } from "./demo-documents"
import { companyCatalogMiddlewares } from "@mantajs/core/lib/company-catalog"

const available = (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => { assertDemoDocumentsAvailable(req); next() }
const canReadOrders = authorizeAdmin([{ resource: "order", operation: "read" }])

const companyPath = "/store/b2b/companies/:company_id/documents"
const lineSheetPath = `${companyPath}/line-sheet`
// Reuse the complete native product normalization + Core pricing boundary.
// This includes active Buyer, scoped publishable key, region and channel checks.
const productRoute = companyCatalogMiddlewares.find(route =>
  String(route.matcher) === "/store/b2b/companies/:company_id/products" &&
  (!route.method || [route.method].flat().includes("GET")))
if (!productRoute) throw new Error("Core Company product catalogue middleware is unavailable")

export const demoDocumentMiddlewares: MiddlewareRoute[] = [
  { matcher: "/store/b2b/companies/:company_id/orders/:order_id/documents", middlewares: [authenticate("customer", ["session", "bearer"]), available] },
  { matcher: companyPath, middlewares: [authenticate("customer", ["session", "bearer"]), available] },
  {
    matcher: lineSheetPath, method: ["POST"], middlewares: [
      available,
      (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
        // Client cannot replace fields or restrict the export to its first UI page.
        const query = { ...req.query }
        if (Object.keys(query).some(key => !["region_id", "sales_channel_id"].includes(key)))
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Line sheet accepts only region_id and sales_channel_id query parameters")
        // Express 5 reparses req.query on each read. Establish one request-local
        // query value so native validation receives the server-owned projection.
        Object.defineProperty(req, "query", {
          configurable: true, enumerable: true, writable: true,
          value: {
            ...query,
            fields: "id,title,type_id,variants.id,variants.title,variants.sku,variants.calculated_price.*",
            limit: "100", offset: "0",
          },
        })
        next()
      },
      ...(productRoute.middlewares ?? []),
    ],
  },
  ...["/admin/orders", "/admin/b2b/orders"].flatMap<MiddlewareRoute>(prefix => [
    { matcher: `${prefix}/:order_id/documents`, middlewares: [authenticate("user", ["session", "bearer", "api-key"]), available, canReadOrders] },
    { matcher: `${prefix}/:order_id/documents/:document_id/download`, method: ["GET"], middlewares: [authenticate("user", ["session", "bearer", "api-key"]), available, canReadOrders] },
    { matcher: `${prefix}/:order_id/fulfillments/:fulfillment_id/packing-slip`, method: ["POST"], middlewares: [authenticate("user", ["session", "bearer", "api-key"]), available, canReadOrders] },
  ]),
]
