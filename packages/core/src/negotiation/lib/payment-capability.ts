import type { MedusaContainer } from "@medusajs/framework/types";

/** Absence is optional. Once installed and registered, load errors are configuration
 * failures and must propagate rather than silently disabling payment safeguards. */
export function paymentCapability(scope: MedusaContainer): any | null {
  const key = "b2b_company_payment_options";
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration(key)
  )
    return null;
  if (!scope.resolve(key, { allowUnregistered: true })) return null;
  try {
    require.resolve("@b2b/company-payment-options/package.json");
  } catch (error: any) {
    if (error.code === "MODULE_NOT_FOUND") return null;
    throw error;
  }
  return {
    ...require("@b2b/company-payment-options/lib/policy"),
    ...require("@b2b/company-payment-options/lib/schedule"),
    ...require("@b2b/company-payment-options/lib/order-schedule"),
    ...require("@b2b/company-payment-options/lib/bank-transfer"),
  };
}
export async function optionalOrderSchedule(
  scope: MedusaContainer,
  id: string,
) {
  return paymentCapability(scope)?.getOrderSchedule(scope, id) ?? null;
}
