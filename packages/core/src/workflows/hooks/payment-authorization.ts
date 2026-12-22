import { container as applicationContainer } from "@medusajs/framework";
import type { MedusaContainer } from "@medusajs/framework/types";
import { installCompanyPaymentGuard } from "../../lib/company-payment-guard";

/** Medusa 2.25.1 imports plugin workflows after modules and before subscribers.
 * Generic src/loaders files are not a plugin extension point in this version. */
export function bootstrapCompanyPaymentAuthorization(container:MedusaContainer=applicationContainer):void {
  installCompanyPaymentGuard(container);
}
if(applicationContainer.hasRegistration("b2b_core"))bootstrapCompanyPaymentAuthorization();
