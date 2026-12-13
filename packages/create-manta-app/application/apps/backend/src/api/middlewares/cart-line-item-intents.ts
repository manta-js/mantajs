import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

export function guardCartLineItemIntentRunner(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const segment = req.originalUrl.split("?")[0].split("/")[3]
  let workflowId: string | undefined
  try { workflowId = segment ? decodeURIComponent(segment).toLowerCase() : undefined }
  catch { throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid URL encoding") }
  if (["manta-company-cart-line-item-intent-v1", "manta-native-cart-line-item-intent-v1"].includes(workflowId ?? ""))
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Use the dedicated cart line-item intent API")
  next()
}
