import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { requireCompany, core } from "../../lib/context";
import { companyRole } from "../../lib/company-roles";

/** Offer acceptance and Order placement are distinct permissions. The current native
 * draft conversion has no Approval reservation lifecycle: an Employee cannot use it
 * to bypass the qualified Company cart checkout. Commercial preparation stays open. */
export async function assertNegotiationOrderPlacement(
  scope: MedusaContainer,
  companyId: string,
  customerId: string,
) {
  await requireCompany(scope, companyId, customerId);
  const [buyer] = await core(scope).listBuyers({
    company_id: companyId, customer_id: customerId, active: true,
  }, { take: 1 });
  if (!buyer || companyRole(buyer.role) !== "admin")
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Employee Order placement from an offer requires a qualified approval flow",
      "employee_offer_placement_unavailable",
    );
}
