import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readStarterCapabilities } from "../../../../lib/starter-capabilities";
/** Native Store publishable-key/CORS middleware remains effective. Installation
 * flags grant no actor or Company permission; each resource keeps its guards. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  return res.json(await readStarterCapabilities(req.scope));
}
