import type { MiddlewareRoute } from "@medusajs/framework/http"

/** Static application composition; rebuild after editing integrations. */
export function applicationMiddlewareRoutes(): MiddlewareRoute[] {
  return require("./demo-documents-middleware").demoDocumentMiddlewares
}
