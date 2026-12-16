import { registerBankTransferAccess } from "../../lib/bank-transfer-registration"
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  identityCustomer,
  storeAccess,
} from "../../lib/commerce-policy"

export async function enforceCommercePolicy(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (!req.scope.hasRegistration("b2b_core")) return next()
  registerBankTransferAccess(req.scope, req.method, req.originalUrl || req.path, {
    create: (scope) => {
      const { createBankTransferAccess } = require("../../lib/bank-transfer-access")
      return createBankTransferAccess(scope)
    },
    value: (adapter) => require("@medusajs/framework/awilix").asValue(adapter),
  })
  const { readCommerceSettings } = require("@mantajs/core/lib/commerce-settings")
  const { mode } = await readCommerceSettings(req.scope.resolve("b2b_core"))
  const decision = storeAccess(
    mode,
    req.method,
    req.originalUrl || req.path,
    req.query?.fields
  )
  if (!decision.allowed) {
    res.setHeader("Cache-Control", "private, no-store")
    res
      .status(403)
      .json({
        type: "not_allowed",
        message:
          "This storefront requires an authorized company purchase context.",
      })
    return
  }
  if (mode === "b2b_only") res.setHeader("Cache-Control", "private, no-store")
  if (decision.identityOnly) {
    const send = res.json.bind(res)
    res.json = (body) => {
      if (
        body &&
        typeof body === "object" &&
        "customer" in body &&
        body.customer &&
        typeof body.customer === "object"
      ) {
        return send({ ...body, customer: identityCustomer(body.customer as Record<string, unknown>) })
      }
      return send(body)
    }
  }
  next()
}
