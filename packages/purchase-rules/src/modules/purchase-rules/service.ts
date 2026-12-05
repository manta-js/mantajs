import { MedusaService } from "@medusajs/framework/utils";
import { PurchaseMinimumVersion } from "./models/policy-version";
/** Generated CRUD is privileged infrastructure. Use public workflows for audited writes. */
export default class PurchaseRulesService extends MedusaService({
  PurchaseMinimumVersion,
}) {}
