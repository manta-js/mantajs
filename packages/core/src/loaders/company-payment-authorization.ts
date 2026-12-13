import type { LoaderOptions } from "@medusajs/framework/types";
import { installCompanyPaymentGuard } from "../lib/company-payment-guard";
/** Native plugin loader: also protects processPayment and backend SDK workflows. */
export default async function companyPaymentAuthorizationLoader({container}:LoaderOptions):Promise<void>{
  installCompanyPaymentGuard(container);
}
