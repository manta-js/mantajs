import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { companyRole } from "@mantajs/core/lib/company-roles";
import { requireCompany, core } from "@mantajs/core/lib/context";

/** Membership admission only. Placement validates every installed policy and
 * its initial required receipts before PSP or conversion. */
export async function assertNegotiationOrderPlacement(
  scope: MedusaContainer,
  companyId: string,
  customerId: string,
) {
  await requireCompany(scope, companyId, customerId);
  const [buyer] = await core(scope).listBuyers({
    company_id: companyId, customer_id: customerId, active: true,
  }, { take: 1 });
  if (!buyer)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Active Company membership required",
      "member_offer_placement_unavailable",
    );
  companyRole(buyer.role);
}
