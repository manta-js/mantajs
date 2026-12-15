import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { registerBankTransferAccess } from "../../lib/bank-transfer-registration"

/** Request-scoped optional bridge only. Merchant authentication and native Bank
 * resource permissions still run afterwards; Store policy never handles Admin. */
export function registerBankTransferBridge(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  registerBankTransferAccess(req.scope, req.method, req.originalUrl || req.path, {
    create: scope => {
      const { createBankTransferAccess } = require("../../lib/bank-transfer-access")
      return createBankTransferAccess(scope)
    },
    value: adapter => require("@medusajs/framework/awilix").asValue(adapter),
  })
  next()
}
