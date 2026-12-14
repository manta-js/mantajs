import type { MiddlewareRoute } from "@medusajs/framework/http"
import { enabledFlag } from "./manta-plugins"

/** Optional application integrations are loaded only with their plugin. Core-only
 * projects omit Documents-specific source files and do not resolve its package. */
export function applicationMiddlewareRoutes(
  environment: Record<string, string | undefined> = process.env,
  load: (name: string) => Record<string, unknown> = name => require(name),
): MiddlewareRoute[] {
  if (!enabledFlag("MANTA_DOCUMENTS", environment.MANTA_DOCUMENTS)) return []
  const routes = load("./demo-documents-middleware").demoDocumentMiddlewares
  if (!Array.isArray(routes)) throw new Error("Documents application middleware is unavailable")
  return routes as MiddlewareRoute[]
}
