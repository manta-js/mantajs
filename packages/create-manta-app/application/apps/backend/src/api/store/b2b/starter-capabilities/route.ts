import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
/** Supported generated Manta profiles include Core as a TypeScript dependency.
 * The legacy B2C branch is a runtime guard; Company access remains resource-specific. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (process.env.MANTA_PROFILE === "b2c") return res.status(404).json({message: "Company commerce is not installed"})
  const { readStarterCapabilities } = await import("@mantajs/core/lib/starter-capabilities")
  res.setHeader("Cache-Control", "private, no-store")
  return res.json(await readStarterCapabilities(req.scope))
}
