import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
/** Generated B2C profiles can omit Core entirely. Company and identity guards
 * remain on each real resource; this is installation-wide bootstrap only. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (process.env.MANTA_PROFILE === "b2c") return res.status(404).json({message: "Company commerce is not installed"})
  const { readStarterCapabilities } = await import("@mantajs/core/lib/starter-capabilities")
  res.setHeader("Cache-Control", "private, no-store")
  return res.json(await readStarterCapabilities(req.scope))
}
