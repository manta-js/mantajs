import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {addonCapabilities} from "../../../../lib/addon-capabilities"
import { starterCapabilities, readExtensionCapabilities } from "../../../../lib/starter-capabilities"

/** No Company data or session identity. Native /store publishable-key middleware
 * and CORS remain effective. Identity/Company access is checked on each resource.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!req.scope.hasRegistration("b2b_core")) return res.status(404).json({message: "Company commerce is not installed"})
  const { getQuoteSettings } = require("@mantajs/core/negotiation/lib/quote-settings")
  const { readCommerceSettings } = require("@mantajs/core/lib/commerce-settings")
  res.setHeader("Cache-Control", "private, no-store")
  const capabilities = await starterCapabilities(
    req.scope,
    (await readCommerceSettings(req.scope.resolve("b2b_core"))).mode,
    {
      features: scope => {
        const engine = scope.resolve<{negotiationFeatures: Set<string>}>("b2b_proposition_management")
        if (!(engine.negotiationFeatures instanceof Set))
          throw new Error("The Core negotiation registry is unavailable")
        return {
          customer: engine.negotiationFeatures.has("quotation"),
          merchant: engine.negotiationFeatures.has("sales-proposals"),
        }
      },
      settings: getQuoteSettings,
      addons:addonCapabilities,
      extensions:readExtensionCapabilities,
    }
  )
  return res.json(capabilities)
}
