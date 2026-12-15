import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { registerDocumentCommerceAccess } from "../../lib/document-commerce-registration";

export function registerDocumentCommerceBridge(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  registerDocumentCommerceAccess(req.scope, req.method, req.originalUrl || req.path, {
    create: scope => require("../../lib/document-commerce-access").createDocumentCommerceAccess(scope),
    value: adapter => require("@medusajs/framework/awilix").asValue(adapter),
  });
  next();
}
